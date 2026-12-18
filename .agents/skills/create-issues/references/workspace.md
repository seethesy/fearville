# Workspace conventions: Fearville

These rules come from [docs/agents-workflow.md](../../../../docs/agents-workflow.md), which is the source of truth; this file restates what create-issues needs. Where they differ from the generic defaults in SKILL.md or `publishing.md`, these win. Look team, status and label values up again before writing, since they change.

## Where issues go

- **Team:** Fearville, key `FEAR` (identifiers look like `FEAR-123`). The workspace also holds an unrelated Flowbase team (`FLOW`); never file Fearville work there.
- **Statuses:** the team also has Backlog, In Review, Canceled and Duplicate; use only Todo, In Progress and Done. New issues start in **Todo**. Do not use statuses to represent blocking dependencies.

## Fields

- **Assignee:** leave implementation issues unassigned. Assign developer-only work (decisions the developer must carry out, manual setup, secrets, dashboard settings) to Art, with explicit instructions and completion criteria. If an issue would need both, split it.
- **Priority and type:** choose an appropriate issue type and priority for new issues. This overrides the skill's default of leaving priority unset; still leave estimates, cycles and due dates alone unless asked.
- **Batch and epic.** Give every issue exactly one batch. Aim for **2+ related issues per batch** and **2+ batches per epic** (a Linear project). Reuse an open group when the work can be built and verified together. One epic ships in one PR. A single batch normally ships on its own. Allow a singleton batch when necessary. Avoid artificial splits or unrelated work to meet the targets. See [Batches, epics and labels](../../../../docs/agents-workflow.md#batches-epics-and-labels).
- **Title:** `epic-<slug> batch-<slug> <outcome in lower case>`, leaving out the epic part outside an epic. Names are short lower-case slugs. When an issue moves batch or epic, rename it.
- **Labels:** only `batch` (every issue), `epic` (issues in an epic) and one of `comp-1` to `comp-5` (the batch's complexity, the same on every issue in the batch). Set the epic's complexity as the project label `comp-1` to `comp-5`. Never create labels and never apply any other label (no `batch-*`, `epic-*`, `Bug`, type or status labels). When an issue joins or leaves a batch, re-rate the batch and its epic and update every issue's `comp-*` label to match.
- **Decision-pending issues** get no label: the unanswered question under Developer Questions is the gate, and coding agents skip such issues. Do not use labels to represent blocking dependencies or PR state.

## Description

Sections, omitting any with nothing to say: Objective, Requirements, Acceptance Criteria (`AC1:`, `AC2:`, ...), Technical Context, Developer Questions, Verification, Dependencies.

- Never ask for the issue key, AC numbers or other tracker references in code, comments, test names or docs (AGENTS.md forbids them there; `npm run check:refs` fails on keys). Ask for the behaviour and its test.
- **Developer Questions** are numbered Q1, Q2, ... in the description, with context, options and a recommendation where useful. Art records answers there before implementation starts. Do not ask about anything already settled in code, docs, Linear or earlier answers.
- **Dependencies** names direct prerequisites. Unanswered questions are not blockers and do not change an issue's status or dependency links.
- Write for a coding agent: references to existing code over long explanation, no pseudocode, nothing already covered by the Coding Agent Workflow in `docs/agents-workflow.md`.

## Relations

Apply [the dependency rules](../../../../docs/agents-workflow.md#5-dependencies) to the final grouping before publishing or updating.

1. Read both sides of affected relations. Identify the direct prerequisites from the work itself and record the reason in Dependencies. Keep internal links issue-specific. Exclude related work, open questions and purely transitive paths.
2. Check for cycles at both issue and batch level. If any issue in A blocks one in a different batch B, **every open issue in A blocks every open issue in B**, even across epics. Add only missing pairs. Never expand within a batch or across an entire epic.
3. Reconcile both directions for old and new batches when membership or prerequisites change, including follow-ups. Preserve completed history and real dependencies. Read both ends back and verify the full set of pairs and absence of cycles.

## Completion

Implementation issues move to Done once a non-draft PR for them exists (Fearville's Done means submitted through a PR). Linear's GitHub integration or the implementing agent makes that move; create-issues never marks an issue Done. Partial implementations get linked follow-up issues holding the unmet acceptance criteria.
