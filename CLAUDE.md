@AGENTS.md

## Claude Code notes

- `.claude/settings.json` denies reads of the do-not-read paths above, and refuses merging a PR, force pushes, hard resets, `git clean`, deploys and `xcodebuild`.
- Keep replies short. Put implementation evidence in the PR.
- Follow [skill routing](AGENTS.md#skill-routing) and [the project workflow](docs/agents-workflow.md). Use the checkout's `.claude/skills` link to `.agents/skills`. For ticket-free skill maintenance use `create-skill`.
