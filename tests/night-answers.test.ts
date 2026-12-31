// What information roles are told, in both scripts: the truth when their
// ability works, and only what the Storyteller settled when it fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HMS_FIRST,
  HMS_OTHER,
  HOF_FIRST,
  HOF_OTHER,
  type CardPart,
  type Command,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { hms, hmsResolve } from '../lib/game/hms.ts';
import { view } from '../lib/game/view.ts';
import { commandPreview } from '../lib/game/view/command-preview.ts';
import {
  answerText,
  sameAnswer,
  suggestedAnswer,
  suggestedCount,
  visitPair,
} from '../lib/game/night-answers.ts';
import { night, truthFor } from './night-answer.ts';

const host = { id: 'host', host: true };
/** Every information task of both scripts, on each night it comes up. */
const INFORMATION: [RoleScript, string, number][] = [
  ...[
    'exorcist',
    'sheriff',
    'hoflibrarian',
    'teacher',
    'carpenter',
    'mayor',
    'detective',
    'judge',
    'apothecary',
  ].map((r): [RoleScript, string, number] => ['horrorsPlus', r, 1]),
  ...[
    'exorcist',
    'detective',
    'judge',
    'apothecary',
    'mortician',
    'watchman',
    'tracker',
  ].map((r): [RoleScript, string, number] => ['horrorsPlus', r, 2]),
  ...[
    'astrologist',
    'astronaut',
    'prophet',
    'guardianangel',
    'starcrossed',
    'asterism',
    'quasar',
    'comet',
    'wukong',
    'oracle',
    'halo',
    'insomniac',
  ].map((r): [RoleScript, string, number] => ['celestialsPlus', r, 1]),
  ...[
    'prophet',
    'quasar',
    'comet',
    'oracle',
    'halo',
    'astrologist',
    'starcrossed',
    'stargazer',
    'wukong',
    'insomniac',
  ].map((r): [RoleScript, string, number] => ['celestialsPlus', r, 2]),
];

/** The picks and answers of the page's form, with the players it asks for. */
function form(g: Game) {
  const control = view(g, host, 1, 1).controls.find(
    (c) => c.action === 'night',
  )!;
  const answer = view(g, host, 1, 1).nightConfirmation!.answer;
  const c: Command = { action: 'night' };
  for (const f of control.fields) {
    c[f.key] = f.value ?? '';
    if (
      /^target\d?$/.test(f.key) &&
      !f.value &&
      !answer?.fields.includes(f.key)
    )
      c[f.key] =
        f.options?.find(
          (o) =>
            o.value &&
            !o.disabled &&
            o.value !== g.players[0].id &&
            !Object.values(c).includes(o.value),
        )?.value ?? '';
  }
  delete c.override;
  if ('invoke' in c) c.invoke = 'yes';
  if ('question' in c)
    c.question = control.fields.find(
      (f) => f.key === 'question',
    )!.options![0].value;
  // The three roles a Prophet names: none of them is in play.
  for (const [i, r] of ['astronaut', 'gravedigger', 'priest'].entries())
    if (`g${i + 1}role` in c) c[`g${i + 1}role`] = r;
  return { c, answer, fields: control.fields };
}
const seatsOf = (g: Game, c: Command) =>
  ['target', 'target2']
    .map((k) => g.players.find((p) => p.id === c[k])?.seat)
    .filter((x) => x !== undefined);

/** What the task told seat 1, and nobody else. */
function told(g: Game) {
  assert.ok(
    g.messages.every((m) => m.to === g.players[0].id),
    'only the player who acts is told',
  );
  return g.messages.at(-1)?.text ?? '';
}
/** The card seat 1 was shown, and its layout: every part with its heading,
 * and the hints, without what the parts say. */
const cardOf = (g: Game) => g.messages.at(-1)!.card!;
function layout(g: Game) {
  const { title, parts, hints } = cardOf(g);
  const heading = (p: CardPart) => ('label' in p ? p.label : undefined);
  return { title, hints, parts: parts.map((p) => [p.kind, heading(p)]) };
}
/** The two games told seat 1 different things, or keep different results. */
function differ(a: Game, b: Game) {
  assert.notDeepEqual(
    [a.nightResults, told(a), a.hms!.comet],
    [b.nightResults, told(b), b.hms!.comet],
  );
  // The Comet's answer is for everyone at dawn; its player reads a promise.
  if (!a.hms!.comet) assert.notEqual(told(a), told(b));
}
const run = (g: Game, c: Command) => {
  const copy = structuredClone(g);
  execute(copy, host, c, 2);
  return copy;
};

