// The Succubus, Magistrate, Juror and Revenant (Plus only), four roles
// that turn on votes and executions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  scriptRoles,
  HOF_FIRST,
  HOF_OTHER,
  type Game,
} from '../lib/game/types.ts';
import {
  execute,
  tasks,
  nightChoiceTask,
  beginNight,
} from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { fillRequiredPicks, placeRoleSet } from './setup-picks.ts';
import { presetsFor } from '../lib/game/hof/presets.ts';
import { followVotes } from './end-day.ts';

const host = { id: 'host', host: true };
let clock = 0;
const later = () => (clock += 1000);
const after = (g: Game) =>
  (clock = Math.max(clock, g.nightChoiceDeadline ?? 0) + 1000);

// Seat order follows the role list; seat n is P<n>. Always Plus.
function game(roles: string[]) {
  clock = 0;
  const g = newGame('F42', 'Host');
  g.script = 'horrorsPlus';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.bluffs = [];
  // The override never skips a required pick.
  fillRequiredPicks(g);
  execute(g, host, { action: 'start', override: true }, later());
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const t = nightChoiceTask(g, P(g, seat).id);
  assert.ok(t, `seat ${seat} has a night choice`);
  return execute(
    g,
    as(g, seat),
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    clock,
  );
}
const form = (g: Game, action: string) =>
  view(g, host, 1, clock).controls.find((x) => x.action === action);
// Confirms the current night task with the form's defaults plus overrides.
function resolve(g: Game, c: Record<string, unknown> = {}) {
  const t = tasks(g).find((t) => !t.done)!;
  const base: Record<string, unknown> = Object.fromEntries(
    form(g, 'night')!.fields.map((f) => [f.key, f.value ?? '']),
  );
  const others = g.players.filter((p) => p.alive && p.id !== t.player);
  ['target', 'target2'].forEach((k, i) => {
    if (k in base && !base[k] && !c[k])
      base[k] =
        t.role === 'mortician' ? g.hms!.nightStartDead[0] : others[i].id;
  });
  return execute(
    g,
    host,
    {
      ...base,
      choiceId: g.nightChoices?.[t.key]?.id ?? '',
      ...c,
      action: 'night',
      task: t.key,
    },
    after(g),
  );
}
function settle(g: Game) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    const base = Object.fromEntries(
      form(g, 'resolveDeath')!.fields.map((f) => [f.key, f.value ?? '']),
    );
    // The Monster's feared neighbor and the Hunter's Haunt are picks.
    for (const f of form(g, 'resolveDeath')!.fields)
      if (f.type === 'select' && f.required && !base[f.key])
        base[f.key] = f.options?.find((o) => o.value)?.value ?? '';
    execute(g, host, { ...base, action: 'resolveDeath', death: d.id }, later());
  }
}
// Runs the night: killers and fearers nobody chose are skipped.
function runNight(g: Game) {
  for (let i = 0; i < 40; i++) {
    settle(g);
    const t = tasks(g).find((t) => !t.done);
    if (!t) break;
    if (
      ['monster', 'wraith', 'ghoul', 'basilisk', 'succubus', 'doctor'].includes(
        t.role,
      ) &&
      !g.nightChoices?.[t.key]
    )
      execute(g, host, { action: 'nightSkip' }, after(g));
    else resolve(g);
  }
  settle(g);
}
function dawn(g: Game) {
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
}
// Nominates `nominee` and records every eligible vote: seats in `yes` vote
// yes, seats in `no` vote no, everyone else abstains. Returns the ballot.
function ballot(
  g: Game,
  by: number,
  nominee: number,
  yes: number[],
  no: number[] = [],
) {
  if (g.phase !== 'nomination')
    execute(g, host, { action: 'overridePhase', phase: 'nomination' }, later());
  execute(
    g,
    host,
    { action: 'nominate', by: P(g, by).id, target: P(g, nominee).id },
    later(),
  );
  execute(g, host, { action: 'advance' }, later());
  const voters = view(g, host, 1, clock).active!.eligible;
  for (const id of voters) {
    const seat = g.players.findIndex((p) => p.id === id) + 1;
    execute(
      g,
      host,
      {
        action: 'vote',
        player: id,
        yes: yes.includes(seat) ? true : no.includes(seat) ? false : null,
      },
      later(),
    );
  }
  // The Storyteller entered the answers, so they close the vote too.
  assert.equal(g.phase, 'voting');
  execute(g, host, { action: 'advance' }, later());
  assert.equal(g.phase, 'nomination', 'the ballot closed');
  return g.ballots.at(-1)!;
}
// Ends the day as the votes have it: the leader's execution, their death, then
// night.
function endDay(g: Game) {
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  followVotes(g, later());
  settle(g);
  execute(g, host, { action: 'finishDay' }, later());
}

