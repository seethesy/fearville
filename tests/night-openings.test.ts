// Every night choice opens as soon as it can be made: a Fractured player's at
// nightfall, a player woken by the Medium's as soon as the Medium confirms.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import {
  execute,
  nextDeadline,
  nightChoiceTask,
  tasks,
  tick,
} from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { startFormer } from './former-roster.ts';
import { fillRequiredPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };
const START = 1_000_000;
const ROSTERS: Record<string, string[]> = {
  horrorsPlus: [
    'hofmedium',
    'doctor',
    'judge',
    'basilisk',
    'monster',
    'watchman',
    'detective',
    'teacher',
  ],
  // Dealt while the script still had a Medium.
  holyMoonStars: [
    'medium',
    'halo',
    'eclipse',
    'quasar',
    'grimreaper',
    'insomniac',
    'stargazer',
  ],
};
const SCRIPTS = Object.keys(ROSTERS) as RoleScript[];

/** A started game: seats 2 and 4 are dead, and the second night has begun. */
function night2(
  script: RoleScript,
  prepare: (g: Game) => void = () => {},
  picks: Record<string, unknown> = {},
) {
  const g = newGame('NIT', 'Host');
  g.script = script;
  g.players = ROSTERS[script].map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: 's' + (i + 1),
    role: r,
    shown: r,
  }));
  startFormer(g, () => {
    fillRequiredPicks(g);
    execute(g, host, { action: 'start', override: true }, 1);
  });
  g.phase = 'dayReview';
  for (const seat of [2, 4]) {
    g.players[seat - 1].alive = false;
    g.players[seat - 1].publicAlive = false;
  }
  prepare(g);
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'test', ...picks },
    START,
  );
  assert.equal(g.phase, 'night');
  return g;
}
const as = (seat: number) => ({ id: 's' + seat, host: false });
function choose(g: Game, seat: number, c: object, now: number) {
  const t = nightChoiceTask(g, 's' + seat);
  assert.ok(t, `seat ${seat} has a choice`);
  return execute(
    g,
    as(seat),
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    now,
  );
}
const end = START + 60_000;

