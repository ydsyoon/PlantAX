import array
import json
import logging
import threading
import time
from dataclasses import dataclass
from typing import Protocol

import numpy as np

from .corpus import Chunk
from .settings import Settings

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class ScoredChunk:
    chunk: Chunk
    score: float
    vector_score: float
    lexical_score: float = 0.0

    def with_scores(self, score: float, lexical_score: float) -> "ScoredChunk":
        return ScoredChunk(self.chunk, score, self.vector_score, lexical_score)


class VectorStore(Protocol):
    name: str

    def count(self, embedder: str) -> int: ...

    def replace_all(self, embedder: str, chunks: list[Chunk], vectors: list[list[float]]) -> int: ...

    def search(self, embedder: str, vector: list[float], k: int) -> list[ScoredChunk]: ...

    def documents(self, embedder: str) -> list[dict]: ...


def _document_rows(chunks: list[Chunk]) -> list[dict]:
    grouped: dict[str, dict] = {}
    for chunk in chunks:
        entry = grouped.setdefault(
            chunk.doc_id,
            {
                "docId": chunk.doc_id,
                "title": chunk.title,
                "category": chunk.category,
                "equipment": chunk.metadata.get("equipment", []),
                "workTypes": chunk.metadata.get("workTypes", []),
                "fictional": chunk.metadata.get("fictional", True),
                "chunks": 0,
            },
        )
        entry["chunks"] += 1
    return sorted(grouped.values(), key=lambda row: row["docId"])