/** Every pick of a `fields` answer filled in, as the Storyteller must. */
function pickAll(g: Game, c: Command) {
  const { answer, fields } = form(g);
  const out = { ...c };
  for (const key of answer!.fields)
    out[key] ||= fields
      .find((f) => f.key === key)!
      .options!.find(
        (o) => o.value && !answer!.fields.some((k) => out[k] === o.value),
      )!.value;
  return out;
}

void test('the list of information tasks is every one the scripts have', () => {
  const found = new Set<string>();
  for (const [script, order, n] of [
    ['horrorsPlus', HOF_FIRST, 1],
    ['horrorsPlus', HOF_OTHER, 2],
    ['celestialsPlus', HMS_FIRST, 1],
    ['celestialsPlus', HMS_OTHER, 2],
  ] as const)
    for (const role of order) {
      let g: Game;
      try {
        ({ g } = night(script, role, n));
      } catch {
        continue; // A step without a player, such as the introductions.
      }
      if (view(g, host, 1, 1).nightConfirmation?.answer)
        found.add(`${script} ${role} ${n}`);
    }
  assert.deepEqual(
    [...found].sort(),
    INFORMATION.map((x) => x.join(' ')).sort(),
  );
});

for (const [script, role, n] of INFORMATION) {
  const at = `${script} ${role}, night ${n}`;

  void test(`${at}: a working ability is told the truth`, () => {
    const { g } = night(script, role, n);
    const { c, answer } = form(g);
    assert.ok(answer);
    assert.equal(answer.fails, false);
    // An answer left empty means the truth, and so does the true answer in
    // so many words, so the page and the engine agree on it.
    if (answer.kind === 'fields') {
      const picked = role === 'asterism' ? trio(g, c) : c;
      assert.ok(answer.truth);
      assert.ok(told(run(g, picked)));
      assert.ok(!run(g, picked).nightResults![String(c.task)].untrue);
      return;
    }
    const truth = truthFor(answer, seatsOf(g, c), c);
    assert.ok(truth, 'the true answer is ready');
    const text = answerText(answer, truth);
    assert.ok(text);
    const silent = run(g, { ...c, info: '' });
    assert.equal(told(run(g, { ...c, info: text })), told(silent));
    assert.equal(silent.nightResults![String(c.task)].untrue, undefined);
    // Anything else differs, and needs the override.
    const other = suggestedAnswer(answer, truth);
    if (!other) return;
    const lie = answerText(answer, other);
    assert.throws(() => run(g, { ...c, info: lie }), /This differs/);
    const said = run(g, { ...c, info: lie, override: true });
    differ(said, silent);
    assert.equal(said.nightResults![String(c.task)].untrue, true);
  });

  for (const state of ['feared', 'drunk'] as const)
    void test(`${at}: a ${state} player is told only what the Storyteller settled`, () => {
      const { g, me } = night(script, role, n, state);
      const { c, answer } = form(g);
      assert.ok(answer);
      assert.equal(answer.fails, true);
      const refused = {
        message: `${me.name}’s ability fails tonight. Choose what to tell them.`,
      };
      if (answer.kind === 'fields') {
        // Nobody and no role is filled in, and the true answer is shown.
        for (const key of answer.fields) assert.equal(c[key], '');
        assert.ok(answer.truth);
        assert.throws(() => run(g, c));
        assert.throws(() => run(g, { ...c, override: true }));
        assert.ok(told(run(g, pickAll(g, c))));
        return;
      }
      const truth = truthFor(answer, seatsOf(g, c), c);
      assert.ok(truth, 'the true answer is shown');
      assert.throws(() => run(g, { ...c, info: '' }), refused);
      assert.throws(() => run(g, { ...c, info: ' ', override: true }), refused);
      // The truth may be sent.
      const honest = run(g, { ...c, info: answerText(answer, truth) });
      assert.ok(told(honest));
      assert.equal(honest.nightResults![String(c.task)].untrue, undefined);
      // A false answer is suggested for one of two and for a number, and
      // never for one that names a player, a role or a curse, nor for the
      // Oracle: the Storyteller picks theirs.
      const lie = suggestedAnswer(answer, truth);
      const count = suggestedCount(answer, truth);
      if (role === 'oracle') assert.equal(lie, null);
      else if (answer.kind === 'number') assert.ok(lie);
      else if (answer.kind === 'choice')
        assert.equal(!!lie, answer.options.length === 2);
      else assert.equal(lie, null);
      assert.equal(count !== undefined, answer.kind === 'report');
      if (lie) {
        assert.ok(!sameAnswer(lie, truth));
        const said = run(g, { ...c, info: answerText(answer, lie) });
        differ(said, honest);
        assert.equal(said.nightResults![String(c.task)].untrue, true);
      }
      if (answer.kind === 'names' || answer.kind === 'report') {
        const nobody = { values: [], count: truth.count };
        assert.ok(told(run(g, { ...c, info: answerText(answer, nobody) })));
        const someone = {
          values: [
            answer.options.find((o) => !truth.values.includes(o.value))!.value,
          ],
          count,
        };
        assert.ok(
          told(run(g, { ...c, info: answerText(answer, someone) })).includes(
            answer.options.find((o) => o.value === someone.values[0])!.label,
          ),
        );
      }
    });

  void test(`${at}: a card never shows whether the ability works`, () => {
    const works = night(script, role, n).g;
    const picks = role === 'asterism' ? trio(works, form(works).c) : null;
    const { c, answer } = form(works);
    const truthful = run(works, { ...c, ...picks });
    assert.ok(layout(truthful).hints?.length, 'the ability has a hint');
    for (const state of ['feared', 'poisoned', 'drunk'] as const) {
      // The same table, so the same players are visited.
      const g = structuredClone(works);
      if (state === 'drunk') g.players[0].curse = 'drunk';
      else g.players[0][state] = true;
      if (answer!.kind === 'fields') {
        // A visit that failed reads as one that gave the same ability.
        const seen = g.players.find((p) => p.id === c.target)?.role;
        const gain = role === 'wukong' ? { gain: seen } : {};
        const said = run(g, { ...pickAll(g, form(g).c), ...picks, ...gain });
        assert.deepEqual(layout(said), layout(truthful));
        continue;
      }
      const truth = truthFor(answer!, seatsOf(g, c), c);
      const honest = run(g, { ...c, info: answerText(answer!, truth) });
      assert.deepEqual(cardOf(honest), cardOf(truthful));
      const { options } = answer!;
      const lies = [
        suggestedAnswer(answer!, truth),
        { values: [], count: truth.count },
        ...options.map((o) => ({
          // A visit names two players.
          values: [
            answer!.kind === 'visits'
              ? visitPair(g.players[7].id, options[0].value)
              : o.value,
          ],
          count: truth.count,
        })),
      ].filter((lie) => lie && answerText(answer!, lie));
      assert.ok(lies.length);
      for (const lie of lies)
        assert.deepEqual(
          layout(run(g, { ...c, info: answerText(answer!, lie!) })),
          layout(truthful),
        );
    }
  });

  void test(`${at}: the server’s own Storyteller may leave the truth unsaid`, () => {
    const { g, me } = night(script, role, n, 'feared');
    const { c, answer } = form(g);
    if (
      answer!.kind === 'fields' &&
      !['guardianangel', 'starcrossed'].includes(role)
    )
      return;
    g.director = {} as Game['director'];
    const by = structuredClone(g);
    hmsResolve(
      by,
      tasks(by).find((t) => !t.done)!,
      { ...c, info: '' },
      2,
    );
    const truth = truthFor(answer!, seatsOf(g, c), c);
    const same = structuredClone(g);
    hmsResolve(
      same,
      tasks(same).find((t) => !t.done)!,
      { ...c, info: truth ? answerText(answer!, truth) : '' },
      2,
    );
    assert.equal(told(by), told(same));
    assert.equal(by.messages.at(-1)!.to, me.id);
  });
}

