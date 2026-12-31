# Fearville

All rights are reserved

Own-account Cloudflare configuration and durable-data transfer: [Deploy](docs/cloudflare-deploy.md). Deployments run through CI only.

A text-only companion for games played in person or online: a web app, shared Cloudflare Worker/D1 backend, and Capacitor iPhone shell. The shell loads the hosted web UI, so features use the same server-authoritative rules and action forms everywhere. There is no Android shell yet.

Horrors of Fearville (default) and Divine Celestials each come in a Standard script for 5–10 players and a Plus script for 8–20. The Storyteller runs the game; players use their phones at the table.

## Quick start

```sh
npm ci
npm run dev        # local setup and database: docs/setup.md
npm run check      # format + lint + affected unit tests
```

## Docs

- [docs/setup.md](docs/setup.md): run locally with local D1
- [docs/testing.md](docs/testing.md): test commands, integration runner, CI
- [docs/deploy.md](docs/deploy.md): hosting and deploys
- [docs/mobile.md](docs/mobile.md): iOS and TestFlight
- [docs/account-setup.md](docs/account-setup.md): Google and Apple sign-in
- [docs/social-system.md](docs/social-system.md): progression, Elo, stats, privacy
- [docs/features.md](docs/features.md): sessions, scripts, tutorials, social, hub
- [docs/night-rite.md](docs/night-rite.md): Night Rite puzzles
- [docs/admin-runbook.md](docs/admin-runbook.md): admin access, console, audit and live text
- [docs/staging.md](docs/staging.md): staging.fearville.app, isolated test data and sign-in setup
- [docs/deploy-pipeline.md](docs/deploy-pipeline.md): CI-only deployment to staging then production on every merge, pausing and rollback
- [docs/architecture.md](docs/architecture.md): system overview, data ownership and constraints
- [REPO_MAP.md](REPO_MAP.md): where each feature's code, docs and tests live
- [AGENTS.md](AGENTS.md): rules for coding agents
