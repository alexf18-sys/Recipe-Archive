"""This repo is public: keep chat titles and excluded recipes out of data/recipes.json."""
import json
from pathlib import Path

EXCLUDE_FILE = Path(__file__).resolve().parent.parent / "data" / "exclude.json"


def scrub(recipes):
    excluded = set(json.loads(EXCLUDE_FILE.read_text())) if EXCLUDE_FILE.exists() else set()
    out = []
    for r in recipes:
        if r["id"] in excluded:
            continue
        out.append(dict(r, srcTitle=""))
    return out
