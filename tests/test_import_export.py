import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import import_export as ie  # noqa: E402

RECIPE_MD = """Here's a great version.

## Quick Pico de Gallo

Serves 4

### Ingredients
- 4 Roma tomatoes, diced
- 1/2 cup white onion, diced
- 1 1/2 tbsp lime juice
- Salt to taste

### Instructions
1. **Chop:** Dice everything evenly.
2. Toss with lime and salt. Rest 10 minutes.

Enjoy!"""

NOT_RECIPE = "Ingredients matter a lot in skincare. Here are some steps:\n1. Wash\n2. Rinse"


def convo(uuid, name, *msgs):
    return {"uuid": uuid, "name": name, "created_at": "2026-05-01T10:00:00Z",
            "chat_messages": [{"sender": s, "text": t, "created_at": "2026-05-01T10:00:00Z"} for s, t in msgs]}


class ParseLine(unittest.TestCase):
    def test_mixed_fraction_and_unit(self):
        self.assertEqual(ie.parse_line("1 1/2 tbsp lime juice"), [1.5, "tbsp", "lime juice"])

    def test_plural_unit(self):
        self.assertEqual(ie.parse_line("2 cups rice"), [2, "cup", "rice"])

    def test_unicode_fraction(self):
        self.assertEqual(ie.parse_line("½ cup water"), [0.5, "cup", "water"])

    def test_no_quantity(self):
        self.assertEqual(ie.parse_line("Salt to taste"), [None, "", "Salt to taste"])


class Extract(unittest.TestCase):
    def test_extracts_recipe(self):
        recs = ie.extract_recipes(RECIPE_MD)
        self.assertEqual(len(recs), 1)
        r = recs[0]
        self.assertEqual(r["title"], "Quick Pico de Gallo")
        self.assertEqual(r["servings"], 4)
        self.assertEqual(len(r["ing"]), 4)
        self.assertEqual(r["steps"][0], ["Chop", "Dice everything evenly.", 0])
        self.assertEqual(r["steps"][1][2], 600)

    def test_ignores_non_recipe(self):
        self.assertEqual(ie.extract_recipes(NOT_RECIPE), [])


class Merge(unittest.TestCase):
    def run_import(self, existing, convos):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "conversations.json"
            p.write_text(json.dumps(convos))
            return ie.merge_into(existing, ie.recipes_from_export(p))

    def test_new_recipe_added_with_source(self):
        out, stats = self.run_import([], [convo("abc", "Salsa chat", ("human", "salsa?"), ("assistant", RECIPE_MD))])
        self.assertEqual(stats, {"added": 1, "revised": 0})
        self.assertEqual(out[0]["src"], "https://claude.ai/chat/abc")
        self.assertEqual(out[0]["cat"], "Salsa & sauces")

    def test_human_messages_ignored(self):
        out, _ = self.run_import([], [convo("abc", "x", ("human", RECIPE_MD))])
        self.assertEqual(out, [])

    def test_idempotent(self):
        c = [convo("abc", "x", ("assistant", RECIPE_MD))]
        out, _ = self.run_import([], c)
        out2, stats = self.run_import(out, c)
        self.assertEqual(stats, {"added": 0, "revised": 0})
        self.assertEqual(len(out2[0]["versions"]), 1)

    def test_changed_recipe_becomes_new_version(self):
        out, _ = self.run_import([], [convo("abc", "x", ("assistant", RECIPE_MD))])
        changed = RECIPE_MD.replace("4 Roma", "6 Roma")
        out2, stats = self.run_import(out, [convo("def", "y", ("assistant", changed))])
        self.assertEqual(stats, {"added": 0, "revised": 1})
        self.assertEqual([v["v"] for v in out2[0]["versions"]], [1, 2])
        self.assertEqual(out2[0]["current"], 2)

    def test_partial_recipe_upgraded(self):
        existing = [{"id": "quick-pico-de-gallo", "title": "Quick Pico de Gallo", "cat": "Other", "partial": True,
                     "current": 1, "versions": [{"v": 1, "label": "x", "date": "2026-01-01", "ing": [], "steps": []}]}]
        out, stats = self.run_import(existing, [convo("abc", "x", ("assistant", RECIPE_MD))])
        self.assertEqual(stats["revised"], 1)
        self.assertFalse(out[0]["partial"])


class Privacy(unittest.TestCase):
    def test_scrub_drops_titles_and_excluded(self):
        import privacy
        recs = [{"id": "glp1-recipe-database", "srcTitle": "x", "versions": [{"v": 1}]},
                {"id": "salsa", "srcTitle": "My private chat", "versions": [{"v": 1}]}]
        out = privacy.scrub(recs)
        self.assertEqual([r["id"] for r in out], ["salsa"])
        self.assertEqual(out[0]["srcTitle"], "")

    def test_changes_text_has_no_chat_title(self):
        out, _ = ie.merge_into([], [dict(ie.extract_recipes(RECIPE_MD)[0], date="2026-01-01", src="", srcTitle="Secret chat")])
        self.assertNotIn("Secret", json.dumps(out))

    def test_sync_script_scrubs(self):
        import subprocess
        with tempfile.TemporaryDirectory() as d:
            dump = Path(d) / "dump.txt"
            dump.write_text(json.dumps({"id": "glp1-recipe-database", "data": {"title": "x", "versions": [{"v": 1}]}}) + "\n")
            root = Path(__file__).resolve().parent.parent
            before = (root / "data" / "recipes.json").read_text()
            try:
                subprocess.run([sys.executable, str(root / "scripts" / "sync_artifact_dump.py"), str(dump)], check=True, capture_output=True)
                self.assertNotIn("glp1", (root / "data" / "recipes.json").read_text())
            finally:
                (root / "data" / "recipes.json").write_text(before)

class Suggestions(unittest.TestCase):
    def test_ideas_match_recipes(self):
        root = Path(__file__).resolve().parent.parent / "data"
        recipes = {r["id"]: r for r in json.loads((root / "recipes.json").read_text())}
        excluded = set(json.loads((root / "exclude.json").read_text()))
        ideas = json.loads((root / "suggestions.json").read_text())
        for rid, s in ideas.items():
            self.assertIn(rid, recipes, rid)
            self.assertNotIn(rid, excluded)
            self.assertLessEqual(s["forVersion"], recipes[rid]["current"], rid)
            for it in s["items"]:
                self.assertTrue(it["title"] and it["why"] and it["change"], rid)

if __name__ == "__main__":
    unittest.main()
