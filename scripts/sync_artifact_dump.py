#!/usr/bin/env python3
"""Convert a claude-artifacts db_list dump (one JSON object per line) into data/recipes.json.

Recipes already in data/recipes.json but missing from the dump are kept, so recipes
imported from a claude.ai data export are never dropped by an artifact sync.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from privacy import scrub  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "recipes.json"


def load_dump(path):
    recipes = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        obj = json.loads(line)
        data = obj.get("data") or {}
        if not data.get("versions"):
            continue
        recipes[obj["id"]] = dict(data, id=obj["id"])
    return recipes


def merge(existing, incoming):
    by_id = {r["id"]: r for r in existing}
    for rid, rec in incoming.items():
        old = by_id.get(rid)
        if old is None:
            by_id[rid] = rec
            continue
        # Keep every version either side has; the artifact wins on metadata.
        versions = {v["v"]: v for v in old.get("versions", [])}
        versions.update({v["v"]: v for v in rec.get("versions", [])})
        merged = dict(old, **rec)
        merged["versions"] = sorted(versions.values(), key=lambda v: v["v"])
        by_id[rid] = merged
    return sorted(by_id.values(), key=lambda r: r["id"])


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: sync_artifact_dump.py <db_list dump file>")
    existing = json.loads(OUT.read_text()) if OUT.exists() else []
    result = scrub(merge(existing, load_dump(sys.argv[1])))
    OUT.write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(result)} recipes written to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
