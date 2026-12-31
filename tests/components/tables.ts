// The table views the component tests render. They are built here, in Node,
// because the engine that builds a view runs only on the server; each test
// file reads them with `inject('tables')`.
import type { TestProject } from 'vitest/node';
import { logOf } from '../../lib/ai-games/log';
import { NO_CHOICES } from '../../lib/game/dawn-plan';
import { beginNight, execute, tasks } from '../../lib/game/engine';
import { playNight } from '../../lib/game/engine/night-run';
import { dawnPlan } from '../../lib/game/engine/announce';
import { enqueueDeath } from '../../lib/game/rules/night';
import { message, tell } from '../../lib/game/engine/shared';
import { deliverIntroduction } from '../../lib/game/introductions';
import { messageCard } from '../../lib/game/message-card';
import { answerText } from '../../lib/game/night-answers';
import { characterParts } from '../../lib/game/rules/setup';
import { hms } from '../../lib/game/rules/shared';
import { joinVoice } from '../../lib/game/online';
import {
  organizedLanterns,
  seatId,
  standardLobby,
} from '../../lib/game/storyteller/fixture';
import { newGame, newOnline, newPlayer, type Game } from '../../lib/game/types';
import { view, type GameView } from '../../lib/game/view';
import { buildFixture, type FixtureId } from '../../lib/staging/fixtures';
import { oracleApprovals } from '../../lib/staging/oracle-questions';
import { aiSettings, play } from '../ai-table';
import { night } from '../night-answer';

/** A staging fixture as the Storyteller sees it, or a seat, counting from 1. */
function tableView(fixture: FixtureId, seat?: number): GameView {
  const now = Date.now();
  const game = buildFixture(fixture, now);
  const actor = seat
    ? { id: game.players[seat - 1].id, host: false }
    : { id: 'host', host: true };
  return view(game, actor, 1, now);
}

/** The Storyteller's night with seat 1's task open and these seats sent. */
function nightView(
  script: Parameters<typeof night>[0],
  role: string,
  state: 'healthy' | 'feared',
  sent?: number,
): GameView {
  const { g, task } = night(
    script,
    role,
    script === 'horrorsPlus' ? 2 : 1,
    state,
  );
  if (sent)
    g.nightChoices = {
      [task.key]: { id: 'sent', target: g.players[sent - 1].id, target2: '' },
    };
  return view(g, { id: 'host', host: true }, 1, Date.now());
}

const host = { id: 'host', host: true };
/**
 * The end of a night in which seat 3 was attacked, with this role there. They
 * may be the target of an Executioner in seat 4.
 */
function dawnGame(role: string, target = false) {
  const { g } = night('horrorsPlus', 'tracker', 2);
  if (target) {
    const executioner = g.players[3];
    executioner.role = executioner.shown = 'executioner';
    executioner.charge = g.players[2].id;
  }
  const victim = g.players[2];
  victim.role = victim.shown = role;
  enqueueDeath(g, victim.id, 'Wraith', { by: 'wraith' });
  return g;
}
/**
 * The night is over but for its deaths: the Storyteller's view, and what the
 * server answers once the Haunt who dies with a Hunter is chosen.
 */
function dawnView(role: string, haunt?: number) {
  const g = dawnGame(role);
  g.done = tasks(g)
    .filter((t) => t.key !== 'deaths')
    .map((t) => t.key);
  const now = Date.now();
  const hunterHaunt = haunt ? g.players[haunt - 1].id : '';
  return {
    game: view(g, host, 1, now),
    picked: dawnPlan(
      g,
      { ...NO_CHOICES, picks: { [g.players[2].id]: { hunterHaunt } } },
      now,
    ),
  };
}
/**
 * The target of an Executioner dies: the night's end with the pick still
 * ahead, what the server answers once seat 5 is picked, and the same table by
 * day after a kill, with the pick on the page.
 */
