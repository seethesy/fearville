// The words of Divine Celestials: what its roles, pages and refusals may say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
  CURSES,
  HMS_FIRST,
  HMS_OTHER,
  HMS_ROLES,
  roleNameNow,
  type Game,
} from '../lib/game/types.ts';
import { namedNow } from '../lib/game/lobby.ts';
import { ROLE_TIPS } from '../lib/game/role-tips.ts';
import { view } from '../lib/game/view.ts';
import { night } from './night-answer.ts';

const root = new URL('../', import.meta.url);
const host = { id: 'host', host: true };
const REGISTER = /regist/i;

void test('no role, hint or curse of Divine Celestials says that a player registers as anything', () => {
  for (const r of HMS_ROLES) assert.doesNotMatch(r.description, REGISTER, r.id);
  for (const c of CURSES) assert.doesNotMatch(c.description, REGISTER, c.id);
  for (const [id, tips] of Object.entries(ROLE_TIPS.holyMoonStars))
    assert.doesNotMatch(tips.join(' '), REGISTER, id);
});

void test('nor does any page of its night tasks, for the player or the Storyteller', () => {
  let pages = 0;
  for (const [order, n] of [
    [HMS_FIRST, 1],
    [HMS_OTHER, 2],
  ] as const)
    for (const role of order)
      for (const state of ['healthy', 'feared'] as const) {
        let g: Game;
        try {
          ({ g } = night('celestialsPlus', role, n, state));
        } catch {
          continue; // A step without a player, such as the introductions.
        }
        for (const actor of [host, { id: g.players[0].id, host: false }]) {
          const page = JSON.stringify(view(g, actor, 1, 1));
          assert.doesNotMatch(page, REGISTER, `${role} ${n} ${state}`);
          pages++;
        }
      }
  assert.ok(pages > 80, `${pages} pages`);
});

void test('nor any text in the code of the script alone', () => {
  for (const folder of ['lib/game/hms/', 'lib/game/hms-view/'])
    for (const file of readdirSync(new URL(folder, root))) {
      const code = readFileSync(new URL(folder + file, root), 'utf8')
        .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
        .replaceAll('registersEvil', '');
      assert.doesNotMatch(code, REGISTER, file);
    }
});

void test('a recap kept with the name Polestar shows the Sunlight', () => {
  assert.equal(roleNameNow('Polestar'), 'Sunlight');
  assert.equal(HMS_ROLES.find((r) => r.id === 'polestar')!.name, 'Sunlight');
  const recap = {
    players: [{ name: 'Wren', role: 'Polestar', shown: 'Polestar' }],
  } as unknown as Parameters<typeof namedNow>[0];
  const [wren] = namedNow(recap).players;
  assert.deepEqual([wren.role, wren.shown], ['Sunlight', 'Sunlight']);
});
