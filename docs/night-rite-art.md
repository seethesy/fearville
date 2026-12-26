# Night Rite artwork

The approved painted assets are shared by the Night Rite and the standalone puzzle room. Runtime images live in `public/rite/`; `lib/rite/art-assets.ts` is the generated index. Labels, actions, puzzle state and rules stay in the application. The import adds 193 optimized WebP files, approximately 13.8 MiB in total; each screen loads only the images it displays.

## Registration and responsive layout

- **Escape:** boards are painted at 5×5, 6×6 and 7×7, with the gate on the carriage's row: the third row on 5×5 and 6×6, the fourth on 7×7. `RITE_ART.boards` records each board's painted squares (`play`) and gate (`exit`). `EscapeFrame` picks the art by `size` and passes the rim and the width of the squares to CSS as `--escape-rim` and `--escape-play`, so `.escape-board` covers exactly the painted squares and pieces placed by percentage line up at every size. The 5×5 and 6×6 boards have a 24px rim in 384px (6.25%). The 7×7 board has a 16px rim in 424px (3.77%), which gives 40px squares in a 303px frame and 44px squares in a 334px frame. The painted 8×8 board is not used. `Wreckage` draws every block, and gives the red carriage a red painted frame, a thin red line and a small still glow, so the Puzzle Room, the Night Rite and the guides show the same carriage. It is the only red block; the other blocks have gold frames, which are much lighter, so the carriage's dark frame also marks it in greyscale. The picture is 2px smaller on each side than its squares and the glow is cut off at their edge, so the glow reaches no other block's picture. The painted carriage faces the gate; nothing needs to mirror it.
- **Laboratory:** `LaboratoryShelves` uses container queries to switch the room and its shelf anchors together. Vials keep the painted 60×106 glass, but only the three shapes whose body is wide from bottom to top are drawn: the straight jar, the cylinder and the wide jar. `lib/rite/vial-art.ts` maps each saved `Vial.shape` onto one of them (conical flask and bottle to the straight jar, test tube to the cylinder, round flask to the wide jar), so saved and generated puzzles keep their data, and gives each drawn shape a liquid clip just inside the glass and a layer height (17 units, 12.5 in the wide jar, whose short body keeps all four layers below its rim). Each layer also has a static glow in its own colour (ink lifted so it shows on the dark room), drawn as a blurred copy behind the liquid so it never covers a neighbouring layer. The shelf baseline and the selected outline follow the drawn shape. Each rendered vial gets a React-generated clip ID; multiple vigils can safely reuse vial identifiers. Extra vials form another room rather than dropping game data or inventing a third painted shelf. Very narrow screens can scroll the shelves while keeping 44px targets.
- **Sphinx:** locations keep their west-to-east order. The street and trays scroll together in the Night Rite. The standalone room retains its native selection controls and clue marking, with a painted street, tray frames and token previews. The tray corners use border-image slicing rather than scaling the ornament with the whole panel.
- **Divination:** three Omens sets sit in the tablet's three pale bands. Altar controls use the chamber as scenery behind opaque readable cards. The symbols and all 28 setting illustrations remain separate assets.

## Grimoire sizing

`Grimoire` is shared by both modes. It selects its layout from the available reader width, not the viewport. Below 520px it stacks each three-symbol group above its setting. At 520px it uses horizontal rows; at 1000px it changes to the open spread. The current 720px Night Rite shell therefore uses a single page even on desktop.

Symbols stay 48×48px, setting artwork stays 180×80px, and labels stay 14px with an 18px line height. Narrow rows use 232px for Candles, Offerings and Dial, or 196px for Chalice and Incense. Horizontal rows use 152px, leaving clearance beneath three-line labels. Page height follows the actual entry count; the active category scrolls vertically. Category controls and Previous/Next remain outside the parchment with 44px minimum targets.

Single pages use 56px top/bottom and 36px side content insets. Containers below 252px reduce the side insets to 24px while preserving the reading sizes. The open spread uses 72px above the header and 160px beneath the last row to clear the deep worn edge. Its continuous painted spine uses whole-width top/middle/bottom slices. No game text is baked into either page.

## Guide pictures

The Night Rite guides (Rules section, `/rules`, Help and the night 1 tutorial card) draw every picture with the same components as the puzzles, so a change to the art reaches the guides with no extra step. `components/tutorials/rite-scenes.tsx` builds one small static scene per guide picture: the red carriage and wreckage on the painted 6×6 board, `VialArt` before and after a pour, the places and street, the clue cards, the omens tablet, grimoire cover and altar art, and a grimoire entry on the painted page frame. `RiteDiagramArt` announces each scene as one image with its text from `DIAGRAM_ALT` (`lib/tutorials/diagrams.ts`). The two turn-order pictures stay a ring diagram of four seats, since no puzzle art shows players, with the carriage or a vial at the centre. Scenes are styled in `app/styles/rite/guides.css` and set the Night Rite colours themselves, because they appear outside `.night-rite`. They never animate.

## Regenerating exports

Run `scripts/import-rite-art.mjs` with the approved `fearville-puzzle-assets` and `fearville-background-assets` source pack directories:

```powershell
$env:FEARVILLE_SHARP_MODULE = '<path to a separately installed Sharp module>'
node scripts/import-rite-art.mjs --sprites '<sprite pack>' --surfaces '<surface pack>'
```

A small pack can add or replace a few images without the original packs. The importer then changes only the images its `manifest.json` names, with their entries in the index and the manifest:

```powershell
node scripts/import-rite-art.mjs --supplement '<small pack>'
```

The pack lists each image with one source at 2x and its size at 1x, plus the squares and the gate for an Escape board (the shape is described at `importSupplement`). Its exports are lossy WebP at quality 88, so a 5×5 or 7×7 board weighs about 100 KB at 2x. Run the supplement again after a full import, which does not know its images.

The `escape-art` supplement holds the red carriage and the 5×5 and 7×7 boards. Its `make.py` (Python with Pillow and numpy) makes the sources from copies of the app's lossless 2x exports, which are in its `base` folder: it takes the painted cell lines out of the stone of the painted 6×6 and 7×7 boards, covers the painted gate with a stretch of the same frame, narrows the 7×7 rim from 48px to 32px, and draws the new lines and the gate at the painted lines' colour and strength. The carriage is the painted gold-framed one with its frame tinted red, its colours lifted and the picture mirrored. `escape-art` is kept with the project's shared files (`puzzle-epics/escape-art/`), not in the repository.

Sharp is an authoring tool, not an app dependency. The importer preserves transparency, creates explicit density variants, and regenerates the index and provenance manifest. Do not hand-edit generated exports or add source atlases and review screenshots to the repository. Run `npm run check` before committing an import or a consuming component change.