function newTargetViews() {
  const now = Date.now();
  const atDawn = dawnGame('judge', true);
  atDawn.done = tasks(atDawn)
    .filter((t) => t.key !== 'deaths')
    .map((t) => t.key);
  const [, , , executioner, next] = atDawn.players;
  const picks = { [executioner.id]: { target: next.id } };
  const byDay = dawnGame('judge', true);
  byDay.phase = 'discussion';
  const [death] = byDay.hms!.deathQueue;
  death.ready = true;
  execute(
    byDay,
    host,
    { action: 'resolveDeath', death: death.id, spare: '' },
    now,
  );
  return {
    dawn: {
      game: view(atDawn, host, 1, now),
      picked: dawnPlan(atDawn, { ...NO_CHOICES, picks }, now),
    },
    day: view(byDay, host, 1, now),
  };
}
/** Tonight's deaths are next, and seat 1's task was put off until after. */
function putOffView(): GameView {
  const g = dawnGame('judge');
  execute(g, host, { action: 'nightDefer' }, Date.now());
  return view(g, host, 1, Date.now());
}

/** The app has worked through the night up to a feared Lamplighter, seat 1. */
function stoppedView(): GameView {
  const now = Date.now();
  const { g, task } = night('horrorsPlus', 'apothecary', 2, 'feared');
  const judge = tasks(g).find((t) => t.role === 'judge')!;
  g.done = tasks(g)
    .filter((t) => ![judge.key, task.key].includes(t.key))
    .map((t) => t.key);
  g.nightChoiceTasks = [judge, task];
  const [, a, , b] = g.players;
  g.nightChoices = {
    [judge.key]: { id: 'judge', target: a.id, target2: b.id },
    [task.key]: { id: 'sent', target: a.id, target2: '' },
  };
  playNight(g, now);
  return view(g, host, 1, now);
}

/** Every step of the longest first night, each task skipped in turn. */
function longNight(): GameView[] {
  const g = newGame('LONG', 'Host');
  g.script = 'celestialsPlus';
  g.sandbox = true;
  g.players = [
    'grimreaper',
    'solareclipse',
    'phobos',
    'blackhole',
    'stargazer',
    'astrologist',
    'astronaut',
    'prophet',
    'halo',
    'asterism',
    'quasar',
    'comet',
    'insomniac',
  ].map((role, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role,
    shown: role,
  }));
  g.phase = 'night';
  g.night = 1;
  g.nightChoiceTasks = [];
  const now = Date.now();
  const steps = [view(g, host, 1, now)];
  while (steps.at(-1)!.tasks.some((t) => !t.done)) {
    execute(g, host, { action: 'nightSkip' }, now);
    steps.push(view(g, host, steps.length + 1, now));
  }
  return steps;
}

/**
 * One table's messages, as Ana and as the Storyteller see them. Ana is the
 * Detective on night 1, and Bo the Monster with a Haunt. `ANSWER` is what Ana
 * is told of the two players they visit.
 */
function messageViews() {
  const { g } = night('horrorsPlus', 'detective', 1);
  const [ana, bo] = g.players;
  const monster = g.players.find((p) => p.role === 'monster')!;
  [ana.name, bo.name] = ['Ana', 'Bo'];
  monster.name = 'Maximilian of the Northern Gate';
  const role = (p: typeof ana) => messageCard('Your role', characterParts(p));
  const now = 1_800_000_000_000;
  const at = (minute: number) => now + minute * 60_000;
  tell(g, ana.id, 'Your character is Detective.', role(ana), at(0));
  tell(g, monster.id, 'Your character is Monster.', role(monster), at(0));
  deliverIntroduction(g, 'demoninfo', at(1));
  execute(
    g,
    { id: 'host', host: true },
    {
      action: 'night',
      task: tasks(g).find((t) => !t.done)!.key,
      target: bo.id,
      target2: monster.id,
      info: 'Yes',
    },
    at(2),
  );
  const chat = (from: string, to: string, text: string, minute: number) =>
    message(g, to, text, at(minute), 'chat', from);
  chat(ana.id, 'host', 'Can I pick the same two tonight?', 3);
  chat('host', ana.id, 'Yes, you can.', 4);
  chat(ana.id, 'host', 'Thank you!', 5);
  chat(ana.id, 'host', 'I’m locking them in now.', 6);
  // The Storyteller has read two of Ana's three, and Ana all of theirs.
  g.messageReads = { [ana.id]: { host: at(5), player: at(4) } };
  // A message saved before messages had cards.
  message(g, bo.id, 'Your ward is Ana. You visit them.', at(0));
  message(g, 'all', 'Day 1 begins.', at(0));
  message(g, 'all', 'Nobody died.', at(1));
  const seen = (id: string) => view(g, { id, host: id === 'host' }, 1, at(7));
  return {
    ana: seen(ana.id),
    bo: seen(bo.id),
    monster: seen(monster.id),
    teller: seen('host'),
  };
}

