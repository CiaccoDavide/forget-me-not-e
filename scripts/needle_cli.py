#!/usr/bin/env python3
"""JSON stdin/stdout bridge for Needle 3 + Whistle (cactus-compute).

Request (one JSON object per line or a single JSON document on stdin):
  {"op":"status"}
  {"op":"complete","tools":[...],"query":"...","system":"...","audio_path":null,
   "language":"en","keywords":["note","search"]}
  {"op":"transcribe","audio_path":"...","language":"en","keywords":[]}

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


def _runtime_dir() -> Path:
    override = os.environ.get("FORGETMENOTE_CACTUS_DIR")
    if override:
        return Path(override)
    home = Path.home()
    return home / ".forgetmenote-app" / "cactus"


def _weights_paths() -> dict[str, Path]:
    root = _runtime_dir()
    return {
        "needle": root / "needle3.cact",
        "whistle": root / "whistle.cact",
    }


def _ready() -> dict:
    paths = _weights_paths()
    needle = paths["needle"]
    whistle = paths["whistle"]
    return {
        "ready": needle.is_file() and needle.stat().st_size > 1_000_000,
        "needlePresent": needle.is_file(),
        "whistlePresent": whistle.is_file(),
        "needlePath": str(needle) if needle.is_file() else None,
        "whistlePath": str(whistle) if whistle.is_file() else None,
        "runtimeDir": str(_runtime_dir()),
    }


def _ok(result):
    print(json.dumps({"ok": True, "result": result}, ensure_ascii=False))


def _err(message: str, code: int = 1):
    print(json.dumps({"ok": False, "error": message}, ensure_ascii=False))
    sys.exit(code)


def _complete(req: dict):
    import cactus

    tools = req.get("tools") or []
    query = (req.get("query") or "").strip()
    audio_path = req.get("audio_path")
    if not query and not audio_path:
        _err("query or audio_path required")

    paths = _weights_paths()
    if not paths["needle"].is_file():
        _err("needle3.cact missing — run npm run fetch-cactus")

    kwargs = {
        "tools": tools,
        "system": req.get("system") or None,
        "weights": str(paths["needle"]),
        "auto_date": True,
        "generation": 3,
    }
    agent = cactus.Cactus(**kwargs)

    complete_kwargs = {
        "max_new_tokens": int(req.get("max_new_tokens") or 512),
    }
    language = req.get("language")
    if language:
        complete_kwargs["language"] = language
    keywords = req.get("keywords")
    if keywords:
        complete_kwargs["keywords"] = keywords

    if audio_path:
        complete_kwargs["audio"] = audio_path
        result = agent.complete(**complete_kwargs)
    else:
        result = agent.complete(query, **complete_kwargs)
    _ok(result)


def _transcribe(req: dict):
    import cactus

    audio_path = req.get("audio_path")
    if not audio_path:
        _err("audio_path required")
    paths = _weights_paths()
    weights = str(paths["whistle"]) if paths["whistle"].is_file() else None
    result = cactus.transcribe(
        audio_path,
        language=req.get("language"),
        keywords=req.get("keywords"),
        word_timestamps=bool(req.get("word_timestamps")),
        weights=weights,
    )
    _ok(result)


def main():
    raw = sys.stdin.read()
    if not raw.strip():
        _err("empty stdin")
    try:
        req = json.loads(raw)
    except json.JSONDecodeError as e:
        _err(f"invalid JSON: {e}")

    op = req.get("op")
    try:
        if op == "status":
            _ok(_ready())
        elif op == "complete":
            _complete(req)
        elif op == "transcribe":
            _transcribe(req)
        else:
            _err(f"unknown op: {op}")
    except SystemExit:
        raise
    except Exception as e:
        _err(str(e))


if __name__ == "__main__":
    main()
