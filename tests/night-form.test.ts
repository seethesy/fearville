// The open night task on the Storyteller's page: what stands in its fields,
// what has to be settled first, and that one press does what the same
// command always did, for every night task of both scripts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HMS_FIRST,
  HMS_OTHER,
  HOF_FIRST,
  HOF_OTHER,
  type Command,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { choosable } from '../lib/game/eligibility.ts';
import { view } from '../lib/game/view.ts';
import {
  NO_DRAFT,
  nightForm,
  playerOptions,
  withPicks,
  withTheirs,
  type NightDraft,
  type NightForm,
} from '../app/table/page/night-form.ts';
import { controlValues } from '../app/table/page/pending.ts';
import { night } from './night-answer.ts';

const host = { id: 'host', host: true };
type Seat1 = ReturnType<typeof night>;

/** The page's form for the open task, with these changes made to it. */
function formOf(g: Game, draft: NightDraft = NO_DRAFT) {
  const state = view(g, host, 1, 1);
  const control = state.controls.find((c) => c.action === 'night')!;
  return {
    form: nightForm(state, control, state.nightConfirmation!, draft),
    control,
  };
}
const run = (g: Game, c: Command) => {
  const copy = structuredClone(g);
  execute(copy, host, { ...c, action: 'night' }, 2);
  return copy;
};
/** The player sends this choice from their phone. */
function send({ g, task }: Seat1, c: object) {
  g.nightChoices = {
    [task.key]: { id: 'sent', target: '', target2: '', ...c },
  };
}
const id = (g: Game, seat: number) => g.players[seat - 1].id;

/** Presses what a Storyteller would, until nothing is missing. */
function finish(g: Game) {
  let draft = NO_DRAFT;
  for (let i = 0; i < 12; i++) {
    const { form } = formOf(g, draft);
    if (!form.missing) return form;
    draft = settle(g, form, draft);
  }
  throw new Error(`Never settled: ${formOf(g, draft).form.missing?.text}`);
}
function settle(g: Game, form: NightForm, draft: NightDraft): NightDraft {
  if (form.missing!.at === 'picks') {
    const free = form.picks!.options.filter((o) => choosable(o, false));
    return withPicks(
      draft,
      free.slice(0, form.picks!.most).map((o) => o.value),
    );
  }
  const empty = [...form.fields, ...form.told].find(
    (f) => !form.values[f.key] && f.options?.some((o) => o.value),
  );
  if (form.missing!.at === 'fields' || form.answer?.spec.kind === 'fields') {
    const taken = form.told.map((f) => form.values[f.key]);
    const value = empty!.options!.find(
      (o) => o.value && choosable(o, false) && !taken.includes(o.value),
    )!.value;
    return { ...draft, values: { ...draft.values, [empty!.key]: value } };
  }
  // Names of players and roles are the Storyteller's to pick.
  const { spec, told, for: key } = form.answer!;
  return {
    ...draft,
    answer: { ...told, values: [spec.options[0].value], for: key },
  };
}

/** What a command leaves behind, without ids that differ on every run. */
const outcome = (g: Game) => ({
  results: g.nightResults,
  told: g.messages.map((m) => [m.to, m.text]),
  done: g.done,
  players: g.players,
  state: JSON.parse(
    JSON.stringify(g.hms, (key: string, value: unknown) =>
      key === 'id' ? undefined : value,
    ),
  ) as unknown,
});

const NIGHTS: [RoleScript, readonly string[], number][] = [
  ['horrorsPlus', HOF_FIRST, 1],
  ['horrorsPlus', HOF_OTHER, 2],
  ['celestialsPlus', HMS_FIRST, 1],
  ['celestialsPlus', HMS_OTHER, 2],
  // Full moon.
  ['celestialsPlus', ['werewolf'], 3],
];
for (const [script, order, n] of NIGHTS)
  for (const role of order)
    for (const state of ['healthy', 'feared'] as const) {
      let seat1: Seat1;
      try {
        seat1 = night(script, role, n, state);
      } catch {
        continue; // Not a player's task, or one that does not come up.
      }
      void test(`${role} (${script}, night ${n}, ${state}) is resolved from its form as its command always was`, () => {
        const { g } = seat1;
        const form = finish(g);
        if (role === 'asterism') oneEvil(g, form.payload);
        const { control } = formOf(g);
        // The same choices sent field by field, with the answer left to the
        // calculation where the ability works.
        const plain: Record<string, unknown> = { ...controlValues(control) };
        for (const [key, value] of Object.entries(form.payload))
          if (key !== 'info' || form.answer?.unwell) plain[key] = value;
        const done = run(g, form.payload as Command);
        assert.deepEqual(outcome(done), outcome(run(g, plain as Command)));
        assert.equal(
          tasks(done).find((t) => t.key === seat1.task.key)?.done ??
            done.done.includes(seat1.task.key),
          true,
        );
      });
    }

