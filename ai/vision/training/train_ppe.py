import argparse
import json
import os
from pathlib import Path

DEFAULT_DATA = Path(__file__).with_name("ppe-dataset.yaml")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fine-tune YOLO26n for PPE (helmet/vest) detection on a Label Studio YOLO export")
    parser.add_argument("--data", default=str(DEFAULT_DATA), help="Ultralytics dataset YAML")
    parser.add_argument("--base", default="yolo26n.pt", help="pretrained YOLO26 weights")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--project", default="runs/ppe")
    parser.add_argument("--name", default="yolo26n-ppe")
    parser.add_argument("--min-map50", type=float, default=0.6, help="promotion gate on validation mAP50")
    parser.add_argument("--mlflow", action="store_true", help="log params, metrics and weights to MLFLOW_TRACKING_URI")
    return parser.parse_args()


def log_to_mlflow(args: argparse.Namespace, metrics: dict, best_weights: Path, promoted: bool) -> None:
    import mlflow

    mlflow.set_tracking_uri(os.environ.get("MLFLOW_TRACKING_URI", "file:./mlruns"))
    mlflow.set_experiment("plantax-ppe-vision")
    with mlflow.start_run(run_name=args.name):
        mlflow.log_params({"base": args.base, "epochs": args.epochs, "imgsz": args.imgsz, "batch": args.batch})
        mlflow.log_metrics(metrics)
        mlflow.set_tag("promotion_gate", "passed" if promoted else "failed")
        mlflow.log_artifact(str(best_weights), artifact_path="weights")


def main() -> int:
    args = parse_args()
    from ultralytics import YOLO

    model = YOLO(args.base)
    model.train(
        data=args.data,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        project=args.project,
        name=args.name,
        exist_ok=True,
        seed=42,
        deterministic=True,
    )
    best_weights = Path(args.project) / args.name / "weights" / "best.pt"
    validation = YOLO(str(best_weights)).val(data=args.data, imgsz=args.imgsz, device=args.device, split="val")
    metrics = {
        "map50": float(validation.box.map50),
        "map50_95": float(validation.box.map),
        "precision": float(validation.box.mp),
        "recall": float(validation.box.mr),
    }
    promoted = metrics["map50"] >= args.min_map50
    report = {"weights": str(best_weights), "metrics": metrics, "promoted": promoted, "minMap50": args.min_map50}
    print(json.dumps(report, indent=2))
    if args.mlflow:
        log_to_mlflow(args, metrics, best_weights, promoted)
    return 0 if promoted else 2


if __name__ == "__main__":
    raise SystemExit(main())
