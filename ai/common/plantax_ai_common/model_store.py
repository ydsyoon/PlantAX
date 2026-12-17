import json
import shutil
import threading
from pathlib import Path

ACTIVE = "active"
CANDIDATE = "candidate"


class ModelStore:
    def __init__(self, root: Path) -> None:
        self.root = root
        self._lock = threading.Lock()

    def path(self, slot: str) -> Path:
        return self.root / slot

    def staging_dir(self) -> Path:
        staging = self.root / "staging"
        if staging.exists():
            shutil.rmtree(staging)
        staging.mkdir(parents=True)
        return staging

    def commit(self, staging: Path, slot: str) -> Path:
        with self._lock:
            target = self.path(slot)
            if target.exists():
                shutil.rmtree(target)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(staging), str(target))
            return target

    def promote_candidate(self) -> Path:
        with self._lock:
            candidate = self.path(CANDIDATE)
            if not candidate.exists():
                raise FileNotFoundError(str(candidate))
            active = self.path(ACTIVE)
            if active.exists():
                shutil.rmtree(active)
            shutil.move(str(candidate), str(active))
            return active

    def next_local_version(self, registered_version: int | None) -> int:
        with self._lock:
            self.root.mkdir(parents=True, exist_ok=True)
            ledger = self.root / "versions.json"
            last = 0
            if ledger.exists():
                last = int(json.loads(ledger.read_text(encoding="utf-8")).get("lastVersion", 0))
            version = registered_version if registered_version is not None else last + 1
            ledger.write_text(json.dumps({"lastVersion": max(version, last)}), encoding="utf-8")
            return version