// ---------------------------------------------------------------- Succubus

// Succubus 1, Monster 2, Doctor 3, Watchman 4, Judge 5, Hunter 6,
// Teacher 7, Mortician 8.
const SUCCUBUS = [
  'succubus',
  'monster',
  'doctor',
  'watchman',
  'judge',
  'hunter',
  'teacher',
  'mortician',
];
// Night 1: the Succubus visits seat `target`; then dawn.
function succubusDay(target: number) {
  const g = game(SUCCUBUS);
  choose(g, 1, { target: P(g, target).id });
  dawn(g);
  return g;
}

void test('the Succubus visits every night, night 1 included', () => {
  assert.ok(HOF_FIRST.includes('succubus'));
  assert.ok(HOF_OTHER.includes('succubus'));
  const g = game(SUCCUBUS);
  assert.match(
    view(g, as(g, 1), 1, clock).nightChoice!.label,
    /votes become yours tomorrow/,
  );
});

void test('the visited player’s vote counts as the Succubus’s, and they are not told', () => {
  const g = succubusDay(3);
  const told = g.messages.filter((m) => m.to === P(g, 3).id).length;
  // The Succubus votes yes; the Doctor votes no but counts as yes.
  const b = ballot(g, 4, 5, [1], [3]);
  assert.equal(b.votes[P(g, 3).id], true);
  assert.equal(b.count, 2);
  // The Succubus votes no; the Doctor votes yes but counts as no.
  const b2 = ballot(g, 5, 6, [3, 4], [1]);
  assert.equal(b2.votes[P(g, 3).id], false);
  assert.equal(b2.count, 1);
  assert.equal(
    g.messages.filter((m) => m.to === P(g, 3).id).length,
    told,
    'the target gets no message',
  );
  assert.ok(
    g.log.some(
      (l) => !l.public && l.text.startsWith('Succubus: P3’s vote on P5'),
    ),
  );
  assert.ok(!g.log.some((l) => l.public && /Succubus/.test(l.text)));
  // The next day the votes are the player's own again.
  endDay(g);
  dawn(g);
  const b3 = ballot(g, 4, 7, [1], [3]);
  assert.equal(b3.votes[P(g, 3).id], false);
});

void test('if the Succubus doesn’t vote, or is the nominee, the target’s vote doesn’t count', () => {
  const g = succubusDay(3);
  const b = ballot(g, 4, 5, [3, 4]);
  assert.equal(b.votes[P(g, 3).id], null);
  assert.equal(b.count, 1);
  // The audit's rules check: a nominated Succubus can't vote, so the
  // target's yes on the Succubus's own nomination doesn't count either.
  const b2 = ballot(g, 5, 1, [3, 4, 5]);
  assert.equal(b2.votes[P(g, 3).id], null);
  assert.equal(b2.count, 2);
});