/**
 * A table the AI Storyteller runs with Online Play: its lobby before and
 * after the organizer (seat 1) asked who agrees to the reading of public
 * claims, and its day with and without that agreement. Seat 2 is Bo.
 */
function claimViews() {
  const name = (seat: number) =>
    ['', 'Ana', 'Bo', 'Maximilian of the Northern Gate'][seat] ?? 'P' + seat;
  const lobby = standardLobby(8, 1, name);
  lobby.online = newOnline();
  const seen = (g: Game, seat: number) =>
    view(g, { id: seatId(seat), host: false }, 1, Date.now());
  const unasked = [seen(lobby, 1), seen(lobby, 2)];
  lobby.online.listening = { agreed: [seatId(1), seatId(3)] };
  const day = organizedLanterns();
  day.players.forEach((p) => (p.name = name(p.seat)));
  day.phase = 'discussion';
  day.director = { policy: 'clue-utility-2', round: 'r' };
  day.day = 1;
  day.online = { ...newOnline(), listening: { agreed: [], closed: true } };
  const off = seen(day, 2);
  const agreed = day.players.map((p) => p.id);
  day.online.listening = { agreed, seats: agreed };
  return {
    organizer: unasked[0],
    unasked: unasked[1],
    organizerAsking: seen(lobby, 1),
    asked: seen(lobby, 2),
    dayOff: off,
    dayOn: seen(day, 2),
  };
}

/** A game the Jester won by dying at the execution, for each who looks. */
function jesterViews() {
  const g = buildFixture('day-review', Date.now());
  const jester = g.players[1];
  jester.name = 'Maximilian';
  jester.role = jester.shown = 'jester';
  const now = Date.now();
  const before = view(g, host, 1, now);
  execute(
    g,
    host,
    { action: 'execute', target: jester.id, resolve: true, override: true },
    now,
  );
  const seen = (id: string) => view(g, { id, host: false }, 2, now);
  return {
    before,
    teller: view(g, host, 2, now),
    jester: seen(jester.id),
    other: seen(g.players[0].id),
  };
}

/**
 * A Horrors Plus day: what a Judge can declare before and after their own
 * declared kill of P4, what the Storyteller is told of it and of the
 * Vigilante's, and the Storyteller's form to declare for a player.
 */
function declarationViews() {
  const g = newGame('CLAIMS', 'Host');
  g.script = 'horrorsPlus';
  g.players = [
    'vigilante',
    'judge',
    'magistrate',
    'doctor',
    'watchman',
    'monster',
  ].map((role, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role,
    shown: role,
  }));
  g.players[4].curse = 'vengeful';
  const now = Date.now();
  g.day = g.night = 1;
  g.phase = 'discussion';
  const judge = { id: g.players[1].id, host: false };
  const declare = (id: string) =>
    execute(
      g,
      { id, host: false },
      { action: 'vigilanteDeclare', target: g.players[3].id, confirm: true },
      now,
    );
  const before = view(g, judge, 1, now);
  const desk = declaredFor(structuredClone(g), now);
  declare(judge.id);
  declare(g.players[0].id);
  const lie = view(g, host, 2, now);
  execute(g, host, { action: 'ruleClaim' }, now);
  return {
    before,
    after: view(g, judge, 3, now),
    lie,
    real: view(g, host, 3, now),
    desk,
  };
}
/** The Storyteller's day once they have declared for P2, who is no Vigilante:
 * nothing waits and P2 cannot make that declaration again. */
function declaredFor(g: Game, now: number) {
  const [, judge, , doctor] = g.players;
  execute(
    g,
    host,
    {
      action: 'recordClaim',
      player: judge.id,
      role: 'vigilante',
      target: doctor.id,
    },
    now,
  );
  return view(g, host, 2, now);
}

/** The second night of a Horrors Plus table as the first seat, whose role or
 * curse is given, sees it. */
