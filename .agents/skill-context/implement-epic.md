# Epic delivery in Fearville

Use the base, validation, safety, partial delivery and status rules in `.agents/skill-context/implement-batch.md`. For an epic run, use these publication rules instead of standalone batch naming.

- Use one branch `claude-epic-<slug>` or `codex-epic-<slug>`, removing the existing epic prefix from the slug. Keep issue keys out of branch and title. Create at least one issue-scoped commit per implemented issue with its key at the start of the subject. Attribute a shared foundation to the first issue requiring it.
- Open one non-draft PR to `main` after checks pass. Title it with the project and epic names. Reuse the same branch and PR on resume. No child PRs.
- Reference every in-scope issue once on its own line. Use `Fixes <key>` for fully implemented and verified work, `Part of <key>` for partial delivery and `Related to <key>` for issues unchanged in this PR. Include evidence, commits, reasons for omissions and follow-up references. Verify the resulting Linear links and report any missing ones.
- Move only issues implemented in the non-draft PR under the Fearville status rules. Never merge the PR. Merging releases all included work to production.