void test('a dead target’s replaced yes spends their ghost vote; with none left it adds nothing', () => {
  const g = succubusDay(3);
  P(g, 3).alive = false;
  assert.equal(P(g, 3).ghost, true);
  // The dead Doctor abstains, but the Succubus's yes is counted for them.
  const b = ballot(g, 4, 5, [1]);
  assert.equal(b.votes[P(g, 3).id], true);
  assert.equal(b.count, 2);
  assert.equal(P(g, 3).ghost, false, 'the ghost vote is spent');
  // With no ghost vote left, the target can't vote and adds nothing.
  const b2 = ballot(g, 5, 6, [1]);
  assert.ok(!(P(g, 3).id in b2.votes));
  assert.equal(b2.count, 1);
});

void test('a feared Succubus’s visit replaces nothing; a corrected Succubus vote is copied again', () => {
  const g = game(SUCCUBUS);
  P(g, 1).feared = true;
  choose(g, 1, { target: P(g, 3).id });
  dawn(g);
  const b = ballot(g, 4, 5, [1], [3]);
  assert.equal(b.votes[P(g, 3).id], false);
  const h = succubusDay(3);
  const b2 = ballot(h, 4, 5, [1], [3]);
  execute(
    h,
    host,
    { action: 'correctVote', ballot: b2.id, player: P(h, 1).id, yes: false },
    later(),
  );
  assert.equal(b2.votes[P(h, 3).id], false);
  assert.equal(b2.count, 0);
});

void test('only the Storyteller learns that the count differs from the votes, and whose vote replaces whose', () => {
  const g = succubusDay(3);
  execute(g, host, { action: 'overridePhase', phase: 'nomination' }, later());
  execute(
    g,
    host,
    { action: 'nominate', by: P(g, 4).id, target: P(g, 5).id },
    later(),
  );
  execute(g, host, { action: 'advance' }, later());
  const vote = (n: number, yes: boolean) =>
    execute(g, as(g, n), { action: 'vote', yes }, later());
  vote(3, true);
  const live = () => view(g, host, 1, clock).active!;
  // The Succubus has not answered: the Doctor's yes counts as no vote yet.
  assert.equal(live().counted, 0);
  assert.deepEqual(live().sway, {
    player: P(g, 3).id,
    by: P(g, 1).id,
    own: true,
    counts: null,
  });
  vote(1, true);
  assert.equal(live().counted, 2);
  vote(1, false);
  assert.equal(live().counted, 0);
  // Every player, the Doctor and the Succubus too, sees the public vote only.
  for (const p of g.players) {
    const seen = view(g, { id: p.id, host: false }, 1, clock);
    assert.equal(seen.active!.votes[P(g, 3).id], true);
    assert.ok(!('sway' in seen.active!) && !('counted' in seen.active!));
    assert.doesNotMatch(JSON.stringify(seen), /sway|counts as/);
  }
  execute(g, host, { action: 'advance' }, later());
  assert.deepEqual(view(g, host, 1, clock).ballots[0].sway, {
    player: P(g, 3).id,
    by: P(g, 1).id,
    own: true,
    counts: false,
  });
  for (const p of g.players) {
    const seen = view(g, { id: p.id, host: false }, 1, clock);
    assert.ok(!('sway' in seen.ballots[0]));
    assert.doesNotMatch(JSON.stringify(seen), /sway|counts as/);
  }
  // Correcting the Succubus's vote keeps what the Doctor answered; correcting
  // the Doctor's own vote makes that the one that counts.
  const b = g.ballots[0];
  const correct = (n: number, yes: boolean) =>
    execute(
      g,
      host,
      { action: 'correctVote', ballot: b.id, player: P(g, n).id, yes },
      later(),
    );
  correct(1, true);
  assert.deepEqual(b.sway, {
    player: P(g, 3).id,
    by: P(g, 1).id,
    own: true,
    counts: true,
  });
  correct(3, false);
  assert.equal(b.sway, undefined);
  assert.equal(b.count, 1);
});

// ---------------------------------------------------------------- Magistrate