class MemoryVectorStore:
    name = "memory"

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._chunks: dict[str, list[Chunk]] = {}
        self._matrix: dict[str, np.ndarray] = {}

    def count(self, embedder: str) -> int:
        with self._lock:
            return len(self._chunks.get(embedder, []))

    def replace_all(self, embedder: str, chunks: list[Chunk], vectors: list[list[float]]) -> int:
        matrix = np.asarray(vectors, dtype=np.float32)
        norms = np.linalg.norm(matrix, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        with self._lock:
            self._chunks[embedder] = list(chunks)
            self._matrix[embedder] = matrix / norms
        return len(chunks)

    def search(self, embedder: str, vector: list[float], k: int) -> list[ScoredChunk]:
        with self._lock:
            chunks = self._chunks.get(embedder, [])
            matrix = self._matrix.get(embedder)
        if not chunks or matrix is None:
            return []
        query = np.asarray(vector, dtype=np.float32)
        norm = float(np.linalg.norm(query)) or 1.0
        similarities = matrix @ (query / norm)
        order = np.argsort(-similarities)[:k]
        return [ScoredChunk(chunks[index], float(similarities[index]), float(similarities[index])) for index in order]

    def documents(self, embedder: str) -> list[dict]:
        with self._lock:
            chunks = list(self._chunks.get(embedder, []))
        return _document_rows(chunks)


class OracleVectorStore:
    name = "oracle"

    def __init__(self, dsn: str, user: str, password: str, table: str = "DOC_CHUNK") -> None:
        import oracledb

        self._oracledb = oracledb
        oracledb.defaults.fetch_lobs = False
        if not table.replace("_", "").isalnum():
            raise ValueError(f"invalid table name: {table}")
        self.table = table
        self.dsn = dsn
        self._pool = oracledb.create_pool(user=user, password=password, dsn=dsn, min=1, max=4, increment=1)
        self.ensure_schema()

    def close(self) -> None:
        self._pool.close(force=True)

    def ensure_schema(self) -> None:
        ddl = f"""
            CREATE TABLE {self.table} (
                id VARCHAR2(200) NOT NULL,
                embedder VARCHAR2(100) NOT NULL,
                doc_id VARCHAR2(100) NOT NULL,
                title VARCHAR2(400),
                chunk_no NUMBER(6),
                section VARCHAR2(400),
                category VARCHAR2(40),
                metadata VARCHAR2(4000),
                text CLOB,
                embedding VECTOR(*, FLOAT32),
                created_at TIMESTAMP DEFAULT SYSTIMESTAMP,
                CONSTRAINT {self.table}_PK PRIMARY KEY (id, embedder)
            )"""
        with self._pool.acquire() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT COUNT(*) FROM user_tables WHERE table_name = :name", name=self.table)
                exists = cursor.fetchone()[0] > 0
                if exists:
                    return
                try:
                    cursor.execute(ddl)
                    cursor.execute(f"CREATE INDEX {self.table}_EMB_IX ON {self.table} (embedder, doc_id)")
                    log.info("created table %s", self.table)
                except self._oracledb.DatabaseError as error:
                    if "ORA-00955" not in str(error):
                        raise

    def count(self, embedder: str) -> int:
        with self._pool.acquire() as connection:
            with connection.cursor() as cursor:
                cursor.execute(f"SELECT COUNT(*) FROM {self.table} WHERE embedder = :embedder", embedder=embedder)
                return int(cursor.fetchone()[0])

    def replace_all(self, embedder: str, chunks: list[Chunk], vectors: list[list[float]]) -> int:
        rows = [
            (
                chunk.chunk_id,
                embedder,
                chunk.doc_id,
                chunk.title,
                chunk.chunk_no,
                chunk.section,
                chunk.category,
                json.dumps(chunk.metadata, ensure_ascii=False),
                chunk.text,
                array.array("f", vector),
            )
            for chunk, vector in zip(chunks, vectors, strict=True)
        ]
        with self._pool.acquire() as connection:
            with connection.cursor() as cursor:
                cursor.execute(f"DELETE FROM {self.table} WHERE embedder = :embedder", embedder=embedder)
                cursor.setinputsizes(None, None, None, None, None, None, None, None, self._oracledb.DB_TYPE_CLOB, None)
                cursor.executemany(
                    f"INSERT INTO {self.table} "
                    "(id, embedder, doc_id, title, chunk_no, section, category, metadata, text, embedding) "
                    "VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10)",
                    rows,
                )
            connection.commit()
        return len(rows)

    def search(self, embedder: str, vector: list[float], k: int) -> list[ScoredChunk]:
        sql = (
            f"SELECT id, doc_id, title, chunk_no, section, category, metadata, text, "
            f"VECTOR_DISTANCE(embedding, :query_vector, COSINE) AS distance "
            f"FROM {self.table} WHERE embedder = :embedder "
            f"ORDER BY distance FETCH FIRST :top_k ROWS ONLY"
        )
        with self._pool.acquire() as connection:
            with connection.cursor() as cursor:
                cursor.execute(sql, query_vector=array.array("f", vector), embedder=embedder, top_k=k)
                rows = cursor.fetchall()
        results: list[ScoredChunk] = []
        for chunk_id, doc_id, title, chunk_no, section, category, metadata, text, distance in rows:
            chunk = Chunk(
                chunk_id=chunk_id,
                doc_id=doc_id,
                title=title,
                chunk_no=int(chunk_no),
                section=section or "",
                category=category or "",
                text=text or "",
                metadata=json.loads(metadata) if metadata else {},
            )
            similarity = 1.0 - float(distance)
            results.append(ScoredChunk(chunk, similarity, similarity))
        return results

    def documents(self, embedder: str) -> list[dict]:
        with self._pool.acquire() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    f"SELECT id, doc_id, title, chunk_no, section, category, metadata FROM {self.table} "
                    f"WHERE embedder = :embedder ORDER BY doc_id, chunk_no",
                    embedder=embedder,
                )
                rows = cursor.fetchall()
        chunks = [
            Chunk(
                chunk_id=row[0],
                doc_id=row[1],
                title=row[2],
                chunk_no=int(row[3]),
                section=row[4] or "",
                category=row[5] or "",
                text="",
                metadata=json.loads(row[6]) if row[6] else {},
            )
            for row in rows
        ]
        return _document_rows(chunks)


def connect_oracle_with_retry(settings: Settings) -> OracleVectorStore:
    deadline = time.monotonic() + settings.oracle_connect_timeout_s
    attempt = 0
    while True:
        attempt += 1
        try:
            return OracleVectorStore(
                settings.oracle_dsn, settings.oracle_user, settings.oracle_password, settings.oracle_table
            )
        except Exception as error:
            if time.monotonic() >= deadline:
                raise
            log.warning("oracle not ready (attempt %d): %s", attempt, error)
            time.sleep(min(5.0, 1.0 + attempt))


def build_store(settings: Settings) -> tuple[VectorStore, str | None]:
    if settings.vector_store == "memory":
        return MemoryVectorStore(), None
    try:
        return connect_oracle_with_retry(settings), None
    except Exception as error:
        log.error("oracle vector store unavailable, using in-memory store: %s", error)
        return MemoryVectorStore(), f"oracle unavailable: {error}"