// Exactly one of the three registers as Evil.
function trio(g: Game, c: Command): Command {
  const evil = g.players.find((p) => p.role === 'blackhole')!;
  const good = g.players.filter((p) =>
    ['halo', 'insomniac', 'comet'].includes(p.role),
  );
  return { ...c, star1: evil.id, star2: good[0].id, star3: good[1].id };
}

void test('a feared Lamplighter is suggested the opposite answer, and hears the one that was settled', () => {
  const { g } = night('horrorsPlus', 'apothecary', 2, 'feared');
  const { c, answer } = form(g);
  const truth = truthFor(answer!, seatsOf(g, c), c);
  assert.deepEqual(truth, { values: ['No'] });
  assert.deepEqual(suggestedAnswer(answer!, truth), { values: ['Yes'] });
  const g2 = run(g, { ...c, info: 'Yes' });
  assert.equal(told(g2), 'Is P2 feared tonight? Yes.');
});

void test('a feared Tracker’s true visits are shown and no name is suggested', () => {
  const { g } = night('horrorsPlus', 'tracker', 2, 'feared');
  const { c, answer } = form(g);
  const truth = truthFor(answer!, seatsOf(g, c), c);
  assert.deepEqual(truth.values, [g.players[2].id, g.players[0].id]);
  assert.equal(suggestedAnswer(answer!, truth), null);
  assert.equal(answerText(answer!, null), '');
  assert.equal(
    told(run(g, { ...c, info: answerText(answer!, { values: [] }) })),
    'P2 visited nobody tonight.',
  );
});

