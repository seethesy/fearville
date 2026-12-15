# Workspace conventions: Fearville

These rules come from [docs/agents-workflow.md](../../../../docs/agents-workflow.md), which is the source of truth; this file restates what create-issues needs. Where they differ from the generic defaults in SKILL.md or `publishing.md`, these win. Look team, status and label values up again before writing, since they change.

## Where issues go

- **Team:** Fearville, key `FEAR` (identifiers look like `FEAR-123`). The workspace also holds an unrelated Flowbase team (`FLOW`); never file Fearville work there.
- **Statuses:** the team also has Backlog, In Review, Canceled and Duplicate; use only Todo, In Progress and Done. New issues start in **Todo**. Do not use statuses to represent blocking dependencies.

## Fields

- **Assignee:** leave implementation issues unassigned. Assign developer-only work (decisions the developer must carry out, manual setup, secrets, dashboard settings) to Art, with explicit instructions and completion criteria. If an issue would need both, split it.
- **Priority and type:** choose an appropriate issue type and priority for new issues. This overrides the skill's default of leaving priority unset; still leave estimates, cycles and due dates alone unless asked.
- **Labels:** reuse existing labels; create one only when none fits. Apply the team's `needs-decision` label while required developer answers are missing and remove it once they are recorded. Do not use labels to represent blocking dependencies or PR state.

## Description

Sections, omitting any with nothing to say: Objective, Requirements, Acceptance Criteria (`AC1:`, `AC2:`, ...), Technical Context, Developer Questions, Verification, Dependencies.

- Never ask for the issue key, AC numbers or other tracker references in code, comments, test names or docs (AGENTS.md forbids them there; `npm run check:refs` fails on keys). Ask for the behaviour and its test.
- **Developer Questions** are numbered Q1, Q2, ... in the description, with context, options and a recommendation where useful. Art records answers there before implementation starts. Do not ask about anything already settled in code, docs, Linear or earlier answers.
- **Dependencies** names direct prerequisites. Unanswered questions are not blockers and do not change an issue's status or dependency links.
- Write for a coding agent: references to existing code over long explanation, no pseudocode, nothing already covered by the Coding Agent Workflow in `docs/agents-workflow.md`.

## Relations

Use Linear's blocks / blocked by relations for direct implementation prerequisites only; avoid circular and redundant transitive links. Re-check affected relations whenever issues are created, split, updated or completed, and point dependants at the follow-up issue that now holds the remaining prerequisite.

## Completion

Implementation issues move to Done once a non-draft PR for them exists (Fearville's Done means submitted through a PR). Linear's GitHub integration or the implementing agent makes that move; create-issues never marks an issue Done. Partial implementations get linked follow-up issues holding the unmet acceptance criteria.