function secondNight(role: string, amnesiac = false) {
  const g = newGame('ONCE', 'Host');
  g.script = 'horrorsPlus';
  g.players = [role, 'hexer', 'judge', 'doctor', 'watchman', 'monster'].map(
    (id, i) => ({ ...newPlayer('P' + (i + 1), i + 1), role: id, shown: id }),
  );
  if (amnesiac) g.players[0].curse = 'amnesiac';
  g.night = g.day = 1;
  const now = Date.now();
  beginNight(g, now);
  const seat = (i: number) =>
    view(g, { id: g.players[i].id, host: false }, 1, now);
  return { first: seat(0), hexer: seat(1) };
}

/** A Celestials night as this role in seat 1 and the Storyteller see it,
 * with the choice the seat has sent. */
function celestialNight(
  role: string,
  choice?: Omit<NonNullable<Game['nightChoices']>[string], 'id' | 'target2'>,
  state: 'healthy' | 'feared' = 'healthy',
) {
  const { g, task } = night('celestialsPlus', role, 2, state);
  const now = Date.now();
  g.nightChoiceTasks = [task];
  g.nightChoiceDeadline = now + 60_000;
  const seat = view(g, { id: g.players[0].id, host: false }, 1, now);
  if (choice)
    g.nightChoices = { [task.key]: { id: 'sent', target2: '', ...choice } };
  g.nightChoiceDeadline = now - 1;
  return { seat, teller: view(g, host, 1, now) };
}
/** A Quasar's list at a full table on a feared night: the Storyteller's task
 * and, once settled, the Quasar's message. */
function quasarViews() {
  const { g, task } = night('celestialsPlus', 'quasar', 2, 'feared');
  g.nightChoices = {
    [task.key]: { id: 'sent', target: '', target2: '' },
  };
  const names = [
    'Maximilian of the Northern Gate',
    'Evangeline',
    'Bartholomew',
  ];
  while (g.players.length < 20)
    g.players.push({
      ...newPlayer(`P${g.players.length + 1}`, g.players.length + 1),
      role: 'polestar',
      shown: 'polestar',
    });
  g.players.forEach((p, i) => {
    p.name = names[i % 5] ? `${names[i % 5]} ${i + 1}` : p.name;
  });
  const s = hms(g);
  s.visits = g.players.slice(1, 13).map((p, i) => ({
    from: p.id,
    to: g.players[(i * 7 + 3) % 18].id,
    role: 'halo',
  }));
  s.visits.push({
    from: g.players[1].id,
    to: g.players[5].id,
    role: 'grimreaper',
  });
  const teller = view(g, host, 1, Date.now());
  const { answer } = teller.nightConfirmation!;
  execute(
    g,
    host,
    {
      action: 'night',
      task: task.key,
      choiceId: 'sent',
      invoke: 'yes',
      info: answerText(answer!, answer!.truths['']),
    },
    Date.now(),
  );
  const seat = (id: string) => view(g, { id, host: false }, 1, Date.now());
  return { teller, seat: seat(g.players[0].id), other: seat(g.players[1].id) };
}
/** An Oracle at a table of nine: the lobby and a later day, each with
 * questions to approve, and the night as the Oracle and their neighbor see it. */
function oracleViews() {
  const roles = [
    'oracle',
    'halo',
    'astronaut',
    'stargazer',
    'priest',
    'comet',
    'insomniac',
    'astrophage',
    'grimreaper',
  ];
  const g = newGame('ORACLE', 'Host');
  g.script = 'holyMoonStars';
  g.players = roles.map((id, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: id,
    shown: id,
  }));
  const now = Date.now();
  const teller = () => view(g, host, 1, now);
  const lobby = teller();
  for (const c of oracleApprovals(g)) execute(g, host, c, now);
  const approved = teller();
  g.night = 0;
  g.bluffs = ['asterism', 'celestial', 'polestar'];
  execute(g, host, { action: 'start', override: true, reason: 'testing' }, now);
  const seat = (i: number) =>
    view(g, { id: g.players[i].id, host: false }, 1, now);
  const night = seat(0);
  const other = seat(1);
  // The fourth night comes next, with nobody named yet.
  g.phase = 'dayReview';
  g.night = g.day = 3;
  g.nightChoiceTasks = [];
  execute(g, host, { action: 'noExecution' }, now);
  return { lobby, approved, night, other, day: teller() };
}
/** A player's phone before and after a dawn that tells of one death and of two
 * Comets, one of whom visited the player who died. */