void test('a player who visits the one Phobos sits on must have their answer settled', () => {
  const { g } = night('celestialsPlus', 'halo', 2);
  hms(g).phobos = [
    { player: g.players[7].id, target: g.players[2].id, night: 2 },
  ];
  const { c, answer } = form(g);
  assert.equal(answer!.fails, false);
  assert.deepEqual(answer!.fearedAt, [3]);
  assert.throws(
    () => run(g, { ...c, target: g.players[2].id, info: '' }),
    /ability fails tonight/,
  );
  assert.ok(told(run(g, { ...c, target: g.players[2].id, info: '2' })));
  assert.ok(told(run(g, { ...c, target: g.players[3].id, info: '' })));
});

void test('an Evil visit to the Body Double’s player shows the answer for the Body Double', () => {
  const { g, me, task } = night('horrorsPlus', 'apothecary', 2);
  me.curse = 'sinful';
  const [, target, , , , , double] = g.players;
  double.role = double.shown = 'bodydouble';
  hms(g).bodyDouble = { player: double.id, target: target.id };
  target.feared = true;
  g.done = tasks(g)
    .filter((t) => t.key !== task.key)
    .map((t) => t.key);
  const { answer } = form(g);
  // The Body Double, who the visit reaches, is not feared.
  assert.deepEqual(answer!.truths['2'], { values: ['No'] });
});

void test('a preview says word for word what the player would read, and changes nothing', () => {
  const { g, me, task } = night('horrorsPlus', 'apothecary', 2, 'feared');
  const { c } = form(g);
  const after = run(g, { ...c, info: 'Yes' });
  const command = { ...c, info: 'Yes', task: task.key };
  assert.deepEqual(commandPreview(g, after, host, command, 2), {
    messages: [
      {
        to: me.id,
        name: 'P1',
        text: 'Is P2 feared tonight? Yes.',
      },
    ],
    untrue: true,
  });
  assert.equal(g.messages.length, 0);
  // Nobody but the Storyteller gets one.
  assert.deepEqual(
    commandPreview(g, after, { id: me.id, host: false }, command, 2),
    {},
  );
});

void test('no player is sent the true answer, or that their ability fails', () => {
  const { g } = night('horrorsPlus', 'tracker', 2, 'feared');
  for (const p of g.players) {
    const seen = view(g, { id: p.id, host: false }, 1, 1);
    assert.equal(seen.nightConfirmation, null);
    assert.ok(!JSON.stringify(seen).includes('truths'));
  }
});
