# Weekly backup

The claude.ai "Recipe Archive" artifact is the app and the record of every recipe from
your past chats. Every Sunday night a scheduled task copies its recipes here.

## Adding recipes

In claude.ai, ask Claude to "add the recipes from this chat to my Recipe Archive", or
add them in the page with "New recipe". Either way they go into the artifact's
database (collection `recipes`).

## The backup

1. `db_list` on artifact `630a073d-36bb-4fcc-abba-70eb181aca98`, collection `recipes`, `as_file: true`, `limit: 1000`.
2. `python3 -I scripts/sync_artifact_dump.py <saved file>`
3. Tests, then commit `data/recipes.json` only.

The backup only adds recipes and versions. It never deletes a recipe or a version.
It strips chat titles and drops every id in `data/exclude.json` and every recipe under
My recipes (`mine: true`).

This repo is public. Ideas, favorites, cooked counts, tried marks and settings stay in
the artifact and are never committed.

## Optional: a claude.ai data export

Use this only to catch a chat the artifact missed. claude.ai: Settings, Privacy,
Export data. claude.ai later emails you a download link; the `.zip` lands in your
browser's Downloads folder.

```bash
python3 scripts/import_export.py ~/Downloads/data-*.zip
```

The importer finds each assistant message with an Ingredients list followed by a
method list (Instructions, Method, Directions, Steps or Preparation). A changed
recipe becomes a new version. An unchanged one is skipped. Recipes imported this way
land in `data/recipes.json` only; add them to the artifact to see them in the app.

Never commit an export. It holds your whole chat history; `.gitignore` blocks `inbox/`,
`*.zip` and `conversations.json`.