function cometViews() {
  const { g } = night('celestialsPlus', 'halo', 2);
  const [, dead, other] = g.players;
  dead.name = 'Maximilian of the Northern Gate';
  const look = () =>
    view(g, { id: g.players[0].id, host: false }, 1, Date.now());
  const before = look();
  dead.alive = dead.publicAlive = false;
  g.phase = 'discovery';
  g.day = 2;
  g.dawnAnnouncement = {
    id: 'dawn',
    night: 2,
    names: [dead.name],
    playerIds: [dead.id],
    comets: [
      { player: dead.id, name: dead.name, alignment: 'evil' },
      { player: other.id, name: other.name, alignment: 'neutral' },
    ],
  };
  return { night: before, day: look() };
}
/** A Dreameater in seat 1 among thirteen players: before they choose, with ten
 * guesses sent, of which the first four are right, and the Storyteller's task
 * for those. */
function dreameaterViews() {
  const { g, task } = night('celestialsPlus', 'dreameater', 2);
  g.players[1].name = 'Maximilian of the Northern Gate';
  while (g.players.length < 13)
    g.players.push({
      ...newPlayer(`P${g.players.length + 1}`, g.players.length + 1),
      role: 'polestar',
      shown: 'polestar',
    });
  const now = Date.now();
  g.nightChoiceTasks = [task];
  g.nightChoiceDeadline = now + 60_000;
  const seat = () => view(g, { id: g.players[0].id, host: false }, 1, now);
  const open = seat();
  const guesses = g.players
    .filter((p) => p.alive && p.role !== 'dreameater')
    .slice(0, 10)
    .map((p, i) => ({ player: p.id, role: i < 4 ? p.role : 'priest' }));
  g.nightChoices = {
    [task.key]: { id: 'sent', target: '', target2: '', guesses },
  };
  const sent = seat();
  g.nightChoiceDeadline = now - 1;
  return { open, sent, teller: view(g, host, 1, now) };
}
/** A Shinigami in seat 1 with two players back from the dead. */
function shinigamiView() {
  const { g, task } = night('celestialsPlus', 'grimreaper', 2);
  const now = Date.now();
  hms(g).revived = [2, 4].map((i) => ({ player: g.players[i].id, by: '' }));
  g.nightChoiceTasks = [task];
  g.nightChoiceDeadline = now + 60_000;
  return view(g, { id: g.players[0].id, host: false }, 1, now);
}
/** A Loki in seat 1: on the first day, with nobody dead, and on the night they
 * choose, with four players dead. */
function lokiViews() {
  const { g, task } = night('celestialsPlus', 'loki', 3);
  const now = Date.now();
  g.players[1].name = 'Maximilian of the Northern Gate';
  g.nightChoiceTasks = [task];
  g.nightChoiceDeadline = now + 60_000;
  const seat = () => view(g, { id: g.players[0].id, host: false }, 1, now);
  const alive = g.players.map((p) => p.alive);
  for (const p of g.players) p.alive = p.publicAlive = true;
  const start = seat();
  g.players.forEach((p, i) => {
    p.alive = p.publicAlive = alive[i] && i !== 1 && i !== 2;
  });
  hms(g).nightStartDead = g.players.filter((p) => !p.alive).map((p) => p.id);
  return { start, night: seat() };
}
/** A Vayu in seat 1: while the others choose, once they know who is coming,
 * and once they have sent two of their three visitors on. */
function vayuViews() {
  const { g, task } = night('celestialsPlus', 'vayu', 2);
  const [me, long, ...rest] = g.players;
  const now = Date.now();
  long.name = 'Maximilian of the Northern Gate';
  delete hms(g).vayu;
  g.nightChoiceTasks = [task];
  g.nightChoiceDeadline = now + 60_000;
  const seat = () => view(g, { id: me.id, host: false }, 1, now);
  const waiting = seat();
  const living = rest.filter((p) => p.alive);
  const visitors = [long, living[0], living[1]].map((p) => p.id);
  hms(g).vayu = { [me.id]: { night: g.night, visitors } };
  const open = seat();
  g.nightChoices = {
    [task.key]: {
      id: 'sent',
      target: '',
      target2: '',
      sends: visitors
        .slice(0, 2)
        .map((visitor) => ({ visitor, to: living[2].id })),
    },
  };
  const sent = seat();
  g.nightChoiceDeadline = now - 1;
  return { waiting, open, sent, teller: view(g, host, 1, now) };
}
/** A Wukong in seat 1 who holds five abilities: choosing, once they have sent a
 * visit with an ability beside it, their page by day, and the Storyteller's. */
