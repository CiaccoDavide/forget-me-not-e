#!/usr/bin/env python3
"""JSON stdin/stdout bridge for on-device Assist chat (cactus-engine).

Separate from Needle's cactus-compute venv — both packages import as `cactus`.

Request:
  {"op":"status"}
  {"op":"chat","messages":[{"role":"user","content":"..."}],"system":null,"max_tokens":512}

Response:
  {"ok":true,"result":{...}}
  {"ok":false,"error":"..."}
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

os.environ.setdefault("CACTUS_TELEMETRY", "0")
os.environ.setdefault("DO_NOT_TRACK", "1")

# Default tiny chat model (cq4 bundle published on Cactus HF).
DEFAULT_MODEL_ID = "LiquidAI/LFM2-VL-450M"


def _assist_dir() -> Path:
    override = os.environ.get("FORGETMENOTE_ASSIST_DIR")
    if override:
        return Path(override)
    return Path.home() / ".forgetmenote-app" / "assist"


def _weights_dir() -> Path:
    return _assist_dir() / "weights"


def _bundle_path(model_id: str | None = None) -> Path:
    mid = (model_id or DEFAULT_MODEL_ID).strip()
    # Stable local folder name
    slug = mid.split("/")[-1].lower().replace(" ", "-")
    local = _weights_dir() / f"{slug}-cq4"
    if (local / "config.txt").is_file() or (local / "components").is_dir():
        return local
    # cactus-engine default cache
    cache = Path.home() / ".cache" / "cactus" / "weights" / f"{slug}-cq4"
    if (cache / "config.txt").is_file() or (cache / "components").is_dir():
        return cache
    return local


def _ready(model_id: str | None = None) -> dict:
    bundle = _bundle_path(model_id)
    present = (bundle / "config.txt").is_file() or (bundle / "components").is_dir()
    return {
        "ready": present,
        "modelId": model_id or DEFAULT_MODEL_ID,
        "bundlePath": str(bundle) if present else None,
        "assistDir": str(_assist_dir()),
        "defaultModelId": DEFAULT_MODEL_ID,
    }


def _ok(result):
    print(json.dumps({"ok": True, "result": result}, ensure_ascii=False))


def _err(message: str, code: int = 1):
    print(json.dumps({"ok": False, "error": message}, ensure_ascii=False))
    sys.exit(code)


def _chat(req: dict):
    from cactus import cactus_complete, cactus_destroy, cactus_init

    model_id = req.get("model_id") or DEFAULT_MODEL_ID
    bundle = _bundle_path(model_id)
    if not ((bundle / "config.txt").is_file() or (bundle / "components").is_dir()):
        _err(
            f"Assist model missing at {bundle} — download from Settings → Assist"
        )

    messages = list(req.get("messages") or [])
    system = (req.get("system") or "").strip()
    if system:
        messages = [{"role": "system", "content": system}, *messages]
    if not messages:
        _err("messages required")

    max_tokens = int(req.get("max_tokens") or 512)
    options = {"max_tokens": max_tokens, "temperature": float(req.get("temperature") or 0.7)}

    handle = cactus_init(str(bundle), None, False)
    try:
        result = cactus_complete(handle, messages, options, None, None)
    finally:
        cactus_destroy(handle)

    if not isinstance(result, dict):
        _err("unexpected cactus_complete result")
    if result.get("success") is False:
        _err(result.get("error") or "cactus_complete failed")

    text = (result.get("response") or result.get("context_response") or "").strip()
    _ok(
        {
            "text": text,
            "modelId": model_id,
            "backend": "cactus",
            "confidence": result.get("confidence"),
            "decodeTps": result.get("decode_tps"),
        }
    )


def main():
    raw = sys.stdin.read()
    if not raw.strip():
        _err("empty stdin")
    try:
        req = json.loads(raw)
    except json.JSONDecodeError as e:
        _err(f"bad JSON: {e}")

    op = (req.get("op") or "").strip()
    if op == "status":
        _ok(_ready(req.get("model_id")))
    elif op == "chat":
        _chat(req)
    else:
        _err(f"unknown op: {op}")


if __name__ == "__main__":
    main()
