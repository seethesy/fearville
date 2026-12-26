# Fearville issue conventions

Use [the project workflow](../../docs/agents-workflow.md) and verify the Fearville team in Linear. Its key is `FEAR`. Never route an issue to another team based on a similar title.

- New implementation issues start in Todo with no assignee or delegate. Assign distinct manual work to Art after checking the account identity. Provide explicit steps and a completion check. Keep routine clarification in chat.
- Use `epic-<slug> batch-<slug> <outcome>` or `batch-<slug> <outcome>` with a lower-case outcome. Reuse a relevant Linear project for compatible batches in an epic. Rename moved issues to reflect current membership.
- Use only existing `batch`, applicable `epic`, and one `comp-1` through `comp-5` label. Keep the batch's matching priority on all affected issues and the epic's complexity on its project. Do not create labels, add type labels or use status to encode dependency state.
- Verify relevant game rules, affected players, Storyteller behaviour and hidden information when applicable. Name tests or verification steps without repeating the full CI workflow. Keep issue keys, decision and criterion numbers out of code, tests and repository documents.
- For design work use `gen-ui-ux` and [design standards](../../docs/design-standards.md). Describe the relevant state, viewer and viewport. Attach real PNG files of selected views to the relevant issues, with a prototype link supplementary when useful. Never commit review media.
- Resolve material choices through `refine-decision` before filing. Previously recorded answers remain valid. Bring unanswered legacy questions into chat, then move resolved requirements into the issue on an authorized rewrite.
- Follow the shared supplier-to-batch dependency rules. The authoring skill never sets Done. The implementation workflow handles submission through a non-draft PR and linked follow-ups for undelivered criteria.
