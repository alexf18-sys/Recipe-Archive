# Recipe Archive

Every recipe Claude has recommended, with every revision kept.

The app is the claude.ai artifact "Recipe Archive" (private to its owner). This repo is
its weekly recipes-only backup plus the source of the page.

## Features

- Search across titles, tags and ingredients; filter by category, favorites or revised recipes; sort by recent, most revisions, most cooked or A to Z.
- Improvement ideas on each recipe and on the Improve page. "Suggest ideas" asks Claude for new ones; "Try this" starts a new version with the change filled in.
- Version history per recipe, with an ingredient diff between any two versions.
- Batch scaling (½×, 1×, 2×, 3× or any multiplier) and a metric toggle.
- The recipe card comes first everywhere: the recipe page opens on ingredients and method, and every recipe in the list, Cook tonight and Improve has its own Start cooking button.
- Cook mode: gather the ingredients as a checklist, then one step at a time with a progress bar you can tap to jump between steps, Mark done, large type, keeps the screen awake, arrow keys, built-in step timers. It picks up where you left off.
- Grid card: switch any recipe page from List to Grid card to see the whole recipe on one table, ingredient rows on the left and each step a box to their right that covers what it combines, ending in Serve. The app works out which step uses each ingredient from the step text; anything it can't place joins the first step. The choice syncs across devices.
- A color cover for every dish; add your own photo from the recipe page and it replaces the cover.
- On wide screens the open recipe sits beside the list. Ingredients and steps are checklists with progress.
- Favorites, a "cooked" counter, tried marks, copy as text, dark mode.
- Add recipes or new versions in the page; they save straight to the artifact's database.

Favorites, cooked counts, tried marks, the metric and grid card settings, ideas and photos sync across devices
through the artifact's database. None of them are backed up here.

## Files

- `index.html`, `app.js`, `styles.css`: the artifact page. It needs the artifact's `db` and `sample` capabilities, so it only works inside claude.ai.
- `data/recipes.json`: the weekly backup of the artifact's `recipes` collection.
- `scripts/sync_artifact_dump.py`: merges a `db_list` dump into `data/recipes.json`.
- `scripts/import_export.py`: optional; extracts recipes from a claude.ai data export.
- `SYNC.md`: how the weekly backup works.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

No grocery list or meal planner on purpose: those live in the separate GLP-1 recipe app, so the two never need syncing.