/** A Constellation's three players: exactly one registers as Evil. */
function oneEvil(g: Game, payload: Record<string, unknown>) {
  const [, insomniac, comet] = g.players;
  const evil = g.players.find((p) => p.role === 'grimreaper')!;
  Object.assign(payload, {
    star1: insomniac.id,
    star2: comet.id,
    star3: evil.id,
  });
}

void test('a feared Lamplighter: the opposite is suggested, the truth shown, and what was settled is sent', () => {
  const seat1 = night('horrorsPlus', 'apothecary', 1, 'feared');
  const { g } = seat1;
  send(seat1, { target: id(g, 3) });
  const { form } = formOf(g);
  assert.equal(form.answer!.truth, 'No');
  assert.deepEqual(form.answer!.told.values, ['Yes']);
  assert.equal(form.answer!.suggested, true);
  assert.equal(form.missing, null);
  assert.equal(form.payload.info, 'Yes');
  assert.match(
    run(g, form.payload as Command).messages.at(-1)!.text,
    /tonight\? Yes\.$/,
  );
  // The truth may be sent, and is marked so the page asks first.
  const honest = formOf(g, {
    values: {},
    answer: { values: ['No'], for: form.answer!.for },
  }).form;
  assert.equal(honest.answer!.honest, true);
  assert.equal(honest.missing, null);
  assert.match(
    run(g, honest.payload as Command).messages.at(-1)!.text,
    /tonight\? No\.$/,
  );
});

void test('a feared Tracker: true visits shown, no name suggested, nothing sent until one is picked', () => {
  const seat1 = night('horrorsPlus', 'tracker', 2, 'feared');
  const { g } = seat1;
  send(seat1, { target: id(g, 3) });
  const { form } = formOf(g);
  assert.equal(form.answer!.truth, 'P2');
  assert.equal(form.answer!.told.values, null);
  assert.equal(form.answer!.suggested, false);
  assert.equal(form.missing!.at, 'answer');
  assert.equal(form.payload.info, '');
  assert.throws(() => run(g, form.payload as Command));
  const nobody = formOf(g, {
    values: {},
    answer: { values: [], for: form.answer!.for },
  }).form;
  assert.equal(nobody.missing, null, 'nobody is an answer of its own');
  run(g, nobody.payload as Command);
});

void test('no suggestion ever names a player, a role or a curse', () => {
  for (const [script, order, n] of NIGHTS)
    for (const role of order) {
      let seat1: Seat1;
      try {
        seat1 = night(script, role, n, 'feared');
      } catch {
        continue;
      }
      const { form } = formOf(seat1.g, picksOnly(seat1.g));
      if (!form.answer) continue;
      const { spec, told } = form.answer;
      if (spec.kind === 'fields')
        for (const f of form.told) assert.equal(form.values[f.key], '', role);
      else if (told.values)
        assert.ok(
          spec.kind === 'number' ||
            (spec.kind === 'choice' && spec.options.length === 2),
          role,
        );
    }
});
/** The players the ability needs, and nothing else. */
function picksOnly(g: Game): NightDraft {
  const { form } = formOf(g);
  return form.missing?.at === 'picks' ? settle(g, form, NO_DRAFT) : NO_DRAFT;
}

