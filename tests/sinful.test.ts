// The Sinful curse in front of an ability that asks for a Horror: the
// Storyteller decides, each time. The Villager marked for the Detective at
// setup is another pick and always counts as a Horror.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { curseDef, type Command, type Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { scriptSections } from '../lib/game/rules-reference.ts';
import {
  NO_DRAFT,
  nightForm,
  withPicks,
} from '../app/table/page/night-form.ts';
import { night } from './night-answer.ts';

const host = { id: 'host', host: true };
const DESCRIPTION =
  'Abilities that check you see a Haunt or a Horror. The Storyteller decides which. Your team and win condition do not change.';

// Seats: 1 the Detective, 2 the Doctor, 3 the Judge, 4 the Watchman, 6 the
// Monster (the Horror).
function asking(
  prepare: (g: Game) => void = () => {},
  state: 'healthy' | 'feared' = 'healthy',
) {
  const { g, task } = night('horrorsPlus', 'detective', 1, state);
  prepare(g);
  const id = (seat: number) => g.players[seat - 1].id;
  const send = (a: number, b: number, c: object = {}) => {
    const x = structuredClone(g);
    const command: Command = {
      action: 'night',
      task: task.key,
      night: 1,
      target: id(a),
      target2: id(b),
      ...c,
    };
    execute(x, host, command, 5);
    const told = x.messages.filter((m) => m.to === id(1)).at(-1)!.text;
    return {
      told: told.replace(/^.*: (Yes|No)\.$/, '$1'),
      result: x.nightResults![task.key],
    };
  };
  const page = (a: number, b: number, c: object = {}, override = false) => {
    const state = view(g, host, 1, 5);
    return nightForm(
      state,
      state.controls.find((x) => x.action === 'night')!,
      state.nightConfirmation!,
      {
        ...withPicks({ ...NO_DRAFT, values: { override } }, [id(a), id(b)]),
        ...c,
      },
    );
  };
  return { g, id, send, page };
}
const curse = (seat: number) => (g: Game) => {
  g.players[seat - 1].curse = 'sinful';
};
const mark = (seat: number) => (g: Game) => {
  g.redHerring = g.players[seat - 1].id;
};

void test('the Sinful curse is told in the same words in both scripts, without naming a role', () => {
  assert.equal(curseDef('sinful')!.description, DESCRIPTION);
  for (const script of ['horrors', 'holyMoonStars'] as const)
    assert.ok(
      scriptSections(script)
        .flatMap((s) => s.items)
        .some((item) => item.text === `Sinful ${DESCRIPTION}`),
      script,
    );
  assert.doesNotMatch(DESCRIPTION, /Detective/);
});

void test('a Sinful player and no Horror: the Storyteller sends Yes or No without an override, and Yes is suggested', () => {
  const t = asking(curse(2));
  assert.equal(t.send(2, 3).told, 'Yes', 'left to the app');
  for (const info of ['Yes', 'No']) {
    const { told, result } = t.send(3, 2, { info });
    assert.equal(told, info);
    assert.equal(result.untrue, undefined, 'neither answer is a false one');
  }
  const form = t.page(2, 3);
  assert.deepEqual(form.answer!.told, { values: ['Yes'] });
  assert.equal(form.answer!.open, 'Yes');
  assert.equal(form.missing, null);
  const no = t.page(2, 3, {
    answer: { values: ['No'], for: form.answer!.for },
  });
  assert.equal(no.answer!.differs, false);
  assert.equal(no.missing, null);
  assert.equal(no.payload.info, 'No');
  assert.match(
    view(t.g, host, 1, 5)
      .controls.find((c) => c.action === 'night')!
      .notes!.join('\n'),
    /P2 has the Sinful curse\. In a pair with no Horror, you decide: Yes or No\./,
  );
});

void test('a real Horror in the pair makes it Yes, beside a Sinful player too', () => {
  const t = asking(curse(2));
  for (const [a, b] of [
    [2, 6],
    [6, 3],
  ]) {
    assert.equal(t.send(a, b).told, 'Yes');
    assert.throws(() => t.send(a, b, { info: 'No' }), /override/);
    assert.equal(t.send(a, b, { info: 'No', override: true }).told, 'No');
    assert.equal(t.page(a, b).answer!.open, '');
  }
});

void test('with neither a Horror nor a Sinful player, Yes needs an override', () => {
  const t = asking(curse(2));
  assert.equal(t.send(3, 4).told, 'No');
  assert.throws(() => t.send(3, 4, { info: 'Yes' }), /override/);
  assert.equal(t.send(3, 4, { info: 'Yes', override: true }).told, 'Yes');
  // A Haunt is not a Horror.
  assert.equal(t.send(3, 5).told, 'No');
});

void test('the marked Villager always counts as a Horror, beside a Sinful player too', () => {
  const t = asking((g) => {
    curse(2)(g);
    mark(3)(g);
  });
  for (const [a, b] of [
    [3, 4],
    [2, 3],
  ]) {
    assert.equal(t.send(a, b).told, 'Yes');
    assert.throws(() => t.send(a, b, { info: 'No' }), /override/);
    assert.equal(t.page(a, b).answer!.open, '');
  }
  assert.match(
    view(t.g, host, 1, 5)
      .controls.find((c) => c.action === 'night')!
      .notes!.join('\n'),
    /P3 is the Detective’s Sinful Villager and always counts as a Horror\./,
  );
});

void test('an Evil visit the Body Double takes asks about the Body Double', () => {
  // The Detective is Sinful too, so their visit to seat 2 goes to seat 3.
  const t = asking((g) => {
    curse(1)(g);
    curse(2)(g);
    g.players[2].role = g.players[2].shown = 'bodydouble';
    g.hms!.bodyDouble = { player: g.players[2].id, target: g.players[1].id };
  });
  assert.equal(t.send(2, 4).told, 'No');
  assert.throws(() => t.send(2, 4, { info: 'Yes' }), /override/);
  assert.equal(t.page(2, 4).answer!.open, '');
});

void test('a Detective whose ability fails may be told either, and neither is called false', () => {
  const t = asking(curse(2), 'feared');
  assert.throws(() => t.send(2, 3), /Choose what to tell them/);
  for (const info of ['Yes', 'No'])
    assert.equal(t.send(2, 3, { info }).result.untrue, undefined);
  const { answer } = t.page(2, 3);
  assert.equal(answer!.suggested, false);
  assert.equal(answer!.honest, false);
});

void test('a Sinful player is never told, whatever the Detective hears', () => {
  const t = asking(curse(2));
  const seen = JSON.stringify(view(t.g, { id: t.id(2), host: false }, 1, 5));
  assert.doesNotMatch(seen, /sinful/i);
  // How open the answer is stays the Storyteller's.
  const detective = view(t.g, { id: t.id(1), host: false }, 1, 5);
  assert.equal(detective.nightConfirmation, null);
  assert.doesNotMatch(JSON.stringify(detective), /truths|sinful curse/i);
});
