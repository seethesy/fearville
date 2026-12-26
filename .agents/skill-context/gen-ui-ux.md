# Generate UI/UX in Fearville

Fearville's standards live in [docs/design-standards.md](../../docs/design-standards.md): visual foundations, components, layout and navigation, interaction and motion, states and content, accessibility, project-specific patterns and explicit exclusions. Coding agents follow the same document when they implement frontend code, so a design that conforms to it can be built as drawn. Read the rows for the interface in hand before generating; do not restate or copy them here.

For anything that document does not cover, resolve it from the files it cites, then infer a consistent convention from representative screens. If neither establishes a standard, choose a reversible task-appropriate default internally; do not present it as an established repository rule.

These rules apply only to mockups and prototypes:

| Category | Repository standard |
|---|---|
| Viewer | Label each frame outside the product UI with its viewer role, one of Storyteller, player, evil player or guest. A player's frame shows only what that player knows, sample data included. |
| Preview and delivery | The repository has no Storybook or component preview. Build a mockup or prototype as a standalone file that copies the token values and embeds the fonts (Metal Mania, Grenze Gotisch, Manrope) from `public/fonts/`. Do not run the dev server, a build or the browser suite for a mockup unless the user asks (AGENTS.md, Commands); when they do, the `/staging` fixtures give populated screens (`docs/staging.md`, `docs/ui-review/route-map.md`). Deliver outside the repository: mockups and screenshots are never committed, and `docs/design/` holds Night Rite references only. |
| Shared design system | Never change the tokens in `app/styles/tokens.css`, `components/ui/`, fonts, assets or `docs/design-standards.md` under this skill. A design that needs a new pattern shows it in the artifact only. |
