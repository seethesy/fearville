// How each role is played: one test for every role in Standard and Plus. An
// able player with no randomness holds the role over a few games, and what
// it chose is held against what the role is for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rolesFor } from '../lib/ai-games/role-sets.ts';
import type { MatchEvent } from '../lib/ai-games/events.ts';
import type { Match } from '../lib/ai-games/match.ts';
import { resultIn } from '../lib/game/cpu/read.ts';
import { resultText } from '../lib/game/cpu/talk-text.ts';
import { role } from '../lib/game/types.ts';
import { aiSettings, only, play } from './ai-table.ts';

const SEAT = 's1';
type Game = { match: Match; events: MatchEvent[]; id: string };
const games = new Map<string, Game[]>();
/** Ten players with `id` in the first seat. */
function withRole(id: string): Game[] {
  const known = games.get(id);
  if (known) return known;
  const list = Array.from({ length: 4 }, (_, i) => ({
    id,
    ...play(
      aiSettings('horrorsPlus', 10, `role-${id}-${i}`, {
        cpu: { skill: 'Expert', randomness: 0, archetype: 'Leader' },
        seats: { 1: { role: id } },
      }),
    ),
  }));
  games.set(id, list);
  return list;
}
const mine = <T extends MatchEvent>(list: T[]) =>
  list.filter((e) => 'seat' in e && e.seat === SEAT);
const evilIds = (g: Game) =>
  g.match.game.players
    .filter((p) => ['demon', 'minion'].includes(role(p.role)?.team ?? ''))
    .map((p) => p.id);
const mind = (g: Game) => g.match.minds.find((x) => x.seat === SEAT)!;
/** The seats dead before this event. */
const deadBefore = (g: Game, n: number) =>
  g.events.flatMap((e) =>
    e.type === 'death' && e.died && e.n < n ? [e.seat] : [],
  );
/** Everything the seat did at night with the role itself, uncursed. */
function visits(id: string) {
  const found = withRole(id).flatMap((g) =>
    mind(g).curse === 'amnesiac' || mind(g).curse === 'fractured'
      ? []
      : mine(only(g.events, 'visit')).map((e) => ({ e, g })),
  );
  assert.ok(found.length, `the ${id} never acted`);
  for (const { e } of found) assert.ok(e.choice.why && !e.choice.random);
  return found;
}
const someWhy = (list: { e: { choice: { why: string } } }[], pattern: RegExp) =>
  assert.ok(
    list.some(({ e }) => pattern.test(e.choice.why)),
    list.map(({ e }) => e.choice.why).join('\n'),
  );

const visitsOne = (id: string, why: RegExp) => () => {
  const list = visits(id);
  for (const { e } of list)
    if (e.targets.length) {
      assert.equal(e.targets.length, 1);
      assert.notEqual(e.targets[0], SEAT);
    }
  someWhy(list, why);
};
const visitsTwo = (id: string, why: RegExp) => () => {
  const list = visits(id);
  for (const { e } of list) {
    assert.equal(new Set(e.targets).size, 2);
    assert.ok(!e.targets.includes(SEAT));
  }
  // It does not ask the same question again while another is open.
  for (const g of withRole(id)) {
    const asked = mine(only(g.events, 'visit')).map((e) =>
      e.targets.toSorted().join('+'),
    );
    assert.ok(new Set(asked).size >= Math.min(asked.length, 2), asked.join());
  }
  someWhy(list, why);
};
const visitsDead = (id: string, why: RegExp) => () => {
  const list = visits(id).filter(({ e }) => e.targets.length);
  for (const { e, g } of list)
    assert.ok(deadBefore(g, e.n).includes(e.targets[0]), 'a living player');
  someWhy(list, why);
};
/**
 * Evil roles leave their own side alone, from the moment they are told who
 * it is: once the first night's choices are in.
 */
