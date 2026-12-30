// The rules reference's scripts, sections and anchors (lib/game/rules-reference.ts).
import './shown-role-order.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REFERENCE_SCRIPTS,
  READ_ALOUD,
  entryOf,
  referenceRoles,
  referenceSections,
  referenceSides,
  scriptOf,
  scriptSections,
  sharedSections,
  referenceTarget,
} from '../lib/game/rules-reference.ts';
import { hofAnnounceCharges } from '../lib/game/rules/setup.ts';
import { inRoleOrder } from '../lib/game/role-order.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { CURSES, HMS_ROLES, HOF_ROLES, role } from '../lib/game/types.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { GLOSSARY } from '../lib/game/glossary.ts';

const GUIDES = ['board', 'grid', 'ritual', 'lab'];
const ids = (sections: { id: string }[]) => sections.map((s) => s.id);

void test('the reference holds the shared rules, then one script', () => {
  assert.deepEqual(
    REFERENCE_SCRIPTS.map((s) => s.label),
    ['Horrors of Fearville', 'Divine Celestials'],
  );
  assert.deepEqual(ids(sharedSections(GUIDES)), [
    'how-to-play',
    'glossary',
    'night-rite',
  ]);
  // The guides' card appears only with guides to show.
  assert.ok(!ids(sharedSections()).includes('night-rite'));
  for (const script of ['horrors', 'holyMoonStars'] as const)
    assert.deepEqual(
      ids(referenceSections({ script, riteGuides: GUIDES })),
      ids([...sharedSections(GUIDES), ...scriptSections(script)]),
    );
});

void test('each script holds its own sections, in page order', () => {
  assert.deepEqual(ids(scriptSections('horrors')), [
    'roles-horrors-townsfolk',
    'roles-horrors-traveler',
    'roles-horrors-minion',
    'roles-horrors-demon',
    'hof-curses',
    'roles-horrors-plus',
    'read-horrors',
  ]);
  assert.deepEqual(ids(scriptSections('holyMoonStars')), [
    'roles-holyMoonStars-townsfolk',
    'roles-holyMoonStars-minion',
    'roles-holyMoonStars-demon',
    'dc-curses',
    'roles-holyMoonStars-plus',
    'read-holyMoonStars',
  ]);
});

void test('each script lists every role of both versions, Plus ones marked', () => {
  assert.equal(referenceRoles('horrors').length, HOF_ROLES.length);
  assert.equal(referenceRoles('holyMoonStars').length, HMS_ROLES.length);
  assert.ok(referenceRoles('horrors').find((r) => r.id === 'mayor')?.plus);
  assert.ok(!referenceRoles('horrors').find((r) => r.id === 'doctor')?.plus);
  // A Plus script id resolves to the same catalog.
  assert.deepEqual(
    referenceRoles('horrorsPlus').map((r) => r.id),
    referenceRoles('horrors').map((r) => r.id),
  );
});

void test('bookmarks reach a remaining section of the right script', () => {
  assert.equal(referenceTarget('using-seat'), 'how-to-play');
  assert.equal(referenceTarget('dc-night-order-first'), 'dc-curses');
  assert.equal(referenceTarget('hof-counts'), 'hof-curses');
  assert.equal(referenceTarget('hof-rule-fear'), 'hof-curses');
  assert.equal(referenceTarget('glossary-fear'), 'glossary-fear');
});

void test('the script of an anchor is found from its id', () => {
  assert.equal(scriptOf('role-mayor'), 'horrors');
  assert.equal(scriptOf('roles-horrors-minion'), 'horrors');
  assert.equal(scriptOf('curse-drunk'), 'horrors');
  assert.equal(scriptOf('roles-holyMoonStars-demon'), 'holyMoonStars');
  assert.equal(scriptOf(`role-${HMS_ROLES[0].id}`), 'holyMoonStars');
  assert.equal(scriptOf('dc-curse-drunk'), 'holyMoonStars');
  // Shared by every script, or unknown.
  assert.equal(scriptOf(`glossary-${GLOSSARY[0].id}`), undefined);
  assert.equal(scriptOf('no-such-anchor'), undefined);
});

void test('every role, curse and glossary term has its anchor in a section', () => {
  const all = [
    ...sharedSections(GUIDES),
    ...REFERENCE_SCRIPTS.flatMap((s) => scriptSections(s.id)),
  ].flatMap((s) => s.items.map((i) => i.id));
  for (const r of [...HOF_ROLES, ...HMS_ROLES])
    assert.ok(all.includes(`role-${r.id}`), r.id);
  for (const c of CURSES) {
    assert.ok(all.includes(`curse-${c.id}`), c.id);
    assert.ok(all.includes(`dc-curse-${c.id}`), c.id);
  }
  for (const t of GLOSSARY) assert.ok(all.includes(`glossary-${t.id}`), t.id);
  assert.equal(new Set(all).size, all.length, 'anchors are unique');
});

void test('the sides of each script add up to all of its roles and curses', () => {
  const names = (script: 'horrors' | 'holyMoonStars') =>
    referenceSides(scriptSections(script)).map((s) => s.name);
  assert.deepEqual(names('horrors'), [
    'All',
    'Villagers',
    'Travelers',
    'Haunts',
    'Horrors',
    'Curses',
    'Plus',
  ]);
  assert.deepEqual(names('holyMoonStars'), [
    'All',
    'Villagers',
    'Haunts',
    'Horrors',
    'Curses',
    'Plus',
  ]);
  for (const [script, roles] of [
    ['horrors', HOF_ROLES],
    ['holyMoonStars', HMS_ROLES],
  ] as const) {
    const [all, ...sides] = referenceSides(scriptSections(script));
    assert.equal(all.count, roles.length + CURSES.length);
    assert.equal(
      sides.reduce((n, s) => n + s.count, 0),
      all.count,
    );
  }
});

