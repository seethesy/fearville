// The Vengeful curse: the one declaration a Vengeful player owes when they
// die, and that nobody but the Storyteller learns why a target outlived it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newRecord, readTable } from '../lib/game/cpu/record.ts';
import { execute } from '../lib/game/engine.ts';
import { setPhase } from '../lib/game/engine/phase.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { recapOf } from '../lib/game/lobby.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { scriptSections } from '../lib/game/rules-reference.ts';
import { hms } from '../lib/game/rules/shared.ts';
import { NO_ONE_DIED } from '../lib/game/rules/vengeful.ts';
import {
  curseDef,
  newGame,
  newPlayer,
  type Game,
  type Player,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { fixedIds } from './fixed-ids.ts';

const NOW = 1_800_000_000_000;
const host = { id: 'host', host: true };
const DESCRIPTION =
  'When you die, you must declare a player. After a night death you declare the next morning; after a day death you declare at once. A Good target dies instantly. Otherwise, everyone sees only that no one died.';
const SAID = 'P1: “I am Vengeful and I declare that P2 will die.”';
/** Anything that would tell a player why nobody died. */
const WHY =
  /surviv|spared|protect|saved by|extra life|shield|they are (Evil|Neutral|Sinful)|not Good|registers?/i;

type Script = 'horrorsPlus' | 'holyMoonStars';
// Seat 1 is Vengeful and seat 2 the target.
const ROLES: Record<Script, string[]> = {
  horrorsPlus: [
    'judge',
    'doctor',
    'watchman',
    'teacher',
    'magistrate',
    'guardian',
    'basilisk',
    'monster',
  ],
  holyMoonStars: [
    'stargazer',
    'insomniac',
    'halo',
    'prophet',
    'comet',
    'celestial',
    'astrophage',
    'werewolf',
  ],
};
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const seen = (g: Game, n: number) => view(g, as(g, n), 1, NOW);
const act = (g: Game, n: number, c: object) =>
  execute(g, n ? as(g, n) : host, c as never, NOW);

/** A table by day where the Vengeful player has just been executed. */
function table(
  script: Script,
  target: Partial<Player> = {},
  prepare: (g: Game) => void = () => {},
) {
  const g = newGame('AVENGE', 'Host');
  g.script = script;
  g.players = ROLES[script].map((role, i) => ({
    ...newPlayer(`P${i + 1}`, i + 1),
    role,
    shown: role,
  }));
  g.night = g.day = 1;
  hms(g);
  setPhase(g, 'dayReview', NOW);
  // The Celestial and the Guardian of the list do nothing unless asked.
  P(g, 6).used = P(g, 6).poisoned = true;
  P(g, 1).curse = 'vengeful';
  Object.assign(P(g, 2), target, target.role && { shown: target.role });
  act(g, 0, { action: 'execute', target: P(g, 1).id, override: true });
  settle(g);
  assert.ok(!P(g, 1).alive);
  prepare(g);
  return g;
}
function settle(g: Game, extra: object = {}) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g))
    act(g, 0, { action: 'resolveDeath', death: d.id, ...extra });
}
const declare = (g: Game, target = 2) =>
  act(g, 1, { action: 'hagDeclare', target: P(g, target).id });
const told = (g: Game) =>
  g.messages.filter((m) => m.to === 'all').map((m) => m.text);