const sparesEvil = (id: string, why: RegExp) => () => {
  const list = visits(id);
  for (const { e, g } of list.filter((x) => x.e.cycle > 1))
    for (const target of e.targets)
      assert.ok(!evilIds(g).includes(target), `${id} chose their own side`);
  someWhy(list, why);
};
/** A result nobody chose is told to the table, and is what they were told. */
const tellsResult = (id: string) => () => {
  const told = withRole(id).filter(
    (g) => mind(g).results.length && !mind(g).curse,
  );
  assert.ok(told.length, `the ${id} learned nothing`);
  const said = told.flatMap((g) =>
    mine(only(g.events, 'say')).filter((e) => e.claim?.kind === 'result'),
  );
  assert.ok(said.length, `the ${id} kept it to themselves`);
  for (const e of said) assert.equal(e.honest, true, e.text);
};
/** A role with nothing to choose still says what it is, truly. */
const saysRole = (id: string) => () => {
  const said = withRole(id).flatMap((g) =>
    mind(g).curse
      ? []
      : mine(only(g.events, 'say')).filter((e) => e.claim?.kind === 'role'),
  );
  assert.ok(said.length, `the ${id} never said so`);
  for (const e of said) assert.equal(e.honest, true, e.text);
};
const votesOn = (g: Game, target: string) =>
  mine(only(g.events, 'vote')).filter((e) => e.target === target);
/** When the Executioner was last told of a new target, or 0. */
const newTargetAt = (g: Pick<Game, 'events'>) =>
  mine(only(g.events, 'tell')).findLast((e) => e.role === 'executioner')?.n ??
  0;
const playsNeutral =
  (id: string, check: (g: Game, target: string) => number) => () => {
    let seen = 0;
    for (const g of withRole(id)) seen += check(g, mind(g).charge);
    assert.ok(seen, `the ${id} never had the chance`);
  };

