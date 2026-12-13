#!/usr/bin/env python3
"""Find every recipe Claude wrote in a claude.ai data export and merge it into data/recipes.json.

Usage: import_export.py <conversations.json or export .zip> [...]

A recipe is an assistant message section with an "Ingredients" heading followed by a
list, then a method heading (Instructions, Method, Directions, Steps, Preparation)
followed by a list. New recipes are added; a recipe whose ingredients changed becomes
a new version of the existing one; an unchanged recipe is skipped.
"""
import json
import re
import sys
import zipfile
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from privacy import scrub  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "recipes.json"

UF = {"¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125}
UNITS = {"cup": "cup", "cups": "cup", "tbsp": "tbsp", "tablespoon": "tbsp", "tablespoons": "tbsp",
         "tsp": "tsp", "teaspoon": "tsp", "teaspoons": "tsp", "oz": "oz", "ounce": "oz", "ounces": "oz",
         "lb": "lb", "lbs": "lb", "pound": "lb", "pounds": "lb", "g": "g", "grams": "g", "kg": "kg",
         "ml": "ml", "l": "l", "pinch": "pinch", "quart": "quart", "quarts": "quart"}
CATS = [("Salsa & sauces", r"salsa|pico|guac|sauce|crisp|dressing|chutney|pesto|gravy|marinade"),
        ("Soups", r"soup|stew|chili\b|broth|chowder|bisque"),
        ("Rice & sides", r"rice|stuffing|side|slaw|potato|beans|salad"),
        ("Mains", r"chicken|beef|pork|pasta|curry|tacos?|bowls?|ramyun|ramen|fish|shrimp|roast")]

HEAD = re.compile(r"^\s*(?:#{1,6}\s*|\*\*)?(.+?)(?:\*\*)?:?\s*$")
ING_HEAD = re.compile(r"^\s*(?:#{1,6}\s*)?\**\s*ingredients\b.*$", re.I)
METHOD_HEAD = re.compile(r"^\s*(?:#{1,6}\s*)?\**\s*(instructions|method|directions|steps|preparation|how to make it)\b.*$", re.I)
ANY_HEAD = re.compile(r"^\s*(#{1,6}\s+\S|\*\*[^*]+\*\*:?\s*$)")
ITEM = re.compile(r"^\s*(?:[-*•]|\d+[.)])\s+(.*)$")
QTY = re.compile(r"^(\d+\s+\d+/\d+|\d+/\d+|\d*\.\d+|\d+\s*[¼½¾⅓⅔⅛]|\d+|[¼½¾⅓⅔⅛])\s*(.*)$")
TIME = re.compile(r"(\d+)\s*(?:-\s*\d+\s*)?(min(?:ute)?s?|hours?|hrs?)\b", re.I)


def qty_val(s):
    s = s.strip()
    m = re.match(r"^(\d+)\s*([¼½¾⅓⅔⅛])$", s)
    if m:
        return int(m[1]) + UF[m[2]]
    m = re.match(r"^(\d+)\s+(\d+)/(\d+)$", s)
    if m:
        return int(m[1]) + int(m[2]) / int(m[3])
    m = re.match(r"^(\d+)/(\d+)$", s)
    if m:
        return int(m[1]) / int(m[2])
    if s in UF:
        return UF[s]
    v = float(s)
    return int(v) if v.is_integer() else v


def parse_line(line):
    t = re.sub(r"\*\*|__", "", line).strip()
    m = QTY.match(t)
    if not m:
        return [None, "", t]
    rest = m[2]
    u = re.match(r"^([A-Za-z]+)\.?\s+(.*)$", rest)
    if u and u[1].lower() in UNITS:
        return [qty_val(m[1]), UNITS[u[1].lower()], u[2]]
    return [qty_val(m[1]), "", rest]


def parse_step(text):
    t = text.strip()
    m = re.match(r"^\*\*(.{1,40}?)[:.]?\*\*[:.]?\s+(.*)$", t) or re.match(r"^([A-Z][^:]{0,39}):\s+(.*)$", t)
    title, body = (m[1].strip(), m[2].strip()) if m else ("", re.sub(r"\*\*", "", t))
    tm = TIME.search(body)
    secs = 0
    if tm:
        secs = int(tm[1]) * (3600 if tm[2].lower().startswith("h") else 60)
    return [title, body, secs]


def clean_title(line):
    m = HEAD.match(line)
    t = (m[1] if m else line).strip().strip("*#: ").strip()
    return re.sub(r"\s+", " ", t)


def read_list(lines, i):
    """Collect list items starting at i, skipping blank lines; stop at a heading or prose."""
    items = []
    while i < len(lines):
        ln = lines[i]
        if not ln.strip():
            i += 1
            continue
        m = ITEM.match(ln)
        if m:
            items.append(m[1].strip())
            i += 1
            continue
        if ANY_HEAD.match(ln) and not items:
            # a sub-heading inside the ingredients list ("For the sauce:")
            i += 1
            continue
        if re.match(r"^\s*\*\*?[^*]+\*\*?:\s*$", ln) or re.match(r"^\s*(for the|for)\b.*:\s*$", ln, re.I):
            i += 1
            continue
        break
    return items, i


def extract_recipes(text):
    lines = text.splitlines()
    out = []
    i = 0
    while i < len(lines):
        if not ING_HEAD.match(lines[i]):
            i += 1
            continue
        start = i
        ing, j = read_list(lines, i + 1)
        # find the method heading within a few lines
        k = j
        while k < len(lines) and k < j + 4 and not METHOD_HEAD.match(lines[k]):
            k += 1
        if not ing or k >= len(lines) or not METHOD_HEAD.match(lines[k]):
            i = j if j > i else i + 1
            continue
        steps, end = read_list(lines, k + 1)
        if not steps:
            i = end
            continue
        title = ""
        servings = None
        for b in range(start - 1, max(-1, start - 8), -1):
            ln = lines[b].strip()
            sm = re.search(r"(?:serves|servings?:?|makes|yield:?)\s*(?:about\s*)?(\d+)", ln, re.I) or \
                re.search(r"(\d+)\s+servings", ln, re.I)
            if sm and servings is None:
                servings = int(sm[1])
            if not title and ln and ANY_HEAD.match(ln):
                title = clean_title(ln)
        notes = []
        for ln in lines[end:end + 6]:
            if ANY_HEAD.match(ln) or ING_HEAD.match(ln):
                break
            if re.match(r"^\s*(\*\*)?(tips?|notes?)\b", ln, re.I):
                notes.append(re.sub(r"\*\*", "", ln).strip())
        out.append({"title": title, "servings": servings,
                    "ing": [parse_line(x) for x in ing],
                    "steps": [parse_step(x) for x in steps],
                    "notes": " ".join(notes)})
        i = end
    return out


def msg_text(m):
    parts = [c.get("text", "") for c in m.get("content") or [] if c.get("type") == "text"]
    return "\n".join(p for p in parts if p) or m.get("text", "")


def load_conversations(path):
    path = Path(path)
    if path.suffix == ".zip":
        with zipfile.ZipFile(path) as z:
            name = next(n for n in z.namelist() if n.endswith("conversations.json"))
            return json.loads(z.read(name))
    return json.loads(path.read_text(encoding="utf-8"))


def recipes_from_export(path):
    found = []
    for c in load_conversations(path):
        for m in c.get("chat_messages", []):
            if m.get("sender") != "assistant":
                continue
            for r in extract_recipes(msg_text(m)):
                r["title"] = r["title"] or c.get("name") or "Untitled recipe"
                r["date"] = (m.get("created_at") or c.get("created_at") or "")[:10] or date.today().isoformat()
                r["src"] = "https://claude.ai/chat/" + c["uuid"] if c.get("uuid") else ""
                r["srcTitle"] = c.get("name") or ""
                found.append(r)
    found.sort(key=lambda r: r["date"])
    return found


def slug(s):
    return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", s.lower()))[:40] or "recipe"


def guess_cat(title):
    for cat, pat in CATS:
        if re.search(pat, title, re.I):
            return cat
    return "Other"


def norm_ing(ing):
    return sorted((-1 if q is None else round(q, 3), u, re.sub(r"\W+", " ", n.lower()).strip()) for q, u, n in ing or [])


def merge_into(existing, found):
    by_id = {r["id"]: r for r in existing}
    by_title = {slug(r["title"]): r for r in existing}
    stats = {"added": 0, "revised": 0}
    for f in found:
        ver = {"label": f["title"], "date": f["date"], "changes": "Imported from a claude.ai chat.",
               "servings": f["servings"], "ing": f["ing"], "steps": f["steps"], "notes": f["notes"]}
        rec = by_title.get(slug(f["title"]))
        if rec is None:
            rid = slug(f["title"])
            while rid in by_id:
                rid += "-x"
            rec = {"id": rid, "title": f["title"], "cat": guess_cat(f["title"]), "tags": [], "src": f["src"],
                   "srcTitle": "", "current": 1, "updated": f["date"], "partial": False,
                   "versions": [dict(ver, v=1)]}
            by_id[rid] = by_title[slug(f["title"])] = rec
            stats["added"] += 1
            continue
        if any(norm_ing(v.get("ing")) == norm_ing(f["ing"]) for v in rec["versions"]):
            continue
        n = max(v["v"] for v in rec["versions"]) + 1
        rec["versions"].append(dict(ver, v=n))
        rec["current"] = n
        rec["updated"] = max(rec.get("updated") or "", f["date"])
        rec["partial"] = False
        if not rec.get("src"):
            rec["src"] = f["src"]
        stats["revised"] += 1
    return sorted(by_id.values(), key=lambda r: r["id"]), stats


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    recipes = json.loads(OUT.read_text()) if OUT.exists() else []
    total = {"added": 0, "revised": 0}
    for p in sys.argv[1:]:
        recipes, stats = merge_into(recipes, recipes_from_export(p))
        for k in total:
            total[k] += stats[k]
    recipes = scrub(recipes)
    OUT.write_text(json.dumps(recipes, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"added {total['added']}, revised {total['revised']}, {len(recipes)} recipes total")


if __name__ == "__main__":
    main()
