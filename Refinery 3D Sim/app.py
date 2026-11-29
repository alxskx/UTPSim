#!/usr/bin/env python3
"""Entrypoint for free Hugging Face Spaces (Gradio SDK, port 7860, no Docker needed)."""

from __future__ import annotations

import os
import sys

os.environ.setdefault("PORT", "7860")
os.environ.setdefault("HOST", "0.0.0.0")

import run_sim  # noqa: E402


def main() -> int:
    sys.argv = ["run_sim.py", "--lan", "--no-browser", "--port", os.environ["PORT"]]
    return run_sim.main()


if __name__ == "__main__":
    raise SystemExit(main())