const PLAYS: Record<string, () => void> = {
  detective: visitsTwo('detective', /hold the Horror with a chance/),
  judge: visitsTwo('judge', /easy to place/),
  apothecary: visitsOne('apothecary', /know if they are feared/),
  exorcist: visitsOne('exorcist', /curse there would cost|keep it/),
  doctor: visitsOne('doctor', /likeliest to be attacked/),
  watchman: visitsOne('watchman', /likeliest to be attacked/),
  bodydouble: visitsOne('bodydouble', /likeliest to be attacked/),
  tracker: visitsOne('tracker', /may be the Horror/),
  mortician: visitsDead('mortician', /visited|narrows/),
  hofmedium: visitsDead('hofmedium', /act again tonight|act at night/),
  hoflibrarian: tellsResult('hoflibrarian'),
  teacher: tellsResult('teacher'),
  carpenter: tellsResult('carpenter'),
  mayor: tellsResult('mayor'),
  hunter: saysRole('hunter'),
  pastor: saysRole('pastor'),
  vigilante: () => {
    const made = withRole('vigilante').flatMap((g) =>
      mine(only(g.events, 'declare')).filter((e) => e.what === 'kill'),
    );
    assert.ok(
      made.some((e) => e.target),
      'no Vigilante ever killed',
    );
    assert.ok(
      made.some((e) => !e.target && /surer/.test(e.choice.why)),
      'no Vigilante ever waited',
    );
  },
  magistrate: () => {
    const made = withRole('magistrate').flatMap((g) =>
      mine(only(g.events, 'declare')).filter((e) => e.what === 'pardon'),
    );
    assert.ok(made.length, 'no Magistrate ever weighed a pardon');
    for (const e of made) assert.match(e.choice.why, /the Horror/);
  },
  executioner: playsNeutral('executioner', (g, charge) => {
    const votes = votesOn(g, charge).filter((e) => e.n > newTargetAt(g));
    for (const e of votes) assert.equal(e.yes, true, e.choice.why);
    return votes.length;
  }),
  guardian: playsNeutral('guardian', (g, ward) => {
    const votes = votesOn(g, ward);
    for (const e of votes) assert.notEqual(e.yes, true, e.choice.why);
    return votes.length;
  }),
  juror: playsNeutral('juror', (g) => {
    const yes = mine(only(g.events, 'vote')).filter((e) =>
      /execution.* I voted for/.test(e.choice.why),
    );
    return yes.filter((e) => e.yes).length;
  }),
  jester: playsNeutral('jester', (g) => {
    const said = mine(only(g.events, 'say'));
    assert.ok(
      !said.some((e) => e.claim?.kind === 'role' && e.claim.role === 'jester'),
      'a Jester hides what they are',
    );
    assert.ok(
      !said.some((e) => e.claim?.kind === 'defend' && e.claim.target === SEAT),
      'a Jester does not plead for their life',
    );
    return mine(only(g.events, 'vote')).length;
  }),
  basilisk: sparesEvil('basilisk', /fear spoils it/),
  hexer: () => {
    sparesEvil('hexer', /curse lasts all game/)();
    for (const { e } of visits('hexer'))
      if (e.targets.length) assert.ok(e.pick, 'no curse was picked');
  },
  succubus: sparesEvil('succubus', /that vote is ours/),
  banshee: () => {
    const own = withRole('banshee').flatMap((g) =>
      mine(only(g.events, 'say')).filter(
        (e) => e.claim?.kind === 'defend' && e.claim.target === SEAT,
      ),
    );
    // An executed Banshee frightens every Villager, so it does not plead.
    assert.equal(own.length, 0);
    const lied = withRole('banshee').flatMap((g) =>
      mine(only(g.events, 'say')).filter((e) => e.honest === false),
    );
    assert.ok(lied.length, 'a Banshee hides what it is');
  },
  sphinx: () => {
    const seen = withRole('sphinx').filter(
      (g) => Object.keys(mind(g).glimpsed).length,
    );
    assert.ok(seen.length, 'a Nightstalker sees every role once');
    for (const g of seen)
      // It never claims a role it saw somebody else hold.
      for (const e of mine(only(g.events, 'say')))
        if (e.claim?.kind === 'role')
          assert.ok(
            !Object.entries(mind(g).glimpsed).some(
              ([id, held]) =>
                id !== SEAT &&
                e.claim?.kind === 'role' &&
                held === e.claim.role,
            ),
            e.text,
          );
  },
  monster: sparesEvil('monster', /beside them may be feared/),
  wraith: () => {
    sparesEvil('wraith', /Nobody can see me/)();
    for (const { e } of visits('wraith')) assert.equal(e.hidden, true);
  },
  ghoul: () => {
    sparesEvil('ghoul', /./)();
    // It kills twice after a day without an execution, which a table of
    // able players seldom has.
    for (let i = 0; i < 12; i++) {
      const { events } = play(
        aiSettings('horrorsPlus', 10, `idle-${i}`, {
          cpu: { skill: 'Skilled', randomness: 0 },
          seats: { 1: { role: 'ghoul' } },
        }),
      );
      const idle = new Set(
        only(events, 'execution').flatMap((e) => (e.seat ? [] : [e.cycle])),
      );
      for (const e of mine(only(events, 'visit')))
        assert.equal(e.targets.length, idle.has(e.cycle - 1) ? 2 : 1);
      if (idle.size) return;
    }
    assert.fail('every day had an execution');
  },
};

const ALL = rolesFor('horrorsPlus', 20).map((r) => r.id);
void test('every role of Standard and Plus has a test here', () => {
  assert.deepEqual(
    [...new Set([...ALL, ...rolesFor('horrors', 10).map((r) => r.id)])].filter(
      (id) => !PLAYS[id],
    ),
    [],
  );
});
for (const id of ALL)
  void test(`a CPU plays the ${role(id)?.name ?? id}`, () => PLAYS[id]());

