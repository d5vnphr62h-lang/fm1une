#!/usr/bin/env python3
"""Validate the imported FM1UNE preset banks against their JSON Schema."""
import json
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "schemas" / "fm1une-preset-bank.schema.json"
BANKS = {
    "X01-X08": ("schemas/fm1une-presets-extended-X01-X08.json",
                [f"X{i:02d}" for i in range(1, 9)]),
    "H01-H06": ("schemas/fm1une-presets-historical-H01-H06.json",
                [f"H{i:02d}" for i in range(1, 7)]),
}

schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
validator = Draft202012Validator(schema)
for bank_id, (relative_path, expected_slots) in BANKS.items():
    path = ROOT / relative_path
    data = json.loads(path.read_text(encoding="utf-8"))
    errors = sorted(validator.iter_errors(data), key=lambda error: list(error.path))
    if errors:
        for error in errors:
            print(f"{path}: {'/'.join(map(str, error.path))}: {error.message}")
        raise SystemExit(1)
    actual_slots = [preset["slot_id"] for preset in data["presets"]]
    if data["bank_id"] != bank_id or actual_slots != expected_slots:
        raise SystemExit(f"{path}: bank identity/slot order mismatch: {data['bank_id']} {actual_slots}")
    print(f"{bank_id}: JSON Schema OK ({len(actual_slots)} presets)")
