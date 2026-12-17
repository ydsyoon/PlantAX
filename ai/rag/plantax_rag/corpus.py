import re
from dataclasses import dataclass, field
from pathlib import Path

MAX_CHUNK_CHARS = 700
FRONT_MATTER_PATTERN = re.compile(r"\A---\s*\n(.*?)\n---\s*\n", re.DOTALL)


@dataclass(frozen=True)
class Document:
    doc_id: str
    title: str
    category: str
    equipment: tuple[str, ...]
    work_types: tuple[str, ...]
    body: str
    source_path: str
    fictional: bool = True


@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    doc_id: str
    title: str
    chunk_no: int
    section: str
    category: str
    text: str
    metadata: dict = field(default_factory=dict)


def _split_list(value: str) -> tuple[str, ...]:
    return tuple(part.strip().upper() for part in value.split(",") if part.strip())


def parse_document(raw: str, source_path: str) -> Document:
    match = FRONT_MATTER_PATTERN.match(raw)
    meta: dict[str, str] = {}
    body = raw
    if match:
        for line in match.group(1).splitlines():
            if ":" in line:
                key, value = line.split(":", 1)
                meta[key.strip()] = value.strip()
        body = raw[match.end() :]
    stem = Path(source_path).stem
    return Document(
        doc_id=meta.get("docId", stem),
        title=meta.get("title", stem),
        category=meta.get("category", "DOC").upper(),
        equipment=_split_list(meta.get("equipment", "")),
        work_types=_split_list(meta.get("workTypes", "")),
        body=body,
        source_path=source_path,
    )


def load_corpus(directory: str | Path) -> list[Document]:
    root = Path(directory)
    if not root.is_dir():
        raise FileNotFoundError(f"corpus directory not found: {root}")
    documents = [
        parse_document(path.read_text(encoding="utf-8"), str(path)) for path in sorted(root.glob("*.md"))
    ]
    return documents


def _sections(body: str) -> list[tuple[str, list[str]]]:
    sections: list[tuple[str, list[str]]] = []
    heading = "개요"
    lines: list[str] = []
    for line in body.splitlines():
        if line.startswith("> "):
            continue
        if line.startswith("# "):
            continue
        if line.startswith("## "):
            if any(item.strip() for item in lines):
                sections.append((heading, lines))
            heading = re.sub(r"^\d+\.\s*", "", line[3:].strip())
            lines = []
            continue
        lines.append(line)
    if any(item.strip() for item in lines):
        sections.append((heading, lines))
    return sections


def _pack(lines: list[str], limit: int) -> list[str]:
    pieces: list[str] = []
    current: list[str] = []
    size = 0
    for line in lines:
        if not line.strip():
            continue
        if current and size + len(line) > limit:
            pieces.append("\n".join(current))
            current = [current[-1]] if len(current[-1]) < limit // 3 else []
            size = sum(len(item) for item in current)
        current.append(line)
        size += len(line)
    if current:
        pieces.append("\n".join(current))
    return pieces


def chunk_document(document: Document, max_chars: int = MAX_CHUNK_CHARS) -> list[Chunk]:
    chunks: list[Chunk] = []
    metadata = {
        "equipment": list(document.equipment),
        "workTypes": list(document.work_types),
        "fictional": document.fictional,
        "source": Path(document.source_path).name,
    }
    for heading, lines in _sections(document.body):
        for piece in _pack(lines, max_chars):
            chunk_no = len(chunks)
            chunks.append(
                Chunk(
                    chunk_id=f"{document.doc_id}#{chunk_no}",
                    doc_id=document.doc_id,
                    title=document.title,
                    chunk_no=chunk_no,
                    section=heading,
                    category=document.category,
                    text=f"[{document.title} > {heading}]\n{piece}",
                    metadata=metadata,
                )
            )
    return chunks


def chunk_corpus(documents: list[Document]) -> list[Chunk]:
    chunks: list[Chunk] = []
    for document in documents:
        chunks.extend(chunk_document(document))
    return chunks