void test('a working ability: the truth stands ready, and another answer says it differs', () => {
  const seat1 = night('horrorsPlus', 'judge', 2);
  const { g } = seat1;
  send(seat1, { target: id(g, 2), target2: id(g, 3) });
  const { form } = formOf(g);
  assert.equal(form.answer!.unwell, false);
  assert.equal(form.missing, null);
  assert.deepEqual(form.answer!.told, form.answer!.spec.truths['2+3']);
  const other = form.answer!.spec.options.find(
    (o) => o.value !== form.answer!.told.values![0],
  )!.value;
  const answer = { values: [other], for: form.answer!.for };
  const changed = formOf(g, { values: {}, answer }).form;
  assert.equal(changed.answer!.differs, true);
  assert.match(changed.missing!.text, /not the true answer/);
  assert.throws(() => run(g, changed.payload as Command));
  const overridden = formOf(g, { values: { override: true }, answer }).form;
  assert.equal(overridden.missing, null);
  run(g, overridden.payload as Command);
});

void test('an answer belongs to the players it was settled for', () => {
  const seat1 = night('horrorsPlus', 'apothecary', 1, 'feared');
  const { g } = seat1;
  const first = formOf(g, withPicks(NO_DRAFT, [id(g, 3)])).form;
  const draft: NightDraft = {
    ...withPicks(NO_DRAFT, [id(g, 4)]),
    answer: { values: ['No'], for: first.answer!.for },
  };
  assert.equal(formOf(g, draft).form.answer!.suggested, true);
});

void test('the player’s choice fills in as it arrives, and the page says when it is changed', () => {
  const seat1 = night('horrorsPlus', 'doctor', 2);
  const { g } = seat1;
  const before = formOf(g).form;
  assert.deepEqual(before.picked, []);
  assert.equal(before.missing!.at, 'picks');
  send(seat1, { target: id(g, 4) });
  const sent = formOf(g).form;
  assert.deepEqual(sent.picked, [id(g, 4)]);
  assert.equal(sent.overruled, false);
  assert.equal(sent.missing, null);
  assert.equal(sent.payload.choiceId, 'sent');
  const changed = formOf(g, withPicks(NO_DRAFT, [id(g, 5)])).form;
  assert.deepEqual(changed.picked, [id(g, 5)]);
  assert.equal(changed.overruled, true);
});

void test('their own choice comes back whole', () => {
  const seat1 = night('horrorsPlus', 'judge', 2);
  const { g } = seat1;
  send(seat1, { target: id(g, 4), target2: id(g, 2) });
  const mine = withPicks({ values: { override: true } }, [id(g, 5)]);
  assert.equal(formOf(g, mine).form.overruled, true);
  const { form } = formOf(g, withTheirs(mine));
  assert.deepEqual(form.picked, [id(g, 4), id(g, 2)]);
  assert.equal(form.override, true);
});

void test('an ability that may be kept asks for a player or nobody, never a blank', () => {
  const seat1 = night('horrorsPlus', 'exorcist', 2);
  const { g } = seat1;
  const { form } = formOf(g);
  assert.equal(form.mayPass, true);
  assert.match(form.missing!.text, /or nobody tonight/);
  const passed = formOf(g, { values: {}, passed: true }).form;
  assert.equal(passed.missing, null);
  assert.equal(passed.answer, null, 'nobody was asked about');
  run(g, passed.payload as Command);
  // They said so themselves.
  send(seat1, { pass: true });
  assert.equal(formOf(g).form.passed, true);
});

void test('the rules keep their word: a player they refuse needs the override, a fixed rule cannot be overridden', () => {
  const seat1 = night('horrorsPlus', 'watchman', 2);
  const { g } = seat1;
  const { form } = formOf(g);
  const refused = form.picks!.options.filter((o) => o.disabled);
  assert.ok(refused.length > 0);
  for (const o of refused) {
    assert.ok(o.reason, `${o.label} says why`);
    // One picked before a rule changed is dropped.
    const picked = formOf(g, withPicks(NO_DRAFT, [o.value])).form;
    assert.deepEqual(picked.picked, []);
    const forced = formOf(g, {
      ...withPicks(NO_DRAFT, [o.value]),
      values: { target: o.value, override: true },
    }).form;
    assert.deepEqual(forced.picked, choosable(o, true) ? [o.value] : []);
  }
});