type Case = {
  name: string;
  script: Script;
  why: string;
  target?: Partial<Player>;
  prepare?: (g: Game) => void;
};
const OUTLIVES: Case[] = [
  {
    name: 'an Evil target',
    script: 'horrorsPlus',
    target: { role: 'basilisk' },
    why: 'they are Evil',
  },
  {
    name: 'a Neutral target',
    script: 'horrorsPlus',
    target: { role: 'jester' },
    why: 'they are Neutral',
  },
  {
    name: 'a Sinful Villager',
    script: 'horrorsPlus',
    target: { curse: 'sinful' },
    why: 'they are Sinful and register as Evil',
  },
  {
    name: 'an Evil target in Divine Celestials',
    script: 'holyMoonStars',
    target: { role: 'miasma' },
    why: 'they are Evil',
  },
  {
    name: 'a Good target with an extra life',
    script: 'holyMoonStars',
    target: { extraLife: 1 },
    why: 'an extra life',
  },
  {
    name: 'a Good target the Celestial shields',
    script: 'holyMoonStars',
    prepare: (g) => (P(g, 6).poisoned = false),
    why: 'the Celestial',
  },
];
/** One declaration on seat 2, before and after its outcome. The ids repeat. */
function declared(c: Omit<Case, 'name' | 'why'>) {
  return fixedIds(11, () => {
    const g = table(c.script, c.target, c.prepare);
    const pages = () => g.players.map((_, i) => seen(g, i + 1));
    const reply = declare(g);
    const before = pages();
    const lines = g.log.length;
    settle(g);
    return { g, reply, before, after: pages(), lines };
  });
}
/** A page without its own player's character and without ids. */
const plain = (page: ReturnType<typeof seen>) =>
  JSON.stringify({ ...page, character: null }).replace(
    /[0-9a-f]{8}-0000-4000-8000-[0-9a-f]{12}/g,
    'id',
  );

void test('the curse, its tips and the message at death all say what the table will see', () => {
  assert.equal(curseDef('vengeful')!.description, DESCRIPTION);
  for (const script of ['horrors', 'holyMoonStars'] as const) {
    assert.ok(
      scriptSections(script)
        .flatMap((s) => s.items)
        .some((item) => item.text === `Vengeful ${DESCRIPTION}`),
      script,
    );
  }
  const tips = roleTips('horrors', 'vengeful').join(' ');
  assert.match(tips, /It is a clue, not proof\./);
  assert.doesNotMatch(tips, /must be|surviv/i);
  for (const script of ['horrorsPlus', 'holyMoonStars'] as const) {
    const g = table(script);
    assert.equal(seen(g, 1).character!.curse!.description, DESCRIPTION);
    assert.equal(
      g.messages.findLast((m) => m.to === P(g, 1).id)!.text,
      'You died. You are Vengeful: declare a player now on your Game page. A Good player dies at once. Otherwise, everyone sees only that no one died.',
    );
  }
});

void test('a Good target dies at once and everybody sees it', () => {
  for (const script of ['horrorsPlus', 'holyMoonStars'] as const) {
    const { g, reply } = declared({ script });
    assert.equal(reply, 'Declaration made.');
    assert.ok(!P(g, 2).alive && !P(g, 2).publicAlive);
    assert.equal(told(g).at(-1), SAID);
    assert.ok(!told(g).includes(NO_ONE_DIED));
    assert.ok(g.log.some((l) => l.public && l.text === 'P2 died (Vengeful).'));
    for (let n = 1; n <= 8; n++)
      assert.equal(
        seen(g, n).players.find((p) => p.id === P(g, 2).id)!.publicAlive,
        false,
      );
  }
});

for (const c of OUTLIVES)
  void test(`${c.name} lives, and every player sees only that no one died`, () => {
    const { g, reply, after, lines } = declared(c);
    assert.equal(reply, 'Declaration made.');
    assert.ok(P(g, 2).alive && P(g, 2).publicAlive);
    assert.deepEqual(told(g).slice(-2), [SAID, NO_ONE_DIED]);
    // The log gains the same two public lines.
    assert.deepEqual(
      g.log
        .filter((l) => l.public)
        .slice(-2)
        .map((l) => l.text),
      [SAID, NO_ONE_DIED],
    );
    after.forEach((page, i) => {
      assert.equal(page.messages.at(-1)!.text, NO_ONE_DIED, `P${i + 1}`);
      assert.doesNotMatch(
        JSON.stringify([
          page.messages.slice(-2),
          page.log.filter((l) => /Vengeful|died/.test(l.text)),
        ]),
        WHY,
        `P${i + 1}`,
      );
    });
    // Nobody is told anything in private either.
    assert.ok(g.messages.slice(-2).every((m) => m.to === 'all'));
    // The Storyteller reads who it was and why they lived.
    const why = g.log.slice(lines).filter((l) => !l.public);
    assert.ok(
      why.some((l) => l.text === `P2 survives (Vengeful; ${c.why}).`),
      JSON.stringify(why),
    );
    assert.ok(
      view(g, host, 1, NOW).log.some((l) => l.text.includes(`; ${c.why})`)),
    );
    // The recap everybody reads after the game keeps the public lines alone.
    g.phase = 'ended';
    const recap = recapOf(g, NOW);
    const about = recap.decisions.filter((d) =>
      /Vengeful and I declare|No one died/.test(d.text),
    );
    assert.equal(about.length, 2);
    assert.doesNotMatch(
      JSON.stringify([about, recap.decisions.slice(-1), recap.messages]),
      WHY,
    );
  });