for (const script of SCRIPTS) {
  void test(`${script}: a woken player has the shared timer, and never less than 30 seconds`, () => {
    for (const [left, has] of [
      [40, 40],
      [10, 30],
    ]) {
      const g = night2(script);
      const now = end - left * 1000;
      assert.equal(nightChoiceTask(g, 's2'), null);
      choose(g, 1, { target: 's2' }, now);
      const mine = view(g, as(2), 1, now);
      assert.ok(mine.nightChoice, 'open at once');
      assert.equal(mine.nightChoiceDeadline, now + has * 1000);
      // Nobody else's clock moves, so it tells no other player of a waking.
      for (const seat of [1, 3, 5])
        assert.equal(view(g, as(seat), 1, now).nightChoiceDeadline, end);
      // The night waits for the woken player and then for nobody.
      assert.ok(tasks(g).length);
      assert.throws(
        () =>
          execute(
            g,
            host,
            { action: 'nightSkip', task: tasks(g)[0].key },
            now + has * 1000 - 1,
          ),
        /Wait for the night choice timer/,
      );
      execute(
        g,
        host,
        { action: 'nightSkip', task: tasks(g)[0].key },
        now + has * 1000,
      );
    }
  });

  void test(`${script}: only the Medium’s choice is final, and it says so before it is sent`, () => {
    const g = night2(script);
    const prompt = view(g, as(1), 1, START).nightChoice!;
    assert.equal(prompt.final, true);
    choose(g, 1, { target: 's2' }, START + 1);
    assert.throws(
      () => choose(g, 1, { target: 's4' }, START + 2),
      /You can’t change it/,
    );
    const p = view(g, as(5), 1, START + 2).nightChoice!;
    assert.ok(!p.final);
    choose(g, 5, { target: 's3', target2: 's6' }, START + 3);
    choose(g, 5, { target: 's6', target2: 's3' }, START + 4);
  });

  void test(`${script}: a Medium who fails wakes nobody and sees what one who doesn’t sees`, () => {
    const seen = (tonight: (g: Game) => void) => {
      const g = night2(script);
      tonight(g);
      const reply = choose(g, 1, { target: 's2' }, START + 1000);
      return { g, reply, view: view(g, as(1), 1, START + 1000) };
    };
    assert.ok(nightChoiceTask(seen(() => {}).g, 's2'));
    // In Divine Celestials a waking opens a private channel, and a visit to a
    // dead player who is no Villager opens none either: that is what a Medium
    // who fails sees.
    const works = seen((g) => {
      if (script === 'holyMoonStars') g.players[1].role = 'sunspot';
    });
    for (const failing of ['feared', 'drunk'] as const) {
      const fails = seen((g) => (g.players[0][failing] = true));
      assert.equal(nightChoiceTask(fails.g, 's2'), null);
      assert.equal(fails.reply, works.reply);
      const strip = (v: object) =>
        JSON.parse(
          JSON.stringify(v).replace(
            /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,
            '',
          ),
        );
      assert.deepEqual(strip(fails.view), strip(works.view));
      // The dead player is told nothing at all.
      const dead = view(fails.g, as(2), 1, START + 1000);
      assert.equal(dead.nightChoice, null);
      assert.ok(dead.messages.every((m) => !/woken|Medium/.test(m.text)));
    }
  });

  void test(`${script}: once every choice is in, no step of the night asks another player`, () => {
    const g = night2(script);
    for (let i = 0; i < 20; i++) {
      const open = g.players.find((p) => {
        const t = nightChoiceTask(g, p.id);
        return t && !g.nightChoices?.[t.key];
      });
      if (!open) break;
      const v = view(g, { id: open.id, host: false }, 1, START + 1);
      const who = v
        .nightChoice!.options.filter((o) => o.eligible)
        .map((o) => o.id);
      choose(
        g,
        open.seat,
        script === 'holyMoonStars' && !who.length
          ? { pass: true }
          : { target: who[0], target2: who[1] },
        START + 1,
      );
    }
    const asked = (g.nightChoiceTasks ?? []).map((t) => t.key);
    assert.ok(
      asked.includes(script === 'horrorsPlus' ? 'doctor:s2' : 'halo:s2'),
    );
    // Whatever the Storyteller does with the steps, no window opens again.
    for (let i = 0; i < 20; i++) {
      const t = tasks(g).find((x) => !x.done);
      if (!t || t.key === 'deaths') break;
      execute(g, host, { action: 'nightSkip', task: t.key }, START + 2);
      assert.deepEqual(
        (g.nightChoiceTasks ?? []).map((x) => x.key),
        asked,
      );
    }
    tick(g, START + 3);
    assert.equal(nextDeadline(g, START + 3), null);
  });
}

void test('with two living Mediums one player wakes at once, and only one time', () => {
  const g = night2('horrorsPlus', (x) => {
    Object.assign(x.players[2], { role: 'hofmedium', shown: 'hofmedium' });
  });
  choose(g, 1, { target: 's2' }, START + 1000);
  choose(g, 3, { target: 's4' }, START + 2000);
  choose(g, 5, { target: 's1' }, START + 3000);
  const calls = (seat: number) =>
    g.messages.filter(
      (m) => m.to === 's' + seat && /Medium has woken you/.test(m.text),
    ).length;
  assert.deepEqual([calls(2), calls(4)], [1, 0]);
});

void test('a Fractured player with tonight’s role Judge compares two players from the first second', () => {
  const fractured = (g: Game) => {
    g.players[1].alive = true;
    g.players[1].publicAlive = true;
    g.players[1].curse = 'fractured';
    g.players[1].fractured = 'hunter';
    g.players[1].fracturedTonight = 'doctor';
  };
  // The control names whose pick is missing, and the night does not begin.
  assert.throws(() => night2('horrorsPlus', fractured), /P2/);
  const g = night2('horrorsPlus', fractured, { fractured_s2: 'hunter' });
  assert.equal(nightChoiceTask(g, 's2'), null, 'the Hunter has no choice');
  const h = night2(
    'horrorsPlus',
    (x) => {
      fractured(x);
      x.players[1].fractured = 'judge';
      x.players[2].role = 'hunter';
      x.players[2].shown = 'hunter';
    },
    { fractured_s2: 'judge' },
  );
  const mine = view(h, as(2), 1, START);
  assert.match(mine.messages.at(-1)!.text, /Judge/);
  choose(h, 2, { target: 's3', target2: 's5' }, START);
  assert.equal(mine.nightChoiceDeadline, end);
});