// Magistrate 1, Monster 2, Doctor 3, Watchman 4, Judge 5, Hunter 6,
// Teacher 7, Basilisk 8.
const MAGISTRATE = [
  'magistrate',
  'monster',
  'doctor',
  'watchman',
  'judge',
  'hunter',
  'teacher',
  'basilisk',
];
/** The declarations this player can make now. */
const controls = (g: Game, n: number) =>
  view(g, as(g, n), 1, clock)
    .controls.filter((c) => !c.reason)
    .map((c) => c.action);

void test('a pardon after a passed vote stops that execution and any other that day, in public view', () => {
  const g = game(MAGISTRATE);
  dawn(g);
  assert.ok(!controls(g, 1).includes('magistrateDeclare'), 'nobody to pardon');
  ballot(g, 4, 8, [1, 3, 4, 5, 6]);
  assert.ok(controls(g, 1).includes('magistrateDeclare'));
  execute(g, as(g, 1), { action: 'magistrateDeclare', confirm: true }, later());
  assert.equal(
    g.messages.at(-1)!.text,
    'P1 declares: I am the Magistrate, and I pardon P8.',
  );
  // The day outcome waits for the Storyteller's ruling.
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  assert.throws(
    () => execute(g, host, { action: 'finishDay' }, later()),
    /Rule on the waiting declaration first/,
  );
  assert.match(
    form(g, 'ruleClaim')!.description,
    /P1 is the Magistrate\. P8 is not executed today\./,
  );
  execute(g, host, { action: 'ruleClaim' }, later());
  assert.ok(
    g.log.some((l) => l.public && l.text === 'P8 is not executed today.'),
  );
  const { ruling } = view(g, host, 1, later());
  assert.deepEqual(
    [ruling!.leader, ruling!.why, ruling!.about],
    ['', 'pardoned', P(g, 8).id],
  );
  assert.ok(!form(g, 'execute') && form(g, 'noExecution'));
  // A later nomination that passes is not executed either.
  ballot(g, 5, 7, [1, 3, 4, 5, 6]);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  assert.throws(
    () => execute(g, host, { action: 'execute', target: P(g, 7).id }, later()),
    /pardoned/,
  );
  endDay(g);
  assert.equal(g.phase, 'night');
  assert.equal(g.execution, '');
  assert.ok(P(g, 8).alive && P(g, 7).alive);
  // The ability can't be used twice.
  dawn(g);
  ballot(g, 4, 8, [1, 3, 4, 5, 6]);
  assert.ok(!controls(g, 1).includes('magistrateDeclare'));
  assert.throws(
    () =>
      execute(
        g,
        as(g, 1),
        { action: 'magistrateDeclare', confirm: true },
        later(),
      ),
    /already declared/,
  );
  endDay(g);
  assert.equal(P(g, 8).alive, false, 'the next day’s execution goes ahead');
});

void test('a Drunk or feared Magistrate’s pardon changes nothing and is spent', () => {
  for (const impair of ['drunk', 'feared'] as const) {
    const g = game(MAGISTRATE);
    dawn(g);
    if (impair === 'drunk') P(g, 1).curse = 'drunk';
    else P(g, 1).feared = true;
    ballot(g, 4, 8, [1, 3, 4, 5, 6]);
    execute(
      g,
      as(g, 1),
      { action: 'magistrateDeclare', confirm: true },
      later(),
    );
    assert.match(
      form(g, 'ruleClaim')!.description,
      impair === 'drunk'
        ? /P1 is the Magistrate but is Drunk\. Nothing happens\./
        : /P1 is the Magistrate but is feared\. Nothing happens\./,
    );
    // Pardoning anyway needs a Storyteller override.
    assert.throws(
      () =>
        execute(g, host, { action: 'ruleClaim', outcome: 'works' }, later()),
      /differs from the suggested outcome/,
    );
    execute(g, host, { action: 'ruleClaim' }, later());
    assert.equal(g.messages.at(-1)!.text, 'Nothing happens.', impair);
    assert.equal(P(g, 1).used, true);
    endDay(g);
    assert.equal(g.execution, P(g, 8).id, impair);
    assert.equal(P(g, 8).alive, false, impair);
  }
});