function wukongViews() {
  const { g, task } = night('celestialsPlus', 'wukong', 3);
  const [me, long, ...rest] = g.players;
  const now = Date.now();
  long.name = 'Maximilian of the Northern Gate';
  const dead = rest.find((p) => p.role === 'halo') ?? rest[0];
  Object.assign(dead, { alive: false, publicAlive: false });
  me.extraLife = 2;
  hms(g).nightStartDead = [dead.id];
  const held = ['priest', 'dreameater', 'grimreaper', 'solareclipse'];
  hms(g).wukong = {
    [me.id]: {
      held: [
        ...held.map((role) => ({ role, night: 1 })),
        { role: 'comet', night: 1, used: true },
        { role: 'polestar', night: 2, hollow: true },
      ],
      hollowLives: 1,
      list: {
        roles: g.players
          .slice(1)
          .map((p, i) => ({ player: p.id, role: i % 3 ? p.role : 'oracle' })),
        right: false,
      },
    },
  };
  g.nightChoiceTasks = [task];
  g.nightChoiceDeadline = now + 60_000;
  const seat = () => view(g, { id: me.id, host: false }, 1, now);
  const open = seat();
  g.nightChoices = {
    [task.key]: {
      id: 'sent',
      target: long.id,
      target2: '',
      use: { role: 'priest', target: dead.id },
    },
  };
  const sent = seat();
  g.nightChoiceDeadline = now - 1;
  return { open, sent, dead: dead.name, teller: view(g, host, 1, now) };
}
/** A Red Tulip in seat 1 whom the Horror killed by day, with every curse in
 * play: that day and the night after it before they have chosen, and once they
 * have. */
function redTulipViews() {
  const { g } = night('celestialsPlus', 'halo', 2);
  for (const [i, curse] of (
    ['drunk', 'vengeful', 'sinful', 'fractured', 'amnesiac'] as const
  ).entries()) {
    const p = g.players[i + 1];
    p.role = p.shown = 'astronaut';
    p.curse = curse;
  }
  const now = Date.now();
  const [tulip] = g.players;
  tulip.role = tulip.shown = 'redtulip';
  g.phase = 'discovery';
  g.day = 2;
  enqueueDeath(g, tulip.id, 'reaped', { by: 'grimreaper', ready: true });
  execute(
    g,
    host,
    { action: 'resolveDeath', death: g.hms!.deathQueue[0].id },
    now,
  );
  const seat = () => view(g, { id: tulip.id, host: false }, 1, now);
  const byDay = seat();
  g.phase = 'night';
  const atNight = seat();
  execute(
    g,
    { id: tulip.id, host: false },
    { action: 'redTulip', curse: 'drunk' },
    now,
  );
  return { night: atNight, day: byDay, after: seat() };
}
/** The Storyteller's lobby and second night at a table where seat 1, Sunlight,
 * is Drunk and seat 2, a Priest, is Sinful. */
