import argparse
import sys
from importlib.resources import files
from pathlib import Path

from grpc_tools import protoc

PROJECT_DIR = Path(__file__).resolve().parents[1]
DEFAULT_PROTO_ROOT = PROJECT_DIR.parent.parent / "proto"
DEFAULT_OUTPUT_DIR = PROJECT_DIR / "src"
PROTO_FILE = "plantsim/v1/plantsim.proto"


def generate(proto_root: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    well_known_types = str(files("grpc_tools") / "_proto")
    exit_code = protoc.main(
        [
            "grpc_tools.protoc",
            f"-I{proto_root}",
            f"-I{well_known_types}",
            f"--python_out={output_dir}",
            f"--pyi_out={output_dir}",
            f"--grpc_python_out={output_dir}",
            str(proto_root / PROTO_FILE),
        ]
    )
    if exit_code != 0:
        sys.exit(exit_code)
    package_dir = output_dir / Path(PROTO_FILE).parent
    for directory in (package_dir.parent, package_dir):
        (directory / "__init__.py").touch()
    print(f"generated gRPC stubs into {package_dir}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--proto-root", type=Path, default=DEFAULT_PROTO_ROOT)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT_DIR)
    arguments = parser.parse_args()
    generate(arguments.proto_root.resolve(), arguments.out.resolve())


if __name__ == "__main__":
    main()
