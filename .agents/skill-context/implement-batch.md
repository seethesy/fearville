# Batch delivery in Fearville

Read `docs/agents-workflow.md` for tracker transitions, branch and worktree setup, partial delivery and PR conventions. Follow the command and safety rules in `AGENTS.md`.

- Verify membership in the Fearville team. Resolve the batch from the full `batch-<slug>` title segment, including titles with an epic prefix. Check existing PRs before starting.
- Use the clean persistent agent worktree and fast-forward the matching `claude` or `codex` base to `origin/main`. For a standalone batch use `claude-batch-<slug>` or `codex-batch-<slug>`. A batch explicitly requested on its own stays on its own branch even if it belongs to an epic. Inside an epic run use the epic branch. Use a hyphen after the agent prefix.
- For tracked work, move each started issue to In Progress only if the integration has not already done so. After a non-draft PR exists, move the issues it fully or partially delivers to Done if necessary. Unchanged issues remain untouched. Done means submitted here. Check actual merge state before relying on an external prerequisite.
- Read applicable rows of `docs/design-standards.md` before changing UI. Protect hidden information. Preserve additive schemas and view fields. Regenerate tracked outputs, never hand-edit them. Keep tracking history out of the tree.
- Run focused unit, component or table-object files for affected areas as instructed. Run `npm run check` before committing and include its formatting changes to owned files. Follow local restrictions on server, build, integration, browser, slow and full-suite commands. CI runs the broad checks.
- Include actual issue keys in the standalone batch PR title and body, with each issue's acceptance evidence, tests and manual checks. Record outstanding scope, linked follow-ups and redirected prerequisites before submitting partial changes. Use the same PR for revisions. Reopen invalidated issues if the submission is abandoned with no replacement.
- A merge to `main` releases to production. Never merge or deploy. Skill-only work follows `create-skill` and needs no issue, key or tracker transition.
