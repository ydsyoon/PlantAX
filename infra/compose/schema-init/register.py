import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

REGISTRY = os.environ.get("SCHEMA_REGISTRY_URL", "http://schema-registry:8081")
SCHEMA_DIR = pathlib.Path(os.environ.get("SCHEMA_DIR", "/schemas"))


def request(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(REGISTRY + path, data=data, method=method,
                                 headers={"Content-Type": "application/vnd.schemaregistry.v1+json"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read() or b"null")


def wait_for_registry():
    for _ in range(60):
        try:
            request("GET", "/subjects")
            return
        except (urllib.error.URLError, ConnectionError):
            time.sleep(2)
    sys.exit("schema registry unreachable")


def main():
    wait_for_registry()
    failures = 0
    for schema_file in sorted(SCHEMA_DIR.glob("*.json")):
        subject = f"{schema_file.stem}-value"
        schema_text = schema_file.read_text(encoding="utf-8")
        try:
            result = request("POST", f"/subjects/{subject}/versions",
                             {"schemaType": "JSON", "schema": schema_text})
            print(f"{subject}: id={result['id']}")
        except urllib.error.HTTPError as err:
            failures += 1
            print(f"{subject}: HTTP {err.code} {err.read().decode()}")
    print(json.dumps(request("GET", "/subjects")))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
