#!/usr/bin/env python3
import base64
import os
import sys
import tempfile
import threading
import webbrowser
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request

# Resolve base directory correctly when frozen by PyInstaller
if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env")

_BAKED_KEY = ""

app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")

WORKSPACE = "athithiyas-workspace"
WORKFLOW_ID = "composite-image-splitter-1796454731543"


def to_b64(img) -> str | None:
    if img is None:
        return None
    if isinstance(img, str):
        return img
    if isinstance(img, bytes):
        return base64.b64encode(img).decode()
    # numpy array (OpenCV)
    try:
        import cv2
        _, buf = cv2.imencode(".jpg", img)
        return base64.b64encode(buf.tobytes()).decode()
    except Exception:
        pass
    # PIL Image
    try:
        from io import BytesIO
        buf = BytesIO()
        img.save(buf, format="JPEG")
        return base64.b64encode(buf.getvalue()).decode()
    except Exception:
        pass
    return None


@app.route("/")
def index():
    return app.send_static_file("index.html")


@app.route("/split", methods=["POST"])
def split():
    api_key = os.environ.get("ROBOFLOW_API_KEY", "").strip() or _BAKED_KEY
    if not api_key:
        return jsonify({"error": "ROBOFLOW_API_KEY is not set."}), 500

    if "image" not in request.files:
        return jsonify({"error": "No image file received."}), 400

    file = request.files["image"]
    suffix = Path(file.filename).suffix if file.filename else ".jpg"
    if suffix.lower() not in {".jpg", ".jpeg", ".png"}:
        return jsonify({"error": "Only JPG and PNG files are supported."}), 400

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        file.save(tmp.name)
        tmp_path = tmp.name

    try:
        from inference_sdk import InferenceHTTPClient

        client = InferenceHTTPClient(
            api_url="https://serverless.roboflow.com",
            api_key=api_key,
        )
        result = client.run_workflow(
            workspace_name=WORKSPACE,
            workflow_id=WORKFLOW_ID,
            images={"image": tmp_path},
        )
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        os.unlink(tmp_path)

    outputs = result[0] if result else {}
    raw_crops = outputs.get("panel_images") or []
    raw_preview = outputs.get("output_image")

    crops = [c for c in (to_b64(r) for r in raw_crops) if c]
    preview = to_b64(raw_preview)

    return jsonify({"crops": crops, "preview": preview, "count": len(crops)})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8765))
    url = f"http://127.0.0.1:{port}/"
    print(f"Sticker Maker running at {url}")
    print("Press Ctrl+C to stop.")
    threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    app.run(host="127.0.0.1", port=port, debug=False)
