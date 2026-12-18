# Agent workflow

Fearville work is tracked as Linear issues (`FEAR-123`). This doc has two parts: how to write issues (the create-issues skill applies it; [.agents/skills/create-issues/references/workspace.md](../.agents/skills/create-issues/references/workspace.md) restates it for that skill) and how coding agents implement them.

## Multi-issue implementation and PR strategy

When implementing several issues in succession, choose the PR strategy that minimizes redundant CI runs, merge conflicts and developer overhead without sacrificing correctness or traceability. Choose it before starting the sequence.

### Batches, epics and labels

Every issue belongs to exactly one **batch**. Aim for at least two related issues that can be verified together. An **epic** is a Linear project that normally groups at least two batches into one branch and one PR. Reuse open groups that fit. Keep a single batch outside an epic and allow a standalone issue its own batch when there is no coherent partner. Never split work or bundle unrelated outcomes to meet a count. Names are lower-case slugs: `batch-<slug>` and `epic-<slug>`.

- **Titles carry the names.** An issue title starts with its epic name (if it is in an epic), then its batch name, then the outcome in lower case: `epic-<epic> batch-<batch> <outcome>`, for example `epic-seat-refresh batch-seat-picker enlarge the seat buttons on phones`, or `batch-<batch> <outcome>` for a batch outside an epic (names illustrative). Find a batch or epic by searching titles for its name.
- **Labels.** Fearville uses only these issue labels: `batch` on every issue, `epic` on every issue in an epic, and one complexity label `comp-1` to `comp-5`. Never create `batch-*`, `epic-*`, type (`Bug`, `task`) or status labels; the workspace's other labels belong to other teams.
- **Complexity.** Every issue in a batch carries the batch's complexity label; an epic's Linear project carries the epic's (project label `comp-1` to `comp-5`). 1 is a trivial change, 3 a typical multi-file feature, 5 a large or risky cross-cutting change. Re-rate the batch, and its epic, when issues join or leave it.
- **Blockers.** If any issue in batch A blocks any issue in a different batch B, every open issue in A blocks every open issue in B, including across epics. Use [Linear relations](#5-dependencies) to enforce this.

### Epics: one branch, one PR (required)

An epic is a Linear project, implemented with the [implement-epic skill](../.agents/skills/implement-epic/SKILL.md). It is always delivered as a single branch and a single PR. The batch, stacked and independent strategies below are for issues outside an epic run.

- Create one epic branch from the synchronized agent base: `claude-epic-<slug>` or `codex-epic-<slug>`, where `<slug>` is the epic's name without the `epic-` prefix. It replaces the per-issue branches of [Branches and worktrees](#2-branches-and-worktrees) for the epic's issues.
- Work every issue on that branch, with at least one commit per issue whose subject starts with its key (`FEAR-123: ...`).
- Parallel subagents may work in separate worktrees, but they do not push or open PRs. Merge their work into the epic branch before the PR is opened.
- Open one PR at the end of the run. Title it with the project name and epic name, and keep issue keys out of the title and branch name. In the body, reference every issue in the project on its own line: `Fixes FEAR-n` for issues fully implemented and verified, `Part of FEAR-n` for partial ones, and `Related to FEAR-n` for issues with no change in the PR.
- Never open per-issue or stacked PRs for an epic. If the epic PR needs revisions, or a later run resumes the epic, push to the same branch and PR.
- Do not merge the epic PR without Art's explicit go-ahead.

### Batch PRs (preferred for related work)

- Combine closely related issues into one branch and PR when they form a coherent, jointly verifiable deliverable.
- Prefer batching issues that modify overlapping systems or files, provided their requirements are compatible.
- Do not combine unrelated issues only to reduce PR count.
- A Linear batch (see [Batches, epics and labels](#batches-epics-and-labels)) outside an epic is one branch and one PR: name the branch `claude-batch-<slug>` or `codex-batch-<slug>`. Inside an epic, its issues go on the epic branch.
- Reference every included issue key in the PR title and description, and document each issue's completed acceptance criteria.
- Before submitting, verify every included issue's acceptance criteria. Create follow-up issues for incomplete requirements and update affected dependencies.
- Target `main`. Issue statuses follow [Statuses](#statuses).

### Stacked PRs (preferred for sequential dependencies)

- Use native GitHub stacked PRs when issues need distinct PRs but later work depends on earlier unmerged changes.
- Create the first issue branch from the synchronized agent base branch, and each later branch from its predecessor, not independently from `main`.
- Keep each PR focused on its issue and set its base to the preceding branch.
- Use GitHub's native stack tooling when available, including cascading rebases and stack merging.
- Preserve Linear dependencies and reference the relevant issue key in every PR.
- Do not merge dependent PRs out of order or bypass required checks.
- Make sure Linear's GitHub integration recognizes each PR in the stack, including PRs whose base is another feature branch.

### Independent PRs

- Use separate branches from the latest synchronized base for independent work that gains nothing from batching or stacking.
- When concurrent agents modify overlapping functionality, agree the integration order and reconcile against the latest `main` before merging.
- Do not stack branches across the Claude and Codex worktrees without explicit coordination.

### Combined PRs

- To release several open PRs (epic PRs included) at once, use the [combine-prs skill](../.agents/skills/combine-prs/SKILL.md): it merges each PR's head, unchanged, onto one branch from the latest `main` (`claude-combine-<first>-<last>`), resolves conflicts and clashing migrations, and opens one PR.
- The original PRs stay open and untouched; merging the combined PR with a merge commit marks them as merged. Only Art merges it or closes the originals.

### General

- Prefer one coherent batch PR over several stacked PRs when separate review boundaries add little.
- Never sacrifice testing, acceptance criteria or Linear traceability to reduce PR count.
- Avoid unnecessary rebases and repeated CI runs; preserve unrelated work.
- Keep the persistent `claude` and `codex` base branches free of issue-specific commits.

### Statuses

Use only **Todo**, **In Progress** and **Done**. Linear's GitHub integration moves issues where it can. An agent moves an issue by hand only at these two points, and only when the integration has not already done it:

- to **In Progress** when implementation starts;
- to **Done** once a non-draft PR for the issue exists. For Fearville, Done means submitted through a PR, not necessarily complete, reviewed or merged.

For an epic, the single epic PR is each issue's PR. Once it is open and not a draft, move to Done each issue it implements fully or partly (with follow-ups, see [Partial implementation](#4-partial-implementation)). Issues with no change in it stay where they are.

Never move an issue to Done because work started or only a draft PR exists. Do not repeat a move the integration already made.

## Writing issues

### 1. Research and creation

- Review relevant Linear issues, code, tests and docs before writing requirements.
- Check for duplicates or overlapping work; update existing issues when appropriate.
- Separate established requirements from assumptions. Never invent code structures, APIs, file paths or issue references.
- Each issue is a coherent, independently verifiable deliverable. Split work with distinct dependencies, outcomes or verification; avoid excessive fragmentation.
- File every issue into a batch, and an epic where one fits, with the title, labels and complexity of [Batches, epics and labels](#batches-epics-and-labels). Set priorities and relations.

### 2. Structure

Write concise, implementation-ready descriptions with these sections when they apply:

- **Objective:** what must be done and why.
- **Requirements:** required behaviour, scope, constraints and relevant exclusions.
- **Acceptance Criteria:** explicit, testable outcomes covering normal behaviour, edge cases and regressions.
- **Technical Context:** verified architecture, files, conventions and constraints.
- **Developer Questions:** unresolved decisions that need the developer.
- **Verification:** necessary automated tests and manual checks.
- **Dependencies:** direct blocking issues and relevant related issues.

Omit sections with nothing to say. Prefer references to existing code over long explanation. Avoid pseudocode, duplicated requirements, speculative implementation detail, and anything already in the [Coding agent workflow](#coding-agent-workflow). Say what must be achieved; prescribe how only when technically necessary.

When an issue or an open decision calls for a UI or UX mockup or prototype, produce it with the [gen-ui-ux skill](../.agents/skills/gen-ui-ux/SKILL.md), which applies [design-standards.md](design-standards.md). Link the result from the issue; mockups are not committed.

### 3. Developer questions

- Ask about decisions that materially affect functionality, game mechanics, scope, security, cost or architecture. Leave routine implementation choices to coding agents.
- Do not ask about decisions already settled in code, docs, Linear or earlier developer answers.
- Number questions Q1, Q2, ... with concise context, options and a recommendation where useful, directly in the issue description. The developer records answers there before implementation is dispatched.
- An issue with an unanswered required question is not ready: coding agents skip it until the answer is recorded under Developer Questions. No label marks it.
- Unanswered questions are not blockers and must not change the issue's status or dependency links.
- Create a separate decision issue only when independently tracked developer work is genuinely needed or a shared decision affects several issues.

### 4. Ownership

- New implementation issues start in Todo, unassigned.
- Assign developer-only work to Art, with explicit instructions and completion criteria.
- Separate developer work from agent implementation only when they are distinct deliverables. Routine clarification questions stay on implementation issues.
- Do not use statuses or labels to represent blocking dependencies.

### 5. Dependencies

- Record the actual prerequisite and its reason in Dependencies. Within one batch link only direct issue prerequisites. Related work, priority and unanswered developer questions do not create blockers.
- Before writing, check the issue and batch graphs for cycles, including paths through other batches. Resolve conflicting groupings before expanding links. Never infer a direct dependency from a transitive path alone.
- For each direct cross-batch dependency, add missing Linear blocks relations from every open prerequisite issue to every open dependent issue. Two issues blocking three require six links. Do not expand to the whole epic or rewrite completed work.
- On creation, moves, splits, follow-ups or completion, recheck incoming and outgoing links for both old and new batches. Redirect outstanding prerequisites to their actual follow-ups. Remove obsolete expanded links only after confirming no real dependency remains. Read back both directions and verify coverage and cycle freedom.

### 6. Quality and efficiency

- Acceptance criteria are objective, complete and verifiable.
- Name required tests without restating the existing testing or CI workflow.
- Keep project terminology and conventions.
- Do not duplicate requirements across issues.
- Optimize descriptions for coding-agent comprehension and token efficiency without dropping essential detail.
- Surface genuine requirement conflicts instead of making unsupported assumptions.

## Coding agent workflow

### 1. Before implementation

- Read the whole Linear issue: description, acceptance criteria, dependencies and developer answers.
- If required developer questions are unanswered, ask before implementing the affected functionality. Never invent product decisions or repeat answered questions.
- Inspect relevant code, tests and docs, and follow existing architecture and conventions.
- For any issue that touches frontend code (pages and CSS under `app/`, `components/`, UI hooks in `hooks/`), read the rows of [design-standards.md](design-standards.md) that apply before writing code, and follow them.
- Check whether implementation has already started; resume existing work rather than duplicating it.
- Move the issue to In Progress (see [Statuses](#statuses)).

### 2. Branches and worktrees

Use the designated environment:

- Claude: `Fearville-Claude` worktree, persistent `claude` base branch.
- Codex: `Fearville-Codex` worktree, persistent `codex` base branch.

Before starting a new issue:

1. Verify the worktree has no unrelated uncommitted changes or active work that could be disrupted.
2. Fetch the latest `origin/main`.
3. Fast-forward the persistent base branch to `origin/main`. If that cannot be done safely, investigate the divergence rather than resetting, rebasing, force-pushing or discarding changes.
4. Create an issue branch from the synchronized base: `claude-FEAR-123-description` or `codex-FEAR-123-description`. Use a hyphen, not a slash, after the prefix: Git cannot hold both a `claude` branch and `claude/...` branches.

Resume an existing issue branch instead of creating another. Never implement concurrent issues in the same working tree; use separate isolated worktrees when needed. Preserve unrelated work and never run destructive Git operations without authorization.

### 3. Implementation and verification

- Implement the issue's approved requirements following established code patterns.
- Make ordinary technical decisions yourself; escalate unresolved product decisions.
- Avoid unrelated refactoring, unnecessary dependencies and scope expansion.
- Add or update automated tests for the relevant acceptance criteria, edge cases and regression risks, reusing existing test infrastructure and GitHub Actions workflows.
- Run the applicable checks ([AGENTS.md](../AGENTS.md#commands)) before submitting, and document failures or verification limits.
- Name manual verification where automated testing is impractical.
- Do not claim unverified functionality is complete.
- Keep tracker keys, PR numbers, epic or batch names and history out of code, comments, tests and docs ([AGENTS.md rule](../AGENTS.md#rules)). The issue key belongs in the branch name, commit subjects and PR; the code says what it does and why, as it stands now.

### 4. Partial implementation

Partial implementation is allowed. Before submitting a non-draft PR with incomplete issue scope:

- Identify every unmet acceptance criterion.
- Create linked follow-up Linear issues holding the remaining requirements and their verification criteria.
- Record completed functionality and outstanding work on the original issue.
- Review affected dependencies, and redirect blockers to follow-up issues when those hold the functionality dependants need.
- Keep links between the original issue, its follow-ups and the PR.
- Avoid duplicate issues and unnecessary fragmentation. Never silently drop acceptance criteria or mark unresolved requirements as implemented.

### 5. Pull requests and completion

When any part of an issue is implemented and validated, open a non-draft PR targeting `main`. For an epic, that is the one epic PR (see [Epics](#epics-one-branch-one-pr-required)). Each PR:

- includes the Linear issue key in its title and branch name, which links it to the issue (an epic PR instead references each issue in its body);
- summarizes the implemented functionality and relevant technical changes;
- documents tests run, results and verification limits;
- references follow-up issues for incomplete acceptance criteria;
- contains no unrelated changes.

Then move the issue to Done (see [Statuses](#statuses)).

### 6. PR outcomes and dependencies

- PRs pass the applicable GitHub Actions checks before merging unless an exception is explicitly authorized.
- If a PR needs revisions, keep using the existing issue and PR.
- If a PR is rejected, abandoned or closed unmerged with no valid replacement, reopen the original issue when its submitted implementation is no longer valid.
- A merged PR does not necessarily fulfil every requirement of a partially implemented issue.
- When a PR merges, re-evaluate dependent issues. Remove or update blocking relations only when the required functionality has actually been delivered or the dependency is no longer needed.
- Keep traceability between original issues, partial implementations, follow-ups and merged code.
- Do not create labels or statuses to track PR state; Linear's GitHub integration shows it.

### 7. General

- Prioritize correctness, clear requirements, minimal developer intervention and efficient token use.
- Read only relevant files and context; avoid repository-wide exploration.
- Approved Linear requirements and developer decisions define intended behaviour. Existing code and tests show current behaviour; they do not override approved changes.
- Do not duplicate investigation, implementation or Linear work already done.
- When blocked, report the specific obstacle rather than making unsupported assumptions.