void test('a tile’s anchor names its role or curse', () => {
  assert.equal(entryOf('role-mayor')?.role?.name, 'Mayor');
  assert.equal(entryOf('role-prophet')?.role?.name, 'Prophet');
  assert.equal(entryOf('curse-drunk')?.curse?.name, 'Drunk');
  assert.equal(entryOf('dc-curse-drunk')?.curse?.name, 'Drunk');
  assert.equal(entryOf('role-nobody'), undefined);
  assert.equal(entryOf('glossary-fear'), undefined);
});

void test('searching the reference for a role’s name finds the role', () => {
  for (const [id, name] of [
    ['apothecary', 'Lamplighter'],
    ['sphinx', 'Nightstalker'],
    ['hexer', 'Voodoo Doctor'],
    ['ghoul', 'Revenant'],
  ]) {
    const found = scriptSections('horrors').flatMap((s) =>
      s.items.filter((i) => i.text.includes(name)).map((i) => i.id),
    );
    assert.ok(
      found.some((item) => item.endsWith(id)),
      `${name}: ${found.join(', ')}`,
    );
  }
});

const TRAVELER_TEXTS = {
  executioner:
    'At the start of the game, the Storyteller picks your target, who is never the Horror. You win if your target is executed. If your target dies another way, the Storyteller gives you a new one.',
  guardian:
    'At the start of the game, the Storyteller picks your ward, who is never the Horror. Whenever your ward would die, you die in their place. You win if your ward is alive at the end of the game.',
  juror: 'You win if you vote yes on the execution of 2 other players.',
  jester:
    'You win if you are executed. The game ends at once, and you are the only winner.',
};

void test('every Traveler’s text says how they win in one sentence that starts “You win if”', () => {
  const travelers = HOF_ROLES.filter((r) => r.team === 'traveler');
  assert.deepEqual(
    Object.fromEntries(travelers.map((r) => [r.id, r.description])),
    TRAVELER_TEXTS,
  );
  for (const r of travelers) {
    const told = [r.description, ...roleTips('horrorsPlus', r.id)].join(' ');
    assert.doesNotMatch(told, /win condition|execution target/i, r.id);
  }
  // The Juror's text leaves to the tips that a vote alone is not enough.
  assert.match(
    roleTips('horrorsPlus', 'juror').join(' '),
    /counts only when that player is executed/,
  );
});

void test('the Executioner and the Guardian are told of their target and ward in the words of their role', () => {
  const g = buildFixture('night-2-no-rite', 1_800_000_000_000);
  const [holder, other] = g.players;
  for (const [id, word] of [
    ['executioner', 'target'],
    ['guardian', 'ward'],
  ]) {
    holder.role = holder.shown = id;
    holder.charge = other.id;
    g.messages = [];
    hofAnnounceCharges(g, 1);
    const [told] = g.messages.filter((m) => m.to === holder.id);
    assert.match(told.text, new RegExp(`^Your ${word} is ${other.name}\\.`));
    assert.equal(told.card!.title, `Your ${word}`);
    assert.ok(role(id)!.description.includes(`your ${word}`));
    const [win] = role(id)!.description.match(/You win if .*?\.(?= |$)/)!;
    assert.ok(told.text.endsWith(win), told.text);
  }
});

void test('Standard has only its 18 roles and five curses, Plus adds one sorted group', () => {
  for (const { id: script } of REFERENCE_SCRIPTS) {
    const standard = referenceSections({ script, includePlus: false });
    const full = referenceSections({ script });
    assert.equal(referenceSides(standard)[0].count, 23);
    assert.equal(referenceSides(full)[0].count, 35);
    assert.ok(!standard.some((section) => section.side === 'plus'));
    const plus = inRoleOrder(
      referenceRoles(script).filter((role) => role.plus),
      (role) => role.id,
    );
    const sorted = ['townsfolk', 'traveler', 'minion', 'demon'].flatMap(
      (team) =>
        plus
          .filter((role) => role.team === team)
          .map((role) => 'role-' + role.id),
    );
    assert.deepEqual(
      full.find((section) => section.side === 'plus')?.items.map((i) => i.id),
      sorted,
    );
    assert.deepEqual(
      standard,
      full.filter((section) => section.side !== 'plus'),
    );
    for (const role of plus)
      assert.equal(scriptOf('role-' + role.id, false), undefined);
  }
});

void test('both scripts end in four paragraphs to read to new players', () => {
  for (const { id: script } of REFERENCE_SCRIPTS) {
    const last = referenceSections({ script }).at(-1);
    assert.equal(last?.title, 'Read to new players');
    assert.equal(READ_ALOUD[script].length, 4);
    assert.match(last!.items[0].text, /Good wins when the Horror dies/);
    assert.match(last!.items[0].text, /one last vote/);
    assert.match(
      last!.items[0].text,
      script === 'horrors'
        ? /Welcome to Fearville/
        : /Welcome to Divine Celestials/,
    );
  }
});