void test('no page tells the targets apart: before the outcome all are the same, after it all who lived', () => {
  for (const script of ['horrorsPlus', 'holyMoonStars'] as const) {
    const good = declared({ script });
    const lived = OUTLIVES.filter((c) => c.script === script).map(declared);
    // Seats 3 to 6 are Good and know nobody's team; seat 1 declares.
    for (const n of [1, 3, 4, 5, 6]) {
      for (const other of lived)
        assert.equal(plain(other.before[n - 1]), plain(good.before[n - 1]));
      for (const other of lived.slice(1))
        assert.equal(plain(other.after[n - 1]), plain(lived[0].after[n - 1]));
    }
    for (const other of lived) assert.equal(other.reply, good.reply);
  }
});

void test('the Storyteller is asked about each death, and overruling it changes only what happens', () => {
  const spared = table('horrorsPlus');
  declare(spared);
  const settling = (g: Game, extra: object) =>
    act(g, 0, {
      action: 'resolveDeath',
      death: pendingDeath(g)!.id,
      ...extra,
    });
  assert.throws(() => settling(spared, { outcome: 'spare' }), /suggested/);
  settling(spared, {
    outcome: 'spare',
    override: true,
    reason: 'P2 bribed me',
  });
  assert.ok(P(spared, 2).alive);
  assert.equal(told(spared).at(-1), NO_ONE_DIED);
  const killed = table('horrorsPlus', { role: 'basilisk' });
  declare(killed);
  assert.match(
    view(killed, host, 1, NOW).controls.find(
      (c) => c.action === 'resolveDeath',
    )!.description,
    /They live: they are Evil\./,
  );
  settling(killed, { outcome: 'kill', override: true });
  assert.ok(!P(killed, 2).alive);
  assert.ok(!told(killed).includes(NO_ONE_DIED));
  for (const g of [spared, killed])
    for (let n = 1; n <= 8; n++)
      assert.doesNotMatch(
        JSON.stringify([seen(g, n).log, seen(g, n).messages]),
        /bribed|Evil|suggested/,
      );
});

void test('undo takes the declaration back, and it can be made once more', () => {
  const g = table('horrorsPlus', { role: 'basilisk' });
  declare(g);
  settle(g);
  assert.deepEqual(g.hms!.avenged, [P(g, 1).id]);
  act(g, 0, { action: 'undo' });
  act(g, 0, { action: 'undo' });
  assert.deepEqual(g.hms!.avenged ?? [], []);
  assert.deepEqual(g.hms!.deathQueue, []);
  assert.equal(declare(g), 'Declaration made.');
  settle(g);
  assert.deepEqual(g.hms!.avenged, [P(g, 1).id]);
});