void test('the Storyteller can declare a pardon for a player, from an older page too', () => {
  const g = game(MAGISTRATE);
  dawn(g);
  ballot(g, 4, 8, [1, 3, 4, 5, 6]);
  assert.equal(form(g, 'recordClaim')!.title, 'Declare for a player');
  execute(g, host, { action: 'magistrate', player: P(g, 1).id }, later());
  assert.equal(g.hms!.pardon!.target, P(g, 8).id);
  assert.match(g.messages.at(-2)!.text, /I am the Magistrate, and I pardon P8/);
  endDay(g);
  assert.ok(P(g, 8).alive);
});

// ---------------------------------------------------------------- Juror

// Juror 1, Monster 2, Doctor 3, Watchman 4, Judge 5, Hunter 6, Teacher 7,
// Basilisk 8, Banshee 9, Magistrate 10.
const JUROR = [
  'juror',
  'monster',
  'doctor',
  'watchman',
  'judge',
  'hunter',
  'teacher',
  'basilisk',
  'banshee',
  'magistrate',
];
const ALL_YES = [1, 3, 4, 5, 6, 7];

void test('a Juror who voted yes on two executions of other players wins as a Traveler', () => {
  const g = game(JUROR);
  dawn(g);
  ballot(g, 4, 8, ALL_YES);
  endDay(g);
  assert.equal(P(g, 8).alive, false);
  assert.match(
    g.messages.filter((m) => m.to === P(g, 1).id).at(-1)!.text,
    /P8 was executed after you voted yes \(1 of 2\)/,
  );
  assert.ok(!g.hms!.travelerWins!.includes(P(g, 1).id));
  dawn(g);
  ballot(g, 4, 9, ALL_YES);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  followVotes(g, later());
  const death = form(g, 'resolveDeath')!;
  assert.match(
    death.description ?? '',
    /P1 \(Juror\) voted yes: this is their execution 2 of 2, so they win/,
  );
  settle(g);
  assert.ok(g.hms!.travelerWins!.includes(P(g, 1).id));
  execute(g, host, { action: 'end', winner: 'good' }, later());
  assert.equal(g.winner, 'Good · Travelers: P1 (Juror) also win');
});

void test('a tied, pardoned or no-vote nomination doesn’t count for the Juror; a ghost yes does', () => {
  const g = game(JUROR);
  dawn(g);
  // A tie executes nobody.
  ballot(g, 4, 8, ALL_YES);
  ballot(g, 5, 9, ALL_YES);
  endDay(g);
  assert.equal(g.execution, '');
  dawn(g);
  // A pardoned nomination executes nobody.
  ballot(g, 4, 8, ALL_YES);
  execute(
    g,
    as(g, 10),
    { action: 'magistrateDeclare', confirm: true },
    later(),
  );
  execute(g, host, { action: 'ruleClaim' }, later());
  endDay(g);
  assert.ok(P(g, 8).alive);
  dawn(g);
  // The Juror votes no: the execution doesn't count.
  ballot(g, 4, 8, [3, 4, 5, 6, 7], [1]);
  endDay(g);
  assert.equal(P(g, 8).alive, false);
  assert.equal(g.hms!.juror?.[P(g, 1).id], undefined);
  dawn(g);
  // A dead Juror's ghost yes counts.
  P(g, 1).alive = false;
  ballot(g, 4, 9, [1, 3, 4, 5, 6]);
  endDay(g);
  assert.deepEqual(g.hms!.juror?.[P(g, 1).id], [P(g, 9).id]);
});

// ---------------------------------------------------------------- Revenant

