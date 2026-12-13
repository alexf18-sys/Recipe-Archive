# Keeping the archive current

Recipes reach `data/recipes.json` from two places.

## 1. The Claude artifact "Recipe Archive"

In claude.ai, ask Claude to "add the recipes from this chat to my Recipe Archive".
Claude writes them into the artifact's database (collection `recipes`).
The scheduled sync copies that database here:

1. `db_list` on artifact `630a073d-36bb-4fcc-abba-70eb181aca98`, collection `recipes`, `as_file: true`, `limit: 1000`.
2. `python3 scripts/sync_artifact_dump.py <saved file>`

The sync only adds recipes and versions. It never deletes a recipe or a version.

## 2. A claude.ai data export (every chat, ever)

claude.ai: Settings, Privacy, Export data. You get an email with a `.zip`.

- Local: `python3 scripts/import_export.py ~/Downloads/data-*.zip`
- Scheduled: put the zip in a Google Drive folder named `Recipe Archive exports`.
  The sync imports the newest zip it has not imported yet and records its file id in
  `data/imported_exports.json`.

The importer finds each assistant message with an Ingredients list followed by a
method list (Instructions, Method, Directions, Steps or Preparation). A changed
recipe becomes a new version. An unchanged one is skipped.

Never commit an export. It holds your whole chat history; `.gitignore` blocks `inbox/`,
`*.zip` and `conversations.json`.
