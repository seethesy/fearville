# Official text

Every official text a player reads has a stable key in
`lib/ui-text/registry.ts`. The words ship with the page: no page asks the
server for wording, and changing a text is a code change.

## What has a key

- Interface labels (`home.*`, `lobby.*`, `flow.*`, `nav.*`, `wallet.*`,
  `shop.*`), written in the registry itself.
- Every tutorial, section tutorial, Storyteller tour and Night Rite guide
  (`tutorial.<id>.title|summary`, `tutorial.<id>.<step>.title|body`), from
  `lib/tutorials/content/`.
- Glossary (`glossary.<id>.term|definition|example`), from
  `lib/game/glossary.ts`.
- Character names and ability text (`role.<id>.name|ability`), from the role
  definitions. **Display only**: the engine works from role ids, so rewording
  never changes rules.
- Role tips (`tips.<script>.<role>.<n>`), from `lib/game/role-tips.ts`.

Change a text at its source. Other interface copy is written where it is used.

## Showing a text

`<UiText id="…" />` (`components/ui-text.tsx`) renders a key in its format.
Where a string is needed, such as an `aria-label`, use `uiText(key, fallback)`,
`labelText(key, values)` for a label with placeholders, or `roleLabel(id)`
(`components/role-text.tsx`) for a role's name.

## Formats

Long content (tutorial bodies and summaries, glossary definitions and
examples, role tips) is a small markdown subset, rendered as React elements by
`components/markdown-text.tsx` (never HTML): paragraphs, line breaks, `- `
lists, `**bold**`, `*italic*`, `[text](https://…)`, `[text](/path)`,
`[[Glossary term]]` and `[text](glossary:id)`. Other keys are plain text.
A glossary definition and its example, shown inside the term's popover, are
one run of text there (`parseInlineOnly`): emphasis and links show, lists and
paragraphs become lines, and a term they mention is plain words.
Keep named placeholders such as `{count}`: the page fills them in.

## Stored text

The tables `ui_text_versions`, `ui_text_drafts` and `text_editors` hold edits
to this wording and the accounts that may make them. No page or command reads
or writes them. Deleting an account removes its rows from the last two
(`lib/accounts/deletion.ts`), and `scripts/d1-transfer.mjs` copies the
versions.
