# Workspace conventions: Flowbase

Read from the Linear workspace on 2026-12-11. Lines marked *(inferred)* come from the pattern in recent issues, not from a stated rule; confirm them with the user if they matter to the task. Look values up again before writing, since statuses and labels change.

## Where issues go

- **Team:** Flowbase (key `FLOW`).
- **Projects:** numbered epics, `E00 Platform Foundation` through `E19 Marketing`. Put each issue in the epic it belongs to.
- **Statuses:** Triage, Backlog, Todo, In Progress, In Review, Done, Canceled, Duplicate. New actionable issues start in **Todo**.

## Labels

Labels are team-level; list them with the team set.

- **Type:** `Story`, `Task` or `Bug`, one per issue.
- **`needs-decision`:** exists. Use it as the decision gate.
- **`manual-task`:** work a person does by hand, such as setting secrets or dashboard settings. Not for coding agents. *(inferred)*
- **`batch`:** on every issue created as part of a batch (see below).
- Many topic labels (`marketing`, `email`, `ui`, ...) are retired. Do not add topic labels unless asked.

## Batches

Issues planned together form a batch named `batch-<short-name>`.

- The title starts with the batch name: `batch-content-library: Content page: ...`
- The issue carries the `batch` label. A label named after each batch also exists, but recent issues do not carry it; ask before creating a new one. *(inferred)*
- The description ends with a `## Batch` section: ``Batch: `batch-content-library`, 1 of 2.``

## Titles

Plain words describing the outcome as a user of the product would, often listing the visible pieces: "Messages page: chats on the left, the conversation on the right, New message to people or a whole role". Server-only work is marked "(server)". Titles here do not need to start with a verb.

## Description sections in use

Objective, Requirements, Acceptance Criteria (numbered `AC1:`, `AC2:`, ...), Technical Context, Screens, Verification, Dependencies, Batch.

- **Screens** appears on every feature issue; a server-only issue says "None of its own" and points to the issue that has the page. *(inferred)*
- **Dependencies** names the prerequisite issue and what it provides, in addition to the native "blocked by" relation.
- Decisions settled in a question round are cited inline by question number and chosen option, for example "(Q7 A)". Keep doing this so a reader can trace a requirement to the answer behind it. *(inferred)*
- Refer to other issues by identifier (`FLOW-782`); Linear turns them into links.
- Write in plain product language, using the names people see in the app.

## People and agents

- Recent issues are assigned to the developer who owns the repository, with no agent delegate. Keep that unless told otherwise. *(inferred)*
- **What hands issues to coding agents: not recorded.** Until this line names the filter, view, automation or person that does it, treat exclusion of `needs-decision` issues as unverified and say so when publishing.

## Code hosting

Issues are linked to GitHub issues and pull requests in the product repository. Do not set Done by hand.
