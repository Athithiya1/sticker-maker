#!/usr/bin/env python3
import base64
import os
import sys
import tempfile
import threading
import webbrowser
from pathlib import Path

import requests
from dotenv import load_dotenv
from flask import Flask, jsonify, request

if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env")

WORKSPACE   = "athithiyas-workspace"
WORKFLOW_ID = "composite-image-splitter-1796454731543"
API_URL     = f"https://serverless.roboflow.com/{WORKSPACE}/workflows/{WORKFLOW_ID}"

app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")


def call_workflow(image_bytes: bytes, api_key: str) -> dict:
    img_b64 = base64.b64encode(image_bytes).decode()
    resp = requests.post(
        API_URL,
        json={
            "api_key": api_key,
            "inputs": {
                "image": {"type": "base64", "value": img_b64}
            },
        },
        timeout=120,
    )
    resp.raise_for_status()
    data = resp.json()
    outputs = data.get("outputs", data)
    if isinstance(outputs, list):
        return outputs[0] if outputs else {}
    return outputs


def extract_b64(img) -> str | None:
    if img is None:
        return None
    if isinstance(img, str):
        return img
    if isinstance(img, dict):
        return img.get("value") or img.get("data")
    if isinstance(img, bytes):
        return base64.b64encode(img).decode()
    return None


@app.route("/")
def index():
    return app.send_static_file("index.html")


@app.route("/split", methods=["POST"])
def split():
    api_key = os.environ.get("ROBOFLOW_API_KEY", "").strip()
    if not api_key:
        return jsonify({"error": "ROBOFLOW_API_KEY is not set on the server."}), 500

    if "image" not in request.files:
        return jsonify({"error": "No image file received."}), 400

    file = request.files["image"]
    suffix = Path(file.filename).suffix.lower() if file.filename else ".jpg"
    if suffix not in {".jpg", ".jpeg", ".png"}:
        return jsonify({"error": "Only JPG and PNG files are supported."}), 400

    image_bytes = file.read()

    try:
        outputs = call_workflow(image_bytes, api_key)
    except requests.HTTPError as e:
        return jsonify({"error": f"Roboflow error: {e.response.status_code} {e.response.text}"}), 502
    except Exception as e:
        return jsonify({"error": str(e)}), 500

    raw_crops  = outputs.get("panel_images") or []
    raw_preview = outputs.get("output_image")

    crops   = [c for c in (extract_b64(r) for r in raw_crops) if c]
    preview = extract_b64(raw_preview)

    return jsonify({"crops": crops, "preview": preview, "count": len(crops)})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8765))
    url  = f"http://127.0.0.1:{port}/"
    print(f"Sticker Maker running at {url}")
    print("Press Ctrl+C to stop.")
    threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    app.run(host="127.0.0.1", port=port, debug=False)
