import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HMS_LEFT_ROLES,
  newGame,
  newPlayer,
  scriptRoles,
  type RoleScript,
} from '../lib/game/types.ts';
import { hms } from '../lib/game/rules/shared.ts';
import { beginNight, execute, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
const host = { id: 'host', host: true };
function setup() {
  const g = newGame('CHOICE', 'Host');
  g.players = ['basilisk', 'detective', 'doctor', 'watchman', 'monster'].map(
    (r, i) => ({ ...newPlayer('Player ' + (i + 1), i + 1), role: r, shown: r }),
  );
  beginNight(g, 1);
  return g;
}
function command(g: ReturnType<typeof setup>, index = 0) {
  const task = nightChoiceTask(g, g.players[index].id)!;
  return {
    action: 'nightChoice',
    task: task.key,
    round: task.round,
    target: g.players[3].id,
  };
}
void test('private choices prefill the host and apply only after current-choice confirmation', () => {
  const g = setup(),
    actor = { id: g.players[0].id, host: false };
  const c = command(g);
  execute(g, actor, c, 2);
  const old = g.nightChoices![c.task];
  assert.equal(!!g.players[3].feared, false);
  assert.equal(view(g, host, 1, 2).nightConfirmation?.choice?.id, old.id);
  assert.equal(
    view(g, { id: g.players[1].id, host: false }, 1, 2).nightChoice?.choice,
    null,
  );
  execute(g, actor, { ...c, target: g.players[2].id }, 3);
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'night', task: c.task, choiceId: old.id, target: old.target },
        60002,
      ),
    /changed their choice/,
  );
  const current = g.nightChoices![c.task];
  execute(
    g,
    host,
    {
      action: 'night',
      task: c.task,
      choiceId: current.id,
      target: current.target,
    },
    60003,
  );
  assert.equal(g.players[2].feared, true);
});
void test('choice authorization, stale rounds, duplicate pairs and deadlines are server checked', () => {
  const g = setup(),
    p = g.players[0],
    c = command(g);
  assert.throws(
    () => execute(g, { id: g.players[1].id, host: false }, c, 2),
    /no longer available/,
  );
  assert.throws(
    () => execute(g, { id: p.id, host: false }, { ...c, round: 'old' }, 2),
    /no longer available/,
  );
  const pair = command(g, 1);
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[1].id, host: false },
        { ...pair, target2: pair.target },
        2,
      ),
    /different/,
  );
  assert.throws(
    () => execute(g, { id: p.id, host: false }, c, 60001),
    /timer has ended/,
  );
  assert.throws(
    () => execute(g, host, { action: 'nightSkip' }, 2),
    /timer to finish/,
  );
});
void test('new nights clear choices and the Drunk follows its shown ability', () => {
  const g = setup();
  execute(g, { id: g.players[0].id, host: false }, command(g), 2);
  g.players[3].role = 'drunk';
  g.players[3].shown = 'detective';
  beginNight(g, 100);
  assert.deepEqual(g.nightChoices, {});
  assert.equal(nightChoiceTask(g, g.players[3].id)?.count, 2);
});
void test('only the Horror learns Haunt roles; choice lists reject departed seats', () => {
  const g = setup();
  beginNight(g, 100);
  const horror = view(
    g,
    { id: g.players[4].id, host: false },
    1,
    101,
  ).nightChoice!;
  assert.equal(
    horror.options.find((p) => p.id === g.players[0].id)?.knownRole,
    'Basilisk',
  );
  assert.ok(
    view(
      g,
      { id: g.players[1].id, host: false },
      1,
      101,
    ).nightChoice!.options.every((p) => !p.knownRole),
  );
  g.players[3].departed = true;
  const c = command(g);
  assert.ok(
    !nightChoiceTask(g, g.players[0].id)!.options.some(
      (p) => p.id === c.target,
    ),
  );
  assert.throws(
    () => execute(g, { id: g.players[0].id, host: false }, c, 101),
    /eligible/,
  );
});