function curseWarningViews() {
  const now = Date.now();
  const put = (g: Game) => {
    for (const [i, role, curse] of [
      [0, 'polestar', 'drunk'],
      [1, 'priest', 'sinful'],
    ] as const)
      Object.assign(g.players[i], { role, shown: role, curse });
    return view(g, host, 1, now);
  };
  const lobby = newGame('WARN', 'Host');
  lobby.script = 'celestialsPlus';
  lobby.players = Array.from({ length: 9 }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return {
    lobby: put(lobby),
    night: put(night('celestialsPlus', 'halo', 2).g),
  };
}
const NAMED = ['halo', 'comet', 'priest'].map((role) => ({ player: '', role }));

const tables = () => ({
  celestials: {
    prophet: celestialNight('prophet', { target: '', guesses: NAMED }),
    drunkProphet: celestialNight(
      'prophet',
      { target: '', guesses: NAMED },
      'feared',
    ),
    quasar: quasarViews(),
    oracle: oracleViews(),
    comet: cometViews(),
    dreameater: dreameaterViews(),
    shinigami: shinigamiView(),
    redTulip: redTulipViews(),
    curseWarnings: curseWarningViews(),
    loki: lokiViews(),
    vayu: vayuViews(),
    wukong: wukongViews(),
  },
  jester: jesterViews(),
  exorcist: secondNight('exorcist'),
  amnesiacExorcist: secondNight('exorcist', true).first,
  amnesiacDoctor: secondNight('doctor', true).first,
  declarations: declarationViews(),
  claims: claimViews(),
  voice: voiceViews(),
  messages: messageViews(),
  /** The Storyteller's lobby. */
  lobby: tableView('lobby'),
  /** Player 1 on the second night. */
  secondNight: tableView('night-2-no-rite', 1),
  /** The Storyteller's night, with one player's task open. */
  nights: {
    apothecary: nightView('horrorsPlus', 'apothecary', 'feared', 3),
    tracker: nightView('horrorsPlus', 'tracker', 'feared', 3),
    constellation: nightView('celestialsPlus', 'asterism', 'healthy'),
    putOff: putOffView(),
    stopped: stoppedView(),
  },
  /** A night of fourteen tasks, one view for each step. */
  longNight: longNight(),
  /** The end of the night, with a death to announce. */
  dawns: {
    judge: dawnView('judge'),
    hunter: dawnView('hunter', 5),
    target: newTargetViews().dawn,
  },
  /** By day, an Executioner's target was killed. */
  newTarget: newTargetViews().day,
});

/**
 * Discovery at an Online Play table of six. Everyone but player 6 is in the
 * Village Square's voice, and player 2 has a house with player 3 in it.
 */
function voiceGame() {
  const g = buildFixture('discovery', Date.now(), { code: 'VOICE' });
  g.online = newOnline();
  g.players = g.players.slice(0, 6);
  const names = ['Ada', 'Ben', 'Cleopatra Featherstonehaugh', 'Dev', 'Eve'];
  g.players.forEach((p, i) => (p.name = names[i] ?? 'Finn'));
  const seat = (n: number) =>
    n ? { id: g.players[n - 1].id, host: false } : host;
  const session = (n: number) => ({ session: 's' + n });
  const act = (n: number, command: Record<string, unknown>) =>
    execute(
      g,
      seat(n),
      {
        transcript: g.online!.transcript,
        ...command,
        comms: session(n),
      } as never,
      Date.now(),
    );
  const join = (n: number, channel: string) =>
    joinVoice(g, seat(n), channel, session(n));
  const see = (n: number) => view(g, seat(n), 1, Date.now());
  return { g, act, join, see };
}
function voiceViews() {
  const t = voiceGame();
  const lobby = structuredClone(t.g);
  lobby.phase = 'lobby';
  t.act(2, { action: 'enterOwnHouse' });
  t.act(2, { action: 'lockHouse', locked: false });
  const house = t.g.online!.houses.find((h) => h.owner === t.g.players[1].id)!;
  t.act(3, { action: 'enterHouse', house: house.id });
  const before = t.see(1);
  for (const n of [1, 4, 5, 0]) t.join(n, 'square');
  for (const n of [2, 3]) t.join(n, 'house:' + house.id);
  const views = {
    /** Player 1, before anybody was in voice. */
    before,
    square: t.see(1),
    house: t.see(2),
    teller: t.see(0),
  };
  t.act(0, { action: 'muteVoice', player: t.g.players[0].id });
  const muted = { player: t.see(1), teller: t.see(0) };
  t.join(0, 'broadcast');
  const cast = { player: t.see(4), outsider: t.see(6), teller: t.see(0) };
  t.g.phase = 'night';
  return {
    ...views,
    muted,
    cast,
    night: t.see(4),
    lobbyTeller: view(lobby, host, 1, Date.now()),
  };
}

/** The whole log of an AI game of five CPU players. */
function aiGame() {
  const { match, events } = play(aiSettings('horrors', 5, 'shown'));
  return logOf(match, events, {
    id: 147,
    place: 1,
    of: 2,
    speeds: [8],
    realMs: 300_000,
    app: 'test',
    policy: 'test',
    bots: 1,
  });
}

declare module 'vitest' {
  interface ProvidedContext {
    tables: ReturnType<typeof tables>;
    aiGame: ReturnType<typeof aiGame>;
  }
}

export default function setup(project: TestProject) {
  project.provide('tables', tables());
  project.provide('aiGame', aiGame());
}