// Revenant 1, Doctor 2, Watchman 3, Judge 4, Hunter 5, Teacher 6, Basilisk 7,
// Magistrate 8, Mortician 9.
const GHOUL = [
  'ghoul',
  'doctor',
  'watchman',
  'judge',
  'hunter',
  'teacher',
  'basilisk',
  'magistrate',
  'mortician',
];
const prompt = (g: Game) => view(g, as(g, 1), 1, clock).nightChoice!;

void test('the Revenant kills once after an execution, twice after no execution, a tie or a pardon', () => {
  const g = game(GHOUL);
  assert.ok(!nightChoiceTask(g, P(g, 1).id), 'not on night 1');
  dawn(g);
  // An execution: one kill.
  ballot(g, 3, 7, [2, 3, 4, 5, 6, 8]);
  endDay(g);
  assert.equal(prompt(g).count, 1);
  assert.match(prompt(g).label, /^Choose a player to kill tonight/);
  dawn(g);
  // No nomination at all: two kills, each resolved like any other.
  endDay(g);
  assert.equal(prompt(g).count, 2);
  assert.match(prompt(g).label, /Nobody was executed today: choose two/);
  choose(g, 1, { target: P(g, 4).id, target2: P(g, 6).id });
  runNight(g);
  assert.equal(P(g, 4).alive, false);
  assert.equal(P(g, 6).alive, false);
  execute(g, host, { action: 'dawn' }, later());
  // A tie: two kills.
  assert.equal(ballot(g, 3, 5, [2, 3, 8]).count, 3);
  assert.equal(ballot(g, 8, 9, [2, 3, 8]).count, 3);
  endDay(g);
  assert.equal(g.execution, '');
  assert.equal(prompt(g).count, 2);
  dawn(g);
  // A pardon: two kills.
  ballot(g, 3, 5, [2, 3, 5, 8, 9]);
  execute(g, as(g, 8), { action: 'magistrateDeclare', confirm: true }, later());
  execute(g, host, { action: 'ruleClaim' }, later());
  endDay(g);
  assert.equal(prompt(g).count, 2);
});

void test('each Revenant kill can be saved like any other', () => {
  const g = game(GHOUL);
  dawn(g);
  endDay(g);
  choose(g, 2, { target: P(g, 4).id });
  choose(g, 1, { target: P(g, 4).id, target2: P(g, 6).id });
  // The Storyteller form offers both targets.
  for (let i = 0; i < 20; i++) {
    const t = tasks(g).find((t) => !t.done)!;
    if (t.role === 'ghoul') break;
    if (['basilisk'].includes(t.role))
      execute(g, host, { action: 'nightSkip' }, after(g));
    else resolve(g);
  }
  const fields = form(g, 'night')!.fields.map((f) => f.key);
  assert.ok(fields.includes('target') && fields.includes('target2'));
  runNight(g);
  assert.equal(P(g, 4).alive, true, 'the Doctor saved them');
  assert.equal(P(g, 6).alive, false);
});

// ---------------------------------------------------------------- catalog