void test('each curse changes how its player plays', () => {
  const all = Array.from({ length: 40 }, (_, i) =>
    play(
      aiSettings('horrors', 9, `curse-${i}`, {
        cpu: { skill: 'Expert', randomness: 0 },
      }),
    ),
  );
  const cursed = (curse: string) => {
    const list = all.flatMap(({ match, events }) =>
      match.game.players
        .filter((p) => p.curse === curse)
        .map((p) => ({
          mind: match.minds.find((x) => x.seat === p.id)!,
          events: events.filter((e) => 'seat' in e && e.seat === p.id),
          p,
        })),
    );
    assert.ok(list.length, `nobody was ${curse}`);
    return list;
  };
  // An Amnesiac chooses by suspicion alone until an answer gives their role
  // away, and cannot say what they are before that.
  for (const { events } of cursed('amnesiac')) {
    const [first] = only(events, 'visit').filter((e) => e.targets.length === 1);
    if (first) assert.match(first.choice.why, /do not know what I do|keep it/);
    const [answer] = only(events, 'tell');
    for (const e of only(events, 'say'))
      if (e.claim?.kind === 'role' && !(answer && answer.n < e.n))
        assert.fail(`an Amnesiac says ${e.text}`);
  }
  // A Fractured player knows both roles and plays the one of the night.
  for (const { mind: m } of cursed('fractured'))
    assert.equal(m.roles.length, 2);
  // A Drunk or a Sinful player is not told, and plays on as if nothing were.
  for (const curse of ['drunk', 'sinful'])
    for (const { mind: m, p } of cursed(curse)) {
      assert.equal(m.curse, '');
      assert.equal(m.role, p.role);
    }
  // A Vengeful player names somebody once they die.
  const named = cursed('vengeful').flatMap(({ events }) =>
    only(events, 'declare').filter((e) => e.what === 'death'),
  );
  assert.ok(named.length);
  for (const e of named) assert.ok(e.target);
});

void test('an answer kept with a role’s other name is still that role', () => {
  const id = (name: string) => name.toLowerCase();
  const roles = (text: string) =>
    (resultIn(text, id) as { roles?: string[] } | null)?.roles;
  assert.deepEqual(
    roles(
      'Your three Villager roles: Apothecary, Doctor and Judge. Two belong',
    ),
    ['apothecary', 'doctor', 'judge'],
  );
  assert.deepEqual(
    roles(
      'Your three Villager roles: Lamplighter, Doctor and Judge. Two belong',
    ),
    ['apothecary', 'doctor', 'judge'],
  );
});

void test('the Lamplighter’s answer is about fear alone, also in a saved game', () => {
  const id = (name: string) => name.toLowerCase();
  const yes = { ability: 'apothecary', seat: 'mara', yes: true } as const;
  assert.deepEqual(resultIn('Is Mara feared tonight? Yes.', id), yes);
  assert.deepEqual(resultIn('Is Mara feared or Drunk tonight? Yes.', id), yes);
  assert.equal(
    resultText(2, yes, () => 'Mara'),
    'On night 2 Mara was feared.',
  );
  assert.equal(
    resultText(2, { ...yes, yes: false }, () => 'Mara'),
    'On night 2 Mara was not feared.',
  );
});

void test('an Executioner given a new target plays for that one', () => {
  for (let i = 0; i < 60; i++) {
    const { match, events } = play(
      aiSettings('horrorsPlus', 10, `role-executioner-${i}`, {
        cpu: { skill: 'Expert', randomness: 0, archetype: 'Leader' },
        seats: { 1: { role: 'executioner' } },
      }),
    );
    const told = newTargetAt({ events });
    if (!told) continue;
    const { charge } = match.minds.find((x) => x.seat === SEAT)!;
    assert.equal(
      charge,
      match.game.players.find((p) => p.id === SEAT)!.charge,
      'they know the new name',
    );
    const votes = mine(only(events, 'vote')).filter(
      (e) => e.n > told && e.target === charge,
    );
    for (const e of votes) assert.equal(e.yes, true, e.choice.why);
    if (votes.length) return;
  }
  assert.fail('no Executioner ever voted on a new target');
});
