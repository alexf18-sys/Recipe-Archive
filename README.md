# Recipe Archive

Every recipe Claude has recommended, with every revision kept.

Live site: https://alexf18-sys.github.io/Recipe-Archive/

## Features

- Search across titles, tags and ingredients; filter by category, favorites or revised recipes; sort by recent, most revisions, most cooked or A to Z.
- Improvement ideas for every recipe, on each recipe page and on the Improve page. Try this starts a new version with the change filled in.
- Version history per recipe, with an ingredient diff between any two versions.
- Batch scaling (½×, 1×, 2×, 3× or any multiplier) and a metric toggle.
- Cook mode: one step at a time, large type, keeps the screen awake, arrow keys, built-in step timers.
- Favorites, a "cooked" counter, copy as text, print layout, dark mode.
- Add recipes or new versions in the browser, then download `recipes.json` to commit them.
- Each recipe links back to the claude.ai chat it came from.

No build step. Favorites and local edits live in your browser's localStorage.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Data

- `data/recipes.json`: the archive.
- `scripts/sync_artifact_dump.py`: merges the claude.ai "Recipe Archive" artifact's database.
- `data/suggestions.json`: improvement ideas per recipe.
- `scripts/import_export.py`: optional; extracts recipes from a claude.ai data export.
- `SYNC.md`: how the scheduled sync works.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

No grocery list or meal planner on purpose: those live in the separate GLP-1 recipe app, so the two never need syncing.
