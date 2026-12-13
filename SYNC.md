# Keeping the archive current

The claude.ai "Recipe Archive" artifact is the record of every recipe from your past
chats. The daily sync copies it here and writes improvement ideas. A data export is
optional: use it only to catch a chat the artifact missed.

## 1. The Claude artifact "Recipe Archive"

In claude.ai, ask Claude to "add the recipes from this chat to my Recipe Archive".
Claude writes them into the artifact's database (collection `recipes`).
The scheduled sync copies that database here:

1. `db_list` on artifact `630a073d-36bb-4fcc-abba-70eb181aca98`, collection `recipes`, `as_file: true`, `limit: 1000`.
2. `python3 scripts/sync_artifact_dump.py <saved file>`

The sync only adds recipes and versions. It never deletes a recipe or a version.

## 2. Optional: a claude.ai data export

claude.ai: Settings, Privacy, Export data. Nothing is saved anywhere at that point:
claude.ai later emails you a download link, and the `.zip` lands in your browser's
Downloads folder when you click it.

- Local: `python3 scripts/import_export.py ~/Downloads/data-*.zip`
- Scheduled: make a Google Drive folder named `Recipe Archive exports` (it does not exist
  until you create it) and put the zip there.
  The sync imports the newest zip it has not imported yet and records its file id in
  `data/imported_exports.json`.

The importer finds each assistant message with an Ingredients list followed by a
method list (Instructions, Method, Directions, Steps or Preparation). A changed
recipe becomes a new version. An unchanged one is skipped.

Never commit an export. It holds your whole chat history; `.gitignore` blocks `inbox/`,
`*.zip` and `conversations.json`.

## 3. Improvement ideas

`data/suggestions.json` maps a recipe id to `{forVersion, generated, items: [{title, why, change}]}`.
The site shows them on each recipe and on the Improve page. Try this opens a new
version with the change filled in.

The daily sync writes 2 or 3 ideas for every recipe that has none, and rewrites them
when a recipe's current version is newer than `forVersion`. Ideas must be specific,
cooking-accurate changes with amounts or times, must not repeat what the current
version already does, and must never name a chat or anything personal.