void test('the fields that only offer players are tiles', () => {
  const { g } = night('celestialsPlus', 'asterism', 1);
  const { form } = formOf(g);
  const state = view(g, host, 1, 1);
  assert.equal(form.told.length, 3);
  assert.ok(form.told.every((f) => playerOptions(f, state)));
});

void test('a Prophet’s three roles come from the phone, and only a lone right guess fills in', () => {
  const seat1 = night('celestialsPlus', 'prophet', 2);
  const { g } = seat1;
  const names = (...roles: string[]) =>
    send(seat1, { guesses: roles.map((role) => ({ player: '', role })) });
  const keys = (form: NightForm) => form.fields.map((f) => f.key);
  // Not used: neither the roles nor an answer are asked for.
  assert.deepEqual(keys(formOf(g).form), ['invoke']);
  assert.equal(formOf(g).form.answer, null);
  names('halo', 'priest', 'astronaut');
  const one = formOf(g).form;
  assert.deepEqual(keys(one), ['invoke', 'g1role', 'g2role', 'g3role']);
  assert.equal(one.missing, null);
  assert.deepEqual(
    one.told.map((f) => f.key),
    ['learn'],
  );
  names('halo', 'priest', 'comet');
  const two = formOf(g).form;
  assert.match(two.missing!.text, /what to tell P1/);
  const learn = two.told[0].options!.filter((o) => o.value);
  assert.equal(learn.length, 2);
  const picked = formOf(g, { values: { learn: learn[1].value } }).form;
  assert.equal(picked.missing, null);
  assert.match(
    run(g, picked.payload as Command).messages.at(-1)!.text,
    /^P\d is the (Halo|Comet)\.$/,
  );
});

void test('an impaired Prophet is told a role and then a player', () => {
  const seat1 = night('celestialsPlus', 'prophet', 2, 'feared');
  const { g } = seat1;
  send(seat1, {
    guesses: ['halo', 'priest', 'comet'].map((role) => ({ player: '', role })),
  });
  const told = (values: NightDraft['values']) =>
    formOf(g, { values }).form.told.map((f) => f.key);
  assert.deepEqual(told({}), ['learn']);
  assert.deepEqual(told({ learn: 'none' }), ['learn']);
  assert.equal(formOf(g, { values: { learn: 'none' } }).form.missing, null);
  assert.deepEqual(told({ learn: 'priest' }), ['learn', 'learnplayer']);
  const { missing } = formOf(g, { values: { learn: 'priest' } }).form;
  assert.equal(missing!.at, 'answer');
});

void test('Wukong’s visit and the ability they hold both come from the phone, and the ability stays without a visit', () => {
  const seat1 = night('celestialsPlus', 'wukong', 2);
  const { g } = seat1;
  g.hms!.wukong = {
    [id(g, 1)]: { held: [{ role: 'grimreaper', night: 1 }] },
  };
  send(seat1, {
    target: id(g, 4),
    use: { role: 'grimreaper', target: id(g, 5) },
  });
  const both = formOf(g).form;
  assert.deepEqual(both.picked, [id(g, 4)]);
  assert.equal(both.missing, null);
  assert.match(String(both.payload.use), /^grimreaper/);
  // No visit: only the ability, and nothing to tell them about a visit.
  send(seat1, { use: { role: 'grimreaper', target: id(g, 5) } });
  const alone = formOf(g).form;
  assert.deepEqual(alone.picked, []);
  assert.equal(alone.missing, null);
  assert.match(String(alone.payload.use), /^grimreaper/);
  assert.equal(alone.answer, null);
});

void test('a feared Wukong is told what the Storyteller picks for the visit', () => {
  const seat1 = night('celestialsPlus', 'wukong', 2, 'feared');
  const { g } = seat1;
  send(seat1, { target: id(g, 4) });
  const { form } = formOf(g);
  assert.equal(form.missing!.at, 'answer');
  const picked = formOf(g, { values: { gain: 'halo' } }).form;
  assert.equal(picked.missing, null);
  assert.match(
    run(g, picked.payload as Command).messages.at(-1)!.text,
    /You gain the Halo’s ability/,
  );
  // Whose ability works is asked for nothing.
  const well = night('celestialsPlus', 'wukong', 2);
  send(well, { target: id(well.g, 4) });
  assert.equal(formOf(well.g).form.missing, null);
});
