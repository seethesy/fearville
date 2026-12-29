# Agent workflow

## Agent skills

See [skill routing](../AGENTS.md#skill-routing) for commands, including `testing-audit` for a testing review of this repository.

Both clients load the current checkout's `.agents/skills/<name>/SKILL.md` and apply `.agents/skill-context/<name>.md` when present. The `.claude/skills` symlink points to that same tree. Ignore other installations of these skills during project work. The local copy works without access to the private source.

For skill creation or maintenance use `create-skill` from any chat. Edit the private `seethesy/agent-skills` source for shared skills, project-specific skills managed there and common workflow guides. Include related documentation. Keep project-specific overrides here, outside the synchronized directories. Never edit managed copies directly. The sync workflow opens or updates a review PR and never merges it. Skill work and scheduled documentation maintenance require no ticket, synthetic key, status change or closing reference. Keep public copies free of private material.

For planning and delivery follow [parallel development](agent-guides/parallel-development.md). Keep issues feature-based. Forecast source, test, configuration, migration, generated and documentation writes across modules, open PRs and active assignments before grouping or dispatching work. Assign one owner per overlapping change. Use isolated subagents for independent research, implementation or verification when helpful, including within a batch. The coordinator integrates and validates the combined result. Only the coordinator pushes and opens the PR. Recheck ownership when the scope changes.

Keep required feature docs, maps and generated outputs with their implementation. For optional cleanup add a Docs follow-up note to the PR with the path, section and behaviour to check. [Documentation maintenance](agent-guides/documentation-maintenance.md) covers the scheduled review and a single docs PR per repository.

The existing `script-audit` is maintained locally for Fearville. It is outside the managed library.

## Multi-issue implementation and PR strategy

The invocation determines the delivery scope. A single issue, explicitly requested batch or entire epic each produces one PR. Resume the same branch when revising work.

### Batches, epics and labels

Every issue belongs to exactly one **batch**. Group compatible changes by module ownership, typically two or more issues that can be verified together. Prefer grouping compatible batches within the same Linear project into an epic. An **epic** is a Linear project that normally groups at least two batches into one branch and one PR. Reuse open groups that fit. Keep a single batch outside an epic and allow a standalone issue its own batch when there is no coherent partner. Never split work or bundle unrelated outcomes to meet a count. Names are lower-case slugs: `batch-<slug>` and `epic-<slug>`.

- **Titles carry the names.** An issue title starts with its epic name (if it is in an epic), then its batch name, then the outcome in lower case: `epic-<epic> batch-<batch> <outcome>`, for example `epic-seat-refresh batch-seat-picker enlarge the seat buttons on phones`, or `batch-<batch> <outcome>` for a batch outside an epic (names illustrative). Find a batch or epic by searching titles for its name.
- **Labels.** Fearville uses only these issue labels: `batch` on every issue, `epic` on every issue in an epic, and one complexity label `comp-1` to `comp-5`. Never create `batch-*`, `epic-*`, type (`Bug`, `task`) or status labels; the workspace's other labels belong to other teams.
- **Complexity.** Every issue in a batch carries the batch's complexity label; an epic's Linear project carries the epic's (project label `comp-1` to `comp-5`). 1 is a trivial change, 3 a typical multi-file feature, 5 a large or risky cross-cutting change. Re-rate the batch, and its epic, when issues join or leave it.
- **Priority.** Apply the batch rating to each member. Map `comp-1` to No priority, `comp-2` to Low, `comp-3` to Medium, `comp-4` to High and `comp-5` to Urgent.
- **Blockers.** Only actual supplier issues block a consuming batch. Follow [Dependencies](#5-dependencies).

### Epics: one branch, one PR (required)

Use [implement-epic](../.agents/skills/implement-epic/SKILL.md) for a Linear epic. Integrate all included batches on one branch and deliver a single PR.

- Create one epic branch from the synchronized agent base: `claude-epic-<slug>` or `codex-epic-<slug>`, where `<slug>` is the epic's name without the `epic-` prefix. It replaces the per-issue branches of [Branches and worktrees](#2-branches-and-worktrees) for the epic's issues.
- Work every issue on that branch, with at least one commit per issue whose subject starts with its key (`FEAR-123: ...`).
- Parallel subagents may work in separate worktrees, but they do not push or open PRs. Merge their work into the epic branch before the PR is opened.
- Open one PR at the end of the run. Title it with the project name and epic name, and keep issue keys out of the title and branch name. In the body, reference every issue in the project on its own line: `Fixes FEAR-n` for issues fully implemented and verified, `Part of FEAR-n` for partial ones, and `Related to FEAR-n` for issues with no change in the PR.
- Never open per-issue or stacked PRs for an epic. If the epic PR needs revisions, or a later run resumes the epic, push to the same branch and PR.
- Leave the epic PR open for developer review and merge.

### Batch PRs

- [implement-batch](../.agents/skills/implement-batch/SKILL.md) delivers exactly the requested batch, even when it belongs to an epic. Use `claude-batch-<slug>` or `codex-batch-<slug>` from the synchronized base. During an epic run, use the epic branch for all included batches.
- Include every requested issue key in the standalone batch PR title and description. Document each issue's acceptance evidence. Handle partial work before submission and follow [Statuses](#statuses).
- For separate independent assignments, use separate branches and worktrees. If the scope overlaps an active assignment, coordinate the owner first. Wait for external prerequisites to merge into `main`. When both issues ship in one PR, implement and verify the prerequisite on the integration branch first.

### Combined PRs

- To release several open PRs (epic PRs included) at once, use the [combine-prs skill](../.agents/skills/combine-prs/SKILL.md): it merges each PR's head, unchanged, onto one branch from the latest `main` (`claude-combine-<first>-<last>` or `codex-combine-<first>-<last>`), resolves conflicts and clashing migrations, and opens one PR.
- The original PRs stay open and untouched; merging the combined PR with a merge commit marks them as merged. Only Art merges it or closes the originals.

### General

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

- Use `create-issues` and [the local conventions](../.agents/skill-context/create-issues.md). Review relevant Linear issues, code, tests and docs before writing requirements. Use verified Linear keys for other issues and descriptive titles for unfiled work. Never invent identifiers.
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
- **Screens:** selected views, their state, viewer and attached PNG files when applicable.
- **Verification:** necessary automated tests and manual checks.
- **Dependencies:** direct blocking issues and relevant related issues.

Omit sections with nothing to say. Prefer references to existing code over long explanation. Avoid pseudocode, duplicated requirements, speculative implementation detail, and anything already in the [Coding agent workflow](#coding-agent-workflow). Say what must be achieved; prescribe how only when technically necessary.

Use [gen-ui-ux](../.agents/skills/gen-ui-ux/SKILL.md) for requested designs. Attach actual PNGs of selected mockups and relevant prototype states to the affected issues. Include a prototype URL as a supplement. Keep design artifacts outside the repository.

### 3. Decisions before filing

Use `refine-decision` in chat for all material questions before filing. Reuse settled answers. Leave visual choices to direct selection in the preview. Save confirmed choices and record their effect under Requirements. Hold unresolved drafts and continue independent work. Omit question sections, sequence tables and implementation plans from issue delivery.

### 4. Ownership

- New implementation issues start in Todo, unassigned.
- Assign developer-only work to Art, with explicit instructions and completion criteria.
- Separate developer work from agent implementation only when they are distinct deliverables. Resolve routine implementation details from existing conventions.
- Do not use statuses or labels to represent blocking dependencies.

### 5. Dependencies

- In Dependencies, name the actual prerequisite, its Linear key and what it provides. Within one batch write “Requires <key> in this batch for <reason>” on the dependent issue. Do not create a native blocker between batch members.
- Across batches, each actual supplier blocks every active issue in the consuming batch, including across epics. Its siblings gain no links unless they supply their own prerequisite. Identify the direct consumer in the peers' Dependencies notes. Use Related for coordination alone.
- Exclude transitive-only links, shared files, preferred order and open questions. Check issue and batch graphs for cycles. Recheck both sides on membership changes, splits, completion or partial delivery. Redirect work to the true supplier. Remove an obsolete relation only after verifying no remaining prerequisite requires it. Read back changes and respect exclusions.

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
- Resolve any unanswered legacy decision through `refine-decision` before the affected work. Verify external prerequisites are merged. A Done status alone means a PR was submitted.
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
4. For an individual issue create a branch from the synchronized base. Follow the batch and epic naming rules above for larger scopes. Individual branches use `claude-FEAR-123-description` or `codex-FEAR-123-description`. Use a hyphen, not a slash, after the prefix: Git cannot hold both a `claude` branch and `claude/...` branches.

Resume an existing issue branch instead of creating another. Never implement concurrent issues in the same working tree; use separate isolated worktrees when needed. Preserve unrelated work and never run destructive Git operations without authorization.

**Cloud sessions** (Claude Code on the web, Claude project threads) have no worktree and no persistent base branch. Use the assigned branch as it is: do not rename it or create another. Follow the PR title and body rules for the requested scope, and start each tracked commit subject with its issue key. Use `gh api` where `gh pr` and `gh run` are unavailable.

### 3. Implementation and verification

- Implement the issue's approved requirements following established code patterns.
- Make ordinary technical decisions yourself; escalate unresolved product decisions.
- Avoid unrelated refactoring, unnecessary dependencies and scope expansion.
- Add or update automated tests for the relevant acceptance criteria, edge cases and regression risks, reusing existing test infrastructure and GitHub Actions workflows.
- Run the applicable checks ([AGENTS.md](../AGENTS.md#commands)) before submitting, and document failures or verification limits.
- Name manual verification where automated testing is impractical.
- Do not claim unverified functionality is complete.
- Keep tracker keys, PR numbers, epic or batch names and history out of code, comments, tests and docs ([AGENTS.md rule](../AGENTS.md#rules)). Include the key in tracked commit subjects and follow the PR naming rules for the requested scope. The code says what it does and why, as it stands now.

### 4. Partial implementation

Partial implementation is allowed. Before submitting a non-draft PR with incomplete issue scope:

- Identify every unmet acceptance criterion.
- Use `create-issues` for linked follow-ups covering the remaining requirements and verification criteria.
- Record completed functionality and outstanding work on the original issue.
- Review affected dependencies, and redirect blockers to follow-up issues when those hold the functionality dependants need.
- Keep links between the original issue, its follow-ups and the PR.
- Avoid duplicate issues and unnecessary fragmentation. Never silently drop acceptance criteria or mark unresolved requirements as implemented.

### 5. Pull requests and completion

When any part of an issue is implemented and validated, open a non-draft PR targeting `main`. For an epic, that is the one epic PR (see [Epics](#epics-one-branch-one-pr-required)). Each PR:

- uses an individual issue key in the branch and title for a single issue, all included keys in the title and body for a batch, or the epic naming and body rules above for a whole epic;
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
