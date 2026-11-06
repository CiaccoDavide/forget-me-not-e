#!/usr/bin/env python3
"""JSON stdin/stdout bridge for on-device Assist chat (cactus-engine).

Separate from Needle's cactus-compute venv — both packages import as `cactus`.

Request:
  {"op":"status"}
  {"op":"chat","messages":[{"role":"user","content":"..."}],"system":null,"max_tokens":512}

Streaming chat (default): NDJSON lines on stdout
  {"t":"tok","text":"..."}
  {"t":"done","ok":true,"result":{...}}
  {"t":"done","ok":false,"error":"..."}

Non-stream fallback when callback unsupported: single {"ok":true,"result":{...}}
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


def _bundle_ok(path: Path) -> bool:
    return (path / "config.txt").is_file() or (path / "components").is_dir()


def _bundle_path(model_id: str | None = None) -> Path:
    mid = (model_id or DEFAULT_MODEL_ID).strip()
    # Stable local folder name; cactus may write -cq4 or -cq
    slug = mid.split("/")[-1].lower().replace(" ", "-")
    weights = _weights_dir()
    cache_root = Path.home() / ".cache" / "cactus" / "weights"
    preferred = weights / f"{slug}-cq4"
    for suffix in ("-cq4", "-cq", ""):
        name = slug if not suffix else f"{slug}{suffix}"
        for root in (weights, cache_root):
            candidate = root / name
            if _bundle_ok(candidate):
                return candidate
    return preferred


def _ready(model_id: str | None = None) -> dict:
    mid = model_id or DEFAULT_MODEL_ID
    bundle = _bundle_path(mid)
    present = _bundle_ok(bundle)
    return {
        "ready": present,
        "modelId": mid,
        "bundlePath": str(bundle) if present else None,
        "assistDir": str(_assist_dir()),
        "defaultModelId": DEFAULT_MODEL_ID,
    }


def _emit(obj: dict) -> None:
    print(json.dumps(obj, ensure_ascii=False), flush=True)


def _ok(result):
    _emit({"ok": True, "result": result})


def _err(message: str, code: int = 1, *, stream: bool = False):
    if stream:
        _emit({"t": "done", "ok": False, "error": message})
    else:
        _emit({"ok": False, "error": message})
    sys.exit(code)


def _token_callback_factory():
    """Emit NDJSON token deltas. Handles cumulative or per-token text."""
    last = ""

    def on_token(text, token_id=None):  # noqa: ARG001
        nonlocal last
        s = text if isinstance(text, str) else ("" if text is None else str(text))
        if not s:
            return
        if s.startswith(last):
            delta = s[len(last) :]
            last = s
        else:
            delta = s
            last += s
        if delta:
            _emit({"t": "tok", "text": delta})

    return on_token


def _chat(req: dict):
    from cactus import cactus_complete, cactus_destroy, cactus_init

    model_id = req.get("model_id") or DEFAULT_MODEL_ID
    bundle = _bundle_path(model_id)
    stream = req.get("stream", True) is not False
    if not _bundle_ok(bundle):
        _err(
            f"Assist model missing at {bundle} — download from Settings → Assist",
            stream=stream,
        )

    messages = list(req.get("messages") or [])
    system = (req.get("system") or "").strip()
    if system:
        messages = [{"role": "system", "content": system}, *messages]
    if not messages:
        _err("messages required", stream=stream)

    max_tokens = int(req.get("max_tokens") or 512)
    options = {
        "max_tokens": max_tokens,
        "temperature": float(req.get("temperature") or 0.7),
    }

    handle = cactus_init(str(bundle), None, False)
    callback = _token_callback_factory() if stream else None
    try:
        try:
            if stream:
                # cactus_complete(model, messages, options=None, tools=None, callback=None, ...)
                result = cactus_complete(
                    handle, messages, options, None, callback
                )
            else:
                result = cactus_complete(handle, messages, options, None, None)
        except TypeError:
            # Older cactus without callback kw — non-stream fallback
            result = cactus_complete(handle, messages, options, None, None)
            stream = False
    finally:
        cactus_destroy(handle)

    if not isinstance(result, dict):
        _err("unexpected cactus_complete result", stream=stream)
    if result.get("success") is False:
        _err(result.get("error") or "cactus_complete failed", stream=stream)

    text = (result.get("response") or result.get("context_response") or "").strip()
    payload = {
        "text": text,
        "modelId": model_id,
        "backend": "cactus",
        "confidence": result.get("confidence"),
        "decodeTps": result.get("decode_tps"),
    }
    if stream:
        _emit({"t": "done", "ok": True, "result": payload})
    else:
        _ok(payload)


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