void test('a Vengeful player who returns and dies again declares nothing more', () => {
  for (const script of ['horrorsPlus', 'holyMoonStars'] as const) {
    const g = table(script);
    declare(g);
    settle(g);
    Object.assign(P(g, 1), { alive: true, publicAlive: true });
    const before = g.messages.length;
    g.execution = '';
    act(g, 0, {
      action: 'overridePhase',
      phase: 'dayReview',
      reason: 'testing',
    });
    act(g, 0, { action: 'execute', target: P(g, 1).id, override: true });
    settle(g);
    assert.ok(!P(g, 1).alive);
    assert.ok(
      !g.messages.slice(before).some((m) => /Vengeful/.test(m.text)),
      'not asked again',
    );
    assert.ok(!seen(g, 1).controls.some((c) => c.action === 'hagDeclare'));
    assert.throws(() => declare(g, 3), /no declaration to make/);
  }
  // One who returns before declaring still owes the first one.
  const g = table('horrorsPlus');
  assert.ok(seen(g, 1).controls.some((c) => c.action === 'hagDeclare'));
  assert.equal(declare(g), 'Declaration made.');
});

void test('a Guardian who takes the target’s place dies, and the table hears only who', () => {
  const g = table('horrorsPlus', {}, (h) => {
    P(h, 6).used = P(h, 6).poisoned = false;
    P(h, 6).charge = P(h, 2).id;
  });
  declare(g);
  settle(g);
  assert.ok(P(g, 2).alive && !P(g, 6).alive);
  assert.ok(g.log.some((l) => l.public && l.text === 'P6 died.'));
  assert.ok(!told(g).includes(NO_ONE_DIED), 'somebody died');
  for (let n = 1; n <= 8; n++)
    assert.doesNotMatch(
      JSON.stringify([seen(g, n).log, seen(g, n).messages]),
      /Guardian|place/,
    );
  assert.doesNotMatch(JSON.stringify(recapOf(g, NOW).decisions), /Guardian/);
  assert.ok(
    recapOf(g, NOW).decisions.every((d) => d.text),
    'the recap has no empty line',
  );
});

void test('computer players read no more than the public line gives', () => {
  const g = table('horrorsPlus', { role: 'basilisk' });
  const open = () => view(g, { id: '', host: false }, 1, NOW);
  const record = newRecord(open());
  declare(g);
  readTable(record, open());
  const read = () =>
    record.declared.map((d) => [d.what, d.target, d.worked, d.day]);
  assert.deepEqual(read(), [['death', P(g, 2).id, null, 1]]);
  settle(g);
  readTable(record, open());
  assert.deepEqual(read(), [['death', P(g, 2).id, false, 1]]);
  // The same record as for a Good target who was saved.
  const saved = table('horrorsPlus');
  const other = newRecord(view(saved, { id: '', host: false }, 1, NOW));
  declare(saved);
  act(saved, 0, {
    action: 'resolveDeath',
    death: pendingDeath(saved)!.id,
    outcome: 'spare',
    override: true,
  });
  readTable(other, view(saved, { id: '', host: false }, 1, NOW));
  assert.deepEqual(
    other.declared.map((d) => [d.what, d.worked]),
    [['death', false]],
  );
  // A target who died.
  const dead = table('horrorsPlus');
  const third = newRecord(view(dead, { id: '', host: false }, 1, NOW));
  declare(dead);
  settle(dead);
  readTable(third, view(dead, { id: '', host: false }, 1, NOW));
  assert.deepEqual(
    third.declared.map((d) => [d.what, d.worked]),
    [['death', true]],
  );
  assert.equal(
    third.deaths.find((d) => d.seat === P(dead, 2).id)?.cause,
    'declaration',
  );
});

void test('a computer player joining a table with no line for an older declaration goes by who lives', () => {
  const g = table('horrorsPlus', { role: 'basilisk' });
  declare(g);
  // A saved table: the target lived and only the log said so.
  g.hms!.deathQueue = [];
  g.log.push({
    id: 'old',
    text: 'P2 survives P1’s Vengeful declaration.',
    at: NOW,
    public: true,
  });
  g.day = g.night = 2;
  const open = view(g, { id: '', host: false }, 1, NOW);
  const record = newRecord(open);
  record.declared.push({
    by: P(g, 1).id,
    what: 'death',
    target: P(g, 2).id,
    day: 1,
    worked: null,
  } as (typeof record.declared)[number]);
  readTable(record, open);
  assert.equal(record.declared.length, 1);
  assert.equal(record.declared[0].worked, false);
});
