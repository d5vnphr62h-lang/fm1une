#!/usr/bin/env python3
"""Identity IR pass for fm1-base's static stack analysis.

The upstream build only emits the per-unit optimized IR needed by stack_check
when an ir_pass is configured. This pass intentionally leaves the generated IR
unchanged; it exists to activate and retain the upstream analysis inputs.
"""
from pathlib import Path
import shutil
import sys

if len(sys.argv) < 3:
    raise SystemExit("usage: ir_identity.py INPUT.ll OUTPUT.ll [UNIT]")
shutil.copyfile(Path(sys.argv[1]), Path(sys.argv[2]))