void test('the Succubus is in both versions and the other three are Plus only, with icons, tips and their catalog text', () => {
  const text: Record<string, [string, string]> = {
    succubus: [
      'minion',
      'Every night, visit a player. Tomorrow, their vote on each nomination is replaced by yours. If they are dead, a replaced yes spends their ghost vote.',
    ],
    magistrate: [
      'townsfolk',
      'Once per game, during the day, you may declare a pardon for the player about to be executed. They are not executed today.',
    ],
    juror: [
      'traveler',
      'You win if you vote yes on the execution of 2 other players.',
    ],
    ghoul: [
      'demon',
      'Every night after the first, visit a player to kill them. If no one was executed today, visit a second player to kill them too.',
    ],
  };
  for (const [id, [team, description]] of Object.entries(text)) {
    const plus = id !== 'succubus';
    assert.equal(!!role(id)?.plus, plus, id);
    assert.equal(role(id)?.team, team, id);
    assert.equal(role(id)?.description, description, id);
    assert.equal(!scriptRoles('horrors').some((r) => r.id === id), plus, id);
    assert.ok(
      scriptRoles('horrorsPlus').some((r) => r.id === id),
      id,
    );
    // The tips show in the rules reference and the Game Flow tips list.
    assert.equal(roleTips('horrorsPlus', id).length, 2, id);
  }
  assert.match(roleTips('horrors', 'ghoul')[1], /Ties and pardons/);
  // A dealt player sees their tips in the Game Flow tab.
  const g = game(SUCCUBUS);
  assert.deepEqual(
    view(g, as(g, 1), 1, clock).character?.tips?.slice(0, 2),
    roleTips('horrorsPlus', 'succubus'),
  );
});

// Plus 12-player presets each have one Horror, between them the
// Monster, Wraith and Revenant.
void test('Plus 12-player presets give one Horror each: the Monster, Wraith and Revenant', () => {
  const seen = new Set<string>();
  for (const preset of presetsFor('horrorsPlus', 12)) {
    const g = newGame('RND', 'Host');
    g.script = 'horrorsPlus';
    g.players = Array.from({ length: 12 }, (_, i) =>
      newPlayer('P' + (i + 1), i + 1),
    );
    execute(g, host, { action: 'choosePreset', preset: preset.id }, 1);
    placeRoleSet(g, 2);
    const horrors = g.players.filter((p) => role(p.role)!.team === 'demon');
    assert.equal(horrors.length, 1);
    seen.add(horrors[0].role);
  }
  assert.deepEqual([...seen].sort(), ['ghoul', 'monster', 'wraith']);
});

void test('a Vigilante declaration or pardon left open at dusk is gone the next night and holds no later execution', () => {
  const g = game(['vigilante', ...MAGISTRATE.slice(1), 'magistrate']);
  dawn(g);
  execute(
    g,
    as(g, 1),
    { action: 'vigilanteDeclare', target: P(g, 2).id, confirm: true },
    later(),
  );
  ballot(g, 4, 8, [1, 3, 4, 5, 6]);
  execute(g, as(g, 9), { action: 'magistrateDeclare', confirm: true }, later());
  assert.equal(g.hms!.claims?.length, 2);
  // The Storyteller moves on to night without ruling on either.
  beginNight(g, later());
  assert.equal(g.hms!.claims, undefined);
  assert.equal(g.hms!.pardon, undefined);
  dawn(g);
  ballot(g, 4, 8, [1, 3, 4, 5, 6]);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  execute(g, host, { action: 'execute', target: P(g, 8).id }, later());
  assert.equal(g.execution, P(g, 8).id);
});

void test('an owed Vengeful declaration waits for the day', () => {
  const g = game(MAGISTRATE);
  P(g, 5).curse = 'vengeful';
  dawn(g);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  execute(
    g,
    host,
    { action: 'execute', target: P(g, 5).id, override: true },
    later(),
  );
  settle(g);
  assert.ok(g.hms!.hag && P(g, 5).id in g.hms!.hag);
  // Not declared by day: at night the declaration waits for morning.
  g.phase = 'dayReview';
  execute(g, host, { action: 'finishDay' }, later());
  assert.equal(g.phase, 'night');
  assert.throws(
    () =>
      execute(
        g,
        as(g, 5),
        { action: 'hagDeclare', target: P(g, 2).id },
        later(),
      ),
    /Wait until morning/,
  );
  assert.ok(!controls(g, 5).includes('hagDeclare'));
  dawn(g);
  assert.ok(controls(g, 5).includes('hagDeclare'));
  execute(g, as(g, 5), { action: 'hagDeclare', target: P(g, 2).id }, later());
  assert.ok(!(P(g, 5).id in g.hms!.hag!));
});