void test('the Storyteller’s answer names the card it answers, masked for an Amnesiac, and reaches only its player', () => {
  for (const amnesiac of [false, true]) {
    const g = setup();
    if (amnesiac) g.players[1].curse = 'amnesiac';
    const [basilisk, detective] = g.players;
    const sent = [
      [basilisk, [g.players[3].id]],
      [detective, [g.players[3].id, g.players[4].id]],
    ] as const;
    const keys = sent.map(([p, targets]) => {
      const t = nightChoiceTask(g, p.id)!;
      const me = { id: p.id, host: false };
      execute(
        g,
        me,
        {
          action: 'nightChoice',
          task: view(g, me, 1, 2).nightChoice!.task,
          round: t.round,
          target: targets[0],
          target2: targets[1],
        },
        2,
      );
      return t.key;
    });
    for (const key of keys) {
      const choice = g.nightChoices![key];
      execute(
        g,
        host,
        {
          action: 'night',
          task: key,
          choiceId: choice.id,
          target: choice.target,
          target2: choice.target2,
        },
        60_000,
      );
    }
    // Each acting player gets their own answer, tagged with their card.
    const answers = g.messages.filter((m) => m.answers);
    assert.deepEqual(
      answers.map((m) => m.to),
      [basilisk.id, detective.id],
    );
    const task = amnesiac ? 'choice' : `detective:${detective.id}`;
    assert.equal(answers[1].answers, `${g.gameStartedAt ?? 0}:1:${task}`);
    assert.equal(
      answers[0].answers,
      `${g.gameStartedAt ?? 0}:1:basilisk:${basilisk.id}`,
    );
    for (const p of g.players) {
      const seen = view(g, { id: p.id, host: false }, 1, 60_001).messages;
      assert.deepEqual(
        seen.filter((m) => m.answers).map((m) => m.to),
        answers.filter((m) => m.to === p.id).map((m) => m.to),
        p.name,
      );
    }
  }
});

/** A role's choice on night 2, with a dead player and somebody haunted. */
function secondNight(script: RoleScript, id: string, amnesiac = false) {
  const g = newGame('ONCE', 'Host');
  g.script = script;
  g.players = Array.from({ length: 8 }, (_, i) =>
    newPlayer('Player ' + (i + 1), i + 1),
  );
  for (const p of g.players) p.role = p.shown = 'doctor';
  const [me, , , dead, other] = g.players;
  me.role = me.shown = id;
  if (amnesiac) me.curse = 'amnesiac';
  dead.alive = dead.publicAlive = false;
  g.night = g.day = 1;
  if (id === 'nightmare')
    hms(g).nightmare = { player: me.id, bound: other.id, used: false };
  beginNight(g, 1);
  return { g, me, seen: view(g, { id: me.id, host: false }, 1, 2) };
}
void test('every once-per-game night choice carries the question asked before it, and no other does', () => {
  const asks = new Map<string, string>();
  for (const script of ['horrorsPlus', 'celestialsPlus'] as RoleScript[])
    for (const r of [
      ...scriptRoles(script),
      // A table dealt before they left still plays them.
      ...(script === 'celestialsPlus' ? HMS_LEFT_ROLES : []),
    ]) {
      const choice = secondNight(script, r.id).seen.nightChoice;
      if (!choice) continue;
      assert.equal(!!choice.once, /once per game/i.test(choice.label), r.id);
      if (choice.once) asks.set(r.id, choice.once.ask);
    }
  assert.deepEqual(Object.fromEntries(asks), {
    exorcist: 'Visit {who}?',
    hexer: 'Visit {who} with the curse {pick}?',
    comet: 'Visit {who}?',
    gravedigger: 'Visit {who}?',
    illomen: 'Visit {who} with the curse {pick}?',
    medium: 'Visit {who}?',
    necromancer: 'Visit {who}?',
    nightmare: 'Send Player 5’s visit to {who}?',
    nova: 'Save both of your living neighbors tonight?',
    priest: 'Visit {who}?',
    prophet: 'Name {pick}?',
    quasar: 'Learn who every player visited tonight?',
    // Only with a second player.
    supernova: 'Visit {who}?',
  });
});
void test('an Amnesiac’s view never says that their ability is once per game', () => {
  const exorcist = secondNight('horrorsPlus', 'exorcist');
  assert.ok(exorcist.seen.nightChoice!.once);
  for (const [script, id] of [
    ['horrorsPlus', 'exorcist'],
    ['horrorsPlus', 'doctor'],
    ['celestialsPlus', 'comet'],
  ] as [RoleScript, string][]) {
    const { seen } = secondNight(script, id, true);
    assert.ok(seen.nightChoice, id);
    assert.ok(!('once' in seen.nightChoice), id);
    assert.doesNotMatch(JSON.stringify(seen), /once per game/i, id);
  }
});
void test('only the player whose choice it is sees the question', () => {
  const { g, me } = secondNight('horrorsPlus', 'exorcist');
  for (const p of g.players)
    if (p !== me)
      assert.ok(!view(g, { id: p.id, host: false }, 1, 2).nightChoice?.once);
});
