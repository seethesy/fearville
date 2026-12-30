// The drawn role and curse icons (components/role-art.ts), and who may color
// one by its team (components/role-icon.tsx).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CURSE_ART, ROLE_ART } from '../components/role-art.ts';
import { ALL_ROLES, CURSES, HOF_ROLES } from '../lib/game/types.ts';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

void test('every role of both scripts and every curse has a drawing', () => {
  for (const { id } of HOF_ROLES) assert.ok(ROLE_ART[id], id);
  assert.deepEqual(
    Object.keys(CURSE_ART).sort(),
    CURSES.map((c) => c.id).sort(),
  );
  for (const [id, shapes] of Object.entries({ ...ROLE_ART, ...CURSE_ART })) {
    assert.ok(shapes.length, id);
    for (const [paint, d] of shapes) {
      assert.match(paint, /^[amfd-]{2}$/, id);
      assert.match(d, /^M/, id);
    }
  }
});

void test('every retired role has a line icon', () => {
  const icons = read('components/role-icon.tsx');
  for (const { id } of ALL_ROLES)
    if (!ROLE_ART[id])
      assert.match(icons, new RegExp(`\\n  ${id}:`), `${id} icon`);
});

void test('only screens where the viewer knows the team color an icon by it', () => {
  const files = ['app', 'components'].flatMap((folder) =>
    readdirSync(new URL(folder, root), { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('.tsx'))
      .map((path) => `${folder}/${path.replaceAll('\\', '/')}`),
  );
  assert.deepEqual(
    files
      .filter((path) =>
        /<(?:Role|Curse)Icon[^>]*tone=(?!"neutral")/.test(read(path)),
      )
      .sort(),
    [
      // The Storyteller's sheet of a seat: the roles Wukong named.
      'app/table/page/seat-sheet.tsx',
      // AI games, in the Admin console: nobody is dealt a role in one.
      'components/admin/ai-games/controls.tsx',
      // Every role of the script, in Notes: no player is named beside one.
      'components/player-notes/roles.tsx',
      // The Storyteller's placement chips, pills and cards.
      'components/role-assignment-palette.tsx',
      'components/role-button.tsx',
      'components/role-card.tsx',
      // The viewer's own card, which names their team.
      'components/role-reveal-card.tsx',
      // Every role of the script, in Rules: its tiles and their popup.
      'components/rules-roles.tsx',
      // A finished game, where every player's role is known.
      'components/session-recap/ending-parts.tsx',
      // The abilities Wukong holds, on their own card: no player is named.
      'components/wukong-card.tsx',
    ],
  );
});
