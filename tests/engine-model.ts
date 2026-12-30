// Generated games against the rules engine. fast-check makes up a table (its
// script, size, role set and settings) and a list of moves; the model plays
// them from the lobby to a game end the way the table object does, and after
// every command checks what must always hold (`Table.check`).
//
// A move is some steps of the game's natural course (`Table.step`: deal,
// night choices, night tasks, deaths, votes) and then one intrusion: a
// control used at random, a chat, a note, a rewind, a jump of the clock or a
// malformed command. Everything a move does follows from its own numbers, so
// the same seed always plays the same games and fast-check can shrink a
// failure to the few moves that cause it.
//
// engine-model.test.ts runs a few games per script in the fast tier;
// `npm run test:model` runs as many as asked and replays a failure
// (docs/testing.md).
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import * as engine from '../lib/game/engine.ts';
import * as views from '../lib/game/view.ts';
import { UserError } from '../lib/http/response.ts';
import { normalizeCommand } from '../lib/game/socket-protocol.ts';
import { CONFIDENCES } from '../lib/game/notebook.ts';
import { randomRoleSet } from '../lib/game/random-role-set.ts';
import { waitingClaims } from '../lib/game/rules/shared.ts';
import { isOnlineAction } from '../lib/game/online.ts';
import {
  ownCurses,
  maxPlayers,
  minPlayers,
  newGame,
  newOnline,
  newPlayer,
  scriptRoles,
  setupCounts,
  SCRIPTS,
  type Actor,
  type Command,
  type Field,
  type Game,
  type Player,
  type RoleScript,
} from '../lib/game/types.ts';
import { riteSetupIssues } from '../lib/rite/engine.ts';
import { fixedIds } from './fixed-ids.ts';
import type { DawnChoices } from '../lib/game/dawn-plan.ts';
import { dawnPlan } from '../lib/game/engine/announce.ts';
import { executeAtTable, playNight } from '../lib/game/engine/night-run.ts';
import { someGuesses } from './guesses.ts';
import { settledIn } from './night-answer.ts';
import {
  allowed,
  diff,
  NOW,
  onOtherSide,
  owns,
  strings,
  token,
  TOKEN,
  type Secret,
} from './leak-checks.ts';
import { chosenPicks, seeded } from './setup-picks.ts';
import { oracleApprovals } from '../lib/staging/oracle-questions.ts';

/** The engine as the model calls it; a test can plant a fault in it. */
export type Engine = Pick<typeof engine, 'execute' | 'tick'> &
  Pick<typeof views, 'view'>;
// The app finishes the night's tasks that need no decision after every
// command and whenever a timer fires, as the table does.
const REAL: Engine = {
  execute: (g, actor, command, now) => {
    const summary = executeAtTable(g, actor, command, now);
    playNight(g, now);
    return summary;
  },
  tick: (g, now) => {
    const ticked = engine.tick(g, now);
    return playNight(g, now) || ticked;
  },
  view: views.view,
};

export type Setup = {
  players: number;
  /** Draws the role set and every choice of the natural course. */
  seed: number;
  /** Online Play and the Night Rite are on. */
  online: boolean;
  rite: boolean;
};
export type Move = {
  steps: number;
  kind: keyof typeof INTRUSIONS;
  seed: number;
};

const HOST: Actor = { id: 'host', host: true };
/** The natural course ends every game well before this many steps. */
const LONGEST = 1500;
/** After this night the Storyteller announces the winner. */
const LAST_NIGHT = 5;

type Random = () => number;
const one = <T>(random: Random, list: readonly T[]): T =>
  list[Math.floor(random() * list.length)];

/** The game without its rewind points, which hold a copy of it each. */
const fingerprint = (g: Game) =>
  JSON.stringify({ ...g, history: g.history.length });

const stackOf = (error: unknown) =>
  String(error instanceof Error ? error.stack : error)
    .split('\n')
    .slice(0, 6)
    .join('\n');

/** One table: the game as committed, its version and what was sent to it. */
class Table {
  g: Game;
  version = 1;
  now = NOW;
  private readonly sent: string[] = [];
  private readonly engine: Engine;
  private readonly script: RoleScript;
  private readonly setup: Setup;
  /** Draws the natural course. */
  private readonly random: Random;
  /** How the present game ended, while it is ended. */
  private end: { at?: number; winner: string } | null = null;

  constructor(script: RoleScript, setup: Setup, planted: Partial<Engine>) {
    this.engine = { ...REAL, ...planted };
    this.script = script;
    this.setup = setup;
    this.random = seeded(setup.seed);
    this.g = newGame('MODEL', 'Storyteller');
    this.g.script = script;
    if (setup.online) this.g.online = newOnline();
    this.g.players = Array.from({ length: setup.players }, (_, i) =>
      // The last to join picks a seat; the others already have.
      newPlayer(`P${i + 1}`, i + 1 < setup.players ? i + 1 : 0),
    );
  }

  name(actor: Actor) {
    if (actor.host) return 'Storyteller';
    const p = this.g.players.find((q) => q.id === actor.id);
    return p ? `${p.name} (seat ${p.seat})` : 'Somebody with no seat';
  }

  /** What was sent to the table, with its players by name. */
  story() {
    return this.sent
      .map((line) =>
        this.g.players.reduce((text, p) => text.replaceAll(p.id, p.name), line),
      )
      .map((line) => (line.length > 600 ? `${line.slice(0, 600)}…` : line));
  }

  // ---- The table's side (lib/game/table-object/actions.ts) ---------------

  /** The game to work on. Rewind points are never edited, so they are shared. */
  private copy(): Game {
    const { history, ...rest } = this.g;
    return { ...structuredClone(rest), history: [...history] };
  }

  /**
   * Brings the clock's own changes in, as every command does first. Returns a
   * copy of the game as it is then.
   */
  private tick(): Game {
    const g = this.copy();
    if (!this.engine.tick(g, this.now)) return g;
    this.commit(g, 'tick');
    return this.copy();
  }

  private commit(g: Game, action: string) {
    this.g = g;
    this.version++;
    this.check(action);
  }

  /** Moves the clock on and lets the table's timer fire. */
  wait(seconds: number) {
    this.now += seconds * 1000;
    this.sent.push(`The clock moves on ${seconds} seconds.`);
    this.tick();
  }

  /**
   * Sends one command. Returns whether the table took it. The table works on
   * a copy and keeps it only when the command succeeds, so a refusal must
   * leave the committed game as it was.
   */
  send(actor: Actor, raw: unknown): boolean {
    this.now += 1000;
    this.sent.push(`${this.name(actor)}: ${JSON.stringify(raw)}`);
    const g = this.tick();
    const before = fingerprint(this.g);
    let command: Command;
    try {
      command = normalizeCommand(structuredClone(raw));
      // The table states who is connected, never the client.
      delete command.comms;
      if (isOnlineAction(command.action))
        command.comms = { session: `session-${actor.id}` };
      this.engine.execute(g, actor, command, this.now);
    } catch (error) {
      if (!(error instanceof UserError))
        throw new Error(
          `A command failed with something else than a user error.\n${stackOf(error)}`,
          { cause: error },
        );
      this.sent[this.sent.length - 1] += ` refused: ${error.message}`;
      assert.ok(
        fingerprint(this.g) === before,
        'A refused command changed the game.',
      );
      return false;
    }
    this.commit(g, command.action);
    return true;
  }

  // ---- What must always hold ----------------------------------------------

  private check(action: string) {
    const { g } = this;
    const seats = g.players.map((p) => p.seat).filter((seat) => seat > 0);
    assert.equal(
      new Set(seats).size,
      seats.length,
      `Two players share a seat: ${seats.join(', ')}.`,
    );
    this.checkEnd(action);
    this.checkViews();
  }

  // A game ends once. Afterwards its time stands, and its winner until the
  // Storyteller announces another. Only the Storyteller's undo, rewind or
  // change of phase, or a return to the lobby, takes the end back.
  private checkEnd(action: string) {
    const { g, end } = this;
    this.end =
      g.phase === 'ended' ? { at: g.gameEndedAt, winner: g.winner } : null;
    if (
      !end ||
      ['undo', 'rewind', 'overridePhase', 'returnLobby'].includes(action)
    )
      return;
    assert.ok(this.end, `The game went on after its end (${action}).`);
    assert.equal(this.end.at, end.at, 'The game ended a second time.');
    if (action !== 'end')
      assert.equal(this.end.winner, end.winner, 'The winner changed.');
  }

  // Every view renders and carries the table's version. No player's view
  // holds a planted secret of somebody else, and none changes when everybody
  // else has a role of the other side and other night choices, outside what
  // ALLOWED_REVEALS lists.
  private checkViews() {
    const { g, version, now } = this;
    const { view } = this.engine;
    assert.equal(view(g, HOST, version, now).version, version);
    const changed = new Map<string, Player>(
      g.players.map((p) => [p.id, onOtherSide(g, p) ?? p]),
    );
    const choices = Object.fromEntries(
      Object.entries(g.nightChoices ?? {}).map(([key, c]) => [
        key,
        { ...c, target: c.target2 ?? '', target2: c.target, pass: !c.pass },
      ]),
    );
    const ownerOf = new Map(
      (g.nightChoiceTasks ?? []).map((t) => [t.key, t.player]),
    );
    // After the end the recap reveals the roles, so it is left out here.
    const render = (game: Game, actor: Actor) => {
      const seen = view(game, actor, version, now);
      assert.equal(seen.version, version);
      const present = seen.recaps.findIndex(
        (r) => r.started === g.gameStartedAt,
      );
      assert.ok(
        present < 0 || g.phase === 'ended' || g.phase === 'lobby',
        'A running game already shows its recap.',
      );
      return JSON.stringify(
        g.phase === 'ended'
          ? { ...seen, recaps: seen.recaps.slice(0, -1) }
          : seen,
      );
    };
    for (const viewer of g.players) {
      const actor = { id: viewer.id, host: false };
      const seen = render(g, actor);
      if ([...seen.matchAll(TOKEN)].some(([, , owner]) => !owns(actor, owner)))
        this.checkSecrets(actor, JSON.parse(seen));
      const other: Game = {
        ...g,
        players: g.players.map((p) =>
          p.id === viewer.id ? p : changed.get(p.id)!,
        ),
        nightChoices: g.nightChoices && {
          ...choices,
          ...Object.fromEntries(
            Object.entries(g.nightChoices).filter(
              ([key]) => ownerOf.get(key) === viewer.id,
            ),
          ),
        },
      };
      const then = render(other, actor);
      if (seen === then) continue;
      const paths: string[][] = [];
      diff(JSON.parse(seen), JSON.parse(then), [], paths);
      for (const path of paths)
        assert.ok(
          g.players.some(
            (p) =>
              p.id !== viewer.id &&
              allowed(
                'role',
                path,
                [g, other].map((game) => ({
                  g: game,
                  viewer: actor,
                  owner: p.id,
                })),
              ),
          ),
          `${this.name(actor)} learns another player’s role, alignment or night choice at ${path.join('.')}.`,
        );
    }
  }

  private checkSecrets(viewer: Actor, seen: Record<string, unknown>) {
    const { g } = this;
    for (const [path, text] of strings(seen))
      for (const [, secret, owner] of text.matchAll(TOKEN)) {
        if (
          owns(viewer, owner) ||
          allowed(secret as Secret, path, [{ g, viewer, owner }])
        )
          continue;
        // A finished game's recap tells everything that was written in it,
        // also from the next game's lobby. The Storyteller's reminders stay
        // with the Storyteller.
        if (path[0] === 'recaps' && secret !== 'storytellerNote') continue;
        assert.fail(
          `${this.name(viewer)} sees the ${secret} of ${this.name({ id: owner, host: owner === 'host' })} at ${path.join('.')}.`,
        );
      }
  }

  // ---- The natural course -------------------------------------------------

  /** Takes the game one step on, or fails when nothing can. */
  step() {
    const { version } = this;
    const { phase } = this.g;
    if (phase === 'ended') return;
    const moved =
      this.g.night > LAST_NIGHT
        ? this.send(HOST, { action: 'end', winner: 'evil' })
        : phase === 'lobby'
          ? this.lobby()
          : phase === 'night'
            ? this.night()
            : this.day();
    // The clock moves the game on too, so a command can come too late.
    assert.ok(
      moved || this.version > version,
      `Nothing the Storyteller can do moves the ${phase} on.`,
    );
  }

  /** Plays on until the game ends. */
  finish() {
    for (let i = 0; i < LONGEST && this.g.phase !== 'ended'; i++) this.step();
    assert.ok(this.g.phase === 'ended', 'The game never comes to an end.');
  }

  private look(actor: Actor) {
    return this.engine.view(this.g, actor, this.version, this.now);
  }

  private lobby(): boolean {
    const { g } = this;
    const waiting = g.players.find((p) => !p.seat);
    if (waiting) {
      const taken = g.players.map((p) => p.seat);
      const seat = g.players.findIndex((_, i) => !taken.includes(i + 1)) + 1;
      return this.send(
        { id: waiting.id, host: false },
        { action: 'claimSeat', seat },
      );
    }
    if ((this.setup.rite && !g.rite) || riteSetupIssues(g).length)
      return this.vigils();
    // A script changed to one for more players has no roles for this table.
    if (g.players.length < minPlayers(g.script))
      return this.send(HOST, { action: 'setScript', script: this.script });
    const roles = g.roleSet?.roles ?? [];
    if (roles.length !== g.players.length) return this.draw();
    const open = g.players.find((p) => !roles.includes(p.role));
    if (open)
      return this.send(HOST, {
        action: 'assignRole',
        player: open.id,
        role: roles.find((id) => !g.players.some((p) => p.role === id)),
      });
    const picks = chosenPicks(g);
    if (oracleApprovals(g).length) {
      this.send(HOST, { ...picks, action: 'saveSetup' });
      if (this.questions()) return true;
    }
    return (
      this.send(HOST, { ...picks, action: 'start' }) ||
      // Changed counts or an edited seat no longer fit: draw again.
      (this.send(HOST, { action: 'resetRoleDistribution' }) && this.draw())
    );
  }

  /**
   * Turns the Night Rite on with newly shuffled teams, for the two puzzles
   * that come from the bank. The others are made up on the spot, which takes
   * longer than the rest of the game.
   */
  private vigils(): boolean {
    const timed = this.setup.seed % 2 === 0;
    return this.send(HOST, {
      action: 'configureRite',
      config: { enabled: true, timed, patterns: ['board', 'lab'] },
      redeal: true,
    });
  }

  /** Saves a random role set for the table, as Randomize does. */
  private draw(): boolean {
    const { g } = this;
    const set = (['script', 'standard'] as const)
      .map((counts) => {
        if (counts === 'standard' && g.roleDistribution)
          this.send(HOST, { action: 'resetRoleDistribution' });
        const wanted = setupCounts(this.g);
        return (
          wanted &&
          randomRoleSet({
            script: this.g.script,
            players: this.g.players.length,
            counts: wanted,
            cursed: ownCurses(this.g),
            random: this.random,
          })
        );
      })
      .find(Boolean);
    return !!set && this.send(HOST, { action: 'setRoleSet', ...set });
  }

  private night(): boolean {
    const { g } = this;
    // Most players answer; the Storyteller decides for the others.
    for (const p of g.players) {
      const actor = { id: p.id, host: false };
      const choice = this.look(actor).nightChoice;
      if (choice && !choice.choice && this.random() < 0.8)
        if (this.choose(actor, this.random)) return true;
    }
    // A night on pause waits until the Storyteller lets it go on.
    if (g.nightChoicePausedAt !== undefined && this.use(HOST, ['resume']))
      return true;
    const { nightChoiceDeadline } = this.look(HOST);
    const wait = (nightChoiceDeadline ?? 0) - this.now;
    if (wait > 0) {
      this.wait(Math.ceil(wait / 1000));
      return true;
    }
    return (
      this.use(HOST, ['bodyguardAccept', 'bodyguardDecline', 'resolveDeath']) ||
      (this.random() < 0.7 && this.announce()) ||
      this.use(HOST, ['night']) ||
      this.use(HOST, ['nightSkip']) ||
      this.use(HOST, ['newTarget']) ||
      this.use(HOST, ['dawn']) ||
      (this.g.rite?.status === 'open' &&
        this.send(HOST, { action: 'riteForce' }) &&
        this.use(HOST, ['dawn']))
    );
  }

  /**
   * Ends the night with one command once only its deaths are left, now and
   * then with a death more or less, and with every answer they ask for.
   */
  private announce(): boolean {
    const { g, random, now } = this;
    const living = g.players.filter((p) => p.alive && !p.departed);
    const someone = () =>
      random() < 0.3 ? living.slice(Math.floor(random() * living.length)) : [];
    const choices: DawnChoices = {
      kill: someone()
        .slice(0, 1)
        .map((p) => p.id),
      spare: someone()
        .slice(0, 1)
        .map((p) => p.id),
      picks: {},
    };
    for (let i = 0; i < 20; i++) {
      const plan = dawnPlan(g, choices, now);
      if (!plan) return false;
      const target = plan.targets?.find((t) => !t.ask.value);
      const open =
        plan.events.find((e) => e.missing) ??
        (target && { player: target.player, asks: [target.ask] });
      if (!open)
        return this.send(HOST, {
          action: 'announceDawn',
          night: g.night,
          deaths: plan.announced,
          ...choices,
        });
      const ask = open.asks.find((f) => f.required && !f.value)!;
      (choices.picks[open.player] ??= {})[ask.key] = one(
        random,
        ask.options!,
      ).value;
    }
    assert.fail('The dawn asks for more and more answers.');
  }

  private day(): boolean {
    const { g, random } = this;
    if (this.use(HOST, ['bodyguardAccept', 'bodyguardDecline', 'resolveDeath']))
      return true;
    if (g.phase === 'nomination' && g.nominees.length < 2 && random() < 0.8) {
      const by = g.players.filter(
        (p) => p.alive && !p.departed && !g.nominators.includes(p.id),
      );
      const target = g.players.filter(
        (p) => p.alive && !p.departed && !g.nominees.includes(p.id),
      );
      if (by.length && target.length)
        return this.send(
          { id: one(random, by).id, host: false },
          { action: 'nominate', target: one(random, target).id },
        );
    }
    if (g.phase === 'voting' && g.active) {
      const voter = engine
        .eligibleVoters(g)
        .find((p) => !Object.hasOwn(g.active!.votes, p.id));
      const yes = Object.values(g.active.votes).filter(Boolean).length;
      if (voter && yes < g.active.threshold)
        return this.send(
          { id: voter.id, host: false },
          { action: 'vote', yes: random() < 0.7, ballot: g.active.id },
        );
    }
    return (
      // Nothing goes on while a declaration waits.
      this.use(HOST, ['ruleClaim']) ||
      (random() < 0.5 && this.use(HOST, ['newTarget'])) ||
      this.announceWinner() ||
      this.questions() ||
      this.use(HOST, ['finishDay']) ||
      this.rule() ||
      this.use(HOST, ['advance']) ||
      // Vigils that no longer fit their settings have to be placed before the
      // Rite opens.
      (riteSetupIssues(g).length > 0 && this.vigils())
    );
  }

  /** An Oracle's questions wait for the Storyteller before the night. */
  private questions(): boolean {
    const [next] = oracleApprovals(this.g);
    return (
      !!next && !!this.look(HOST).oracleSheets?.length && this.send(HOST, next)
    );
  }

  /** Once a side has won by the rules, the Storyteller says so. */
  private announceWinner(): boolean {
    const { ruling, rulesWinner } = this.look(HOST);
    return (
      !!ruling?.ruled &&
      !!rulesWinner &&
      this.send(HOST, { action: 'end', winner: rulesWinner.toLowerCase() })
    );
  }

  /** The Storyteller's ruling: now and then they spare the leader, and an
   * execution comes with every pick it asks for. */
  private rule(): boolean {
    const { random } = this;
    const form = this.look(HOST).ruling?.executions.find(
      (e) => e.player === this.look(HOST).ruling!.leader,
    );
    if (!form || random() < 0.2) return this.use(HOST, ['noExecution']);
    return this.send(HOST, {
      ...suggested(form.fields, random),
      ...(form.guardian && { guardian: random() < 0.5 }),
      action: 'execute',
      target: form.player,
      resolve: true,
    });
  }

  /**
   * Uses the first of these controls the viewer has, with the values the form
   * suggests. When they are refused, fills the empty lists and tries each
   * option of the first, as one does after reading the error.
   */
  private use(actor: Actor, actions: string[]): boolean {
    const list = this.look(actor).controls.filter((c) =>
      actions.includes(c.action),
    );
    if (!list.length) return false;
    const control = one(this.random, list);
    const { action, fields } = control;
    const choiceId = this.look(actor).nightConfirmation?.choice?.id;
    const extra = {
      action,
      ...(action === 'night' && {
        choiceId: choiceId ?? '',
        poisonAcknowledged: true,
      }),
    };
    // A player whose ability fails has to be told something.
    const answered = (values: Record<string, unknown>) =>
      action === 'night' ? settledIn(this.look(actor), values) : values;
    if (this.send(actor, answered({ ...suggested(fields), ...extra })))
      return true;
    const empty = fields.find((f) => !f.value && f.options?.length);
    const filled = answered({ ...suggested(fields, this.random), ...extra });
    return empty
      ? empty
          .options!.filter((o) => o.value && !o.disabled)
          .some((o) => this.send(actor, { ...filled, [empty.key]: o.value }))
      : this.send(actor, filled);
  }

  /** Sends a player's night choice: eligible players, or a pass. */
  choose(actor: Actor, random: Random): boolean {
    const choice = this.look(actor).nightChoice;
    if (!choice) return false;
    const targets = choice.options
      .filter((o) => o.eligible)
      .map((o) => o.id)
      .sort(() => random() - 0.5)
      .slice(0, choice.count);
    const least = choice.min ?? choice.count;
    const guesses = someGuesses(choice, random);
    return this.send(actor, {
      action: 'nightChoice',
      task: choice.task,
      round: choice.round,
      target: targets[0] ?? '',
      target2: targets[1] ?? '',
      target3: targets[2] ?? '',
      ...(choice.pick && { pick: one(random, choice.pick.options)?.value }),
      ...(choice.text && { text: token('nightChoice', actor.id) }),
      ...(guesses && { guesses }),
      ...(((choice.guesses && !guesses) ||
        targets.length < least ||
        (choice.optional && random() < 0.3)) && { pass: true }),
    });
  }

  // ---- Intrusions ----------------------------------------------------------

  someone(random: Random): Actor {
    return { id: one(random, this.g.players).id, host: false };
  }

  /** Uses one of the viewer's controls with values of its own. */
  meddle(actor: Actor, random: Random) {
    const list = this.look(actor).controls;
    // The many `edit` and `assignRole` controls count as one each.
    const action = one(random, [...new Set(list.map((c) => c.action))]);
    if (!action) return;
    const { fields } = one(
      random,
      list.filter((c) => c.action === action),
    );
    this.send(actor, {
      ...Object.fromEntries(
        fields.map((f) => [f.key, this.value(actor, action, f, random)]),
      ),
      action,
    });
  }

  private value(actor: Actor, action: string, f: Field, random: Random) {
    if (f.type === 'hidden' || random() < 0.5) {
      if (f.value || f.value === false) return f.value;
    }
    if (f.type === 'checkbox') return random() < 0.7;
    if (f.type === 'number')
      return Math.floor(random() * ((f.max ?? 10) + 2)) + (f.min ?? 0) - 1;
    if (f.options?.length) return one(random, f.options).value;
    if (action === 'edit' && f.key === 'notes')
      return token('storytellerNote', 'host');
    if (action === 'chat' && !actor.host) return token('message', actor.id);
    return f.value || 'Something else';
  }

  /** An argument of a made-up command: one that fits its key, or junk. */
  argument(key: keyof typeof ARGUMENTS, random: Random): unknown {
    return random() < 0.75
      ? ARGUMENTS[key](this.g, random)
      : one(random, [
          null,
          '',
          -1,
          0.5,
          1e9,
          true,
          '__proto__',
          'x'.repeat(5000),
          [null],
          { player: 7 },
        ]);
  }
}

/** The form's values. With `random`, also something for every empty list. */
function suggested(fields: Field[], random?: Random) {
  return Object.fromEntries(
    fields.map((f) => {
      const options = f.options?.filter((o) => o.value && !o.disabled);
      return [
        f.key,
        f.value || !options?.length || !(f.required || random)
          ? (f.value ?? '')
          : (random ? one(random, options) : options[0]).value,
      ];
    }),
  );
}

// Every command the engine knows, and the keys their arguments go by.
const ACTIONS =
  'addDummy removeDummy setScript setRoleDistribution resetRoleDistribution correctVote moveSeat assignRole setPlayerStatus randomAssign choosePreset setRoleSet shuffleRoles configure saveSetup edit start pause resume extend advance dawn announceDawn night nightSkip nightDefer finishDay noExecution withdrawNomination clearVote fillVotes undo rewind end overridePhase revoke resolveDeath soberFools execute claimSeat leaveSeat mvpVote saveNotebook setAvatar returnLobby nightChoice reopenChoice chat readMessages setRanked nominate vote newTarget automaticRite automaticListening directorRetry cancelRound startAutomatic configureRite riteForce riteRedeal ritePassTurn riteNotes riteGridSubmit riteRitualPerform riteRitualPick riteLabBallot ritePass riteBoardMove riteLabPour riteLabCall bodyguardAccept bodyguardDecline ruleClaim recordClaim eclipseFalls redTulip tulipHolder newLover isisRevives dyingStar vigilante vigilanteDeclare magistrate magistrateDeclare researcherDeclare hagDeclare astrophage amaterasu reap wukongGuess polestar fateweaverPref toString'.split(
    ' ',
  );
const ONLINE =
  'enterOwnHouse enterOwnHouse enterHouse leaveHouse returnToHouse lockHouse inviteToHouse answerInvite knockAtHouse answerKnock sendToSquare recallToSquare reopenHouses closeHouse restrictChat unrestrictChat agreeListening setOnline'.split(
    ' ',
  );

const player = (g: Game, random: Random) => one(random, g.players)?.id;
const character = (g: Game, random: Random) =>
  one(random, scriptRoles(g.script)).id;
const word = (words: string) => (_: Game, random: Random) =>
  one(random, words.split(' '));
const coin = (_: Game, random: Random) => random() < 0.5;
/** The arguments commands take, each with values that could be meant. */
const ARGUMENTS = {
  player,
  target: player,
  target2: player,
  target3: player,
  by: player,
  to: (g, random) => player(g, random) ?? 'all',
  role: character,
  shown: character,
  acts: character,
  seat: (g, random) => Math.floor(random() * (g.players.length + 2)),
  status: word('feared drunk protected marked haunted redirected'),
  active: coin,
  online: coin,
  night: (g) => g.night,
  task: (g, random) => one(random, engine.tasks(g))?.key,
  round: (g) => g.nightChoiceRound,
  history: (g, random) => one(random, g.history)?.id,
  phase: word('night discovery discussion nomination dayReview ended lobby'),
  winner: word('good evil'),
  yes: coin,
  ballot: (g) => g.active?.id ?? g.ballots.at(-1)?.id,
  death: (g) => g.hms?.deathQueue[0]?.id,
  outcome: word('kill spare works nothing'),
  claim: (g) => waitingClaims(g)[0]?.id,
  deaths: (g, random) => [player(g, random)],
  kill: (g, random) => [player(g, random)],
  spare: (g, random) => [player(g, random), 7],
  picks: (g, random) => ({
    [player(g, random) ?? '']: { guardian: 'no', hunterHaunt: 7 },
  }),
  guesses: (g, random) => [
    { player: player(g, random), role: character(g, random) },
  ],
  use: (g, random) => ({
    role: character(g, random),
    target: player(g, random),
  }),
  pick: character,
  pass: coin,
  seconds: (_, random) => Math.floor(random() * 100),
  override: coin,
  confirm: () => true,
  text: () => 'Something else',
  message: (g, random) => one(random, g.messages)?.id,
  name: () => 'Somebody else',
  started: (g) => g.gameStartedAt,
  notebook: () => ({ text: '', roles: {}, players: {} }),
  avatar: () => 'fox',
  script: (_, random) => one(random, Object.keys(SCRIPTS)),
  roles: (g, random) => [character(g, random), character(g, random)],
  curses: () => ['drunk'],
  curse: word('drunk vengeful sinful fractured amnesiac'),
  holder: player,
  lover: player,
  revives1: player,
  revives2: player,
  revives3: player,
  config: (_, random) => ({ enabled: random() < 0.8, patterns: ['board'] }),
  redeal: coin,
  squad: (g, random) => one(random, g.rite?.squads ?? [])?.id,
  epoch: (g) => g.rite?.epoch,
  turn: () => 'turn',
  vote: () => 'vote',
} satisfies Record<string, (g: Game, random: Random) => unknown>;
const KEYS = Object.keys(ARGUMENTS) as (keyof typeof ARGUMENTS)[];

/** What a move can do besides the natural course. */
const INTRUSIONS = {
  /** Nothing: the game just goes on. */
  none() {},
  storyteller: (t, random) => t.meddle(HOST, random),
  player: (t, random) => t.meddle(t.someone(random), random),
  nightChoice: (t, random) => void t.choose(t.someone(random), random),
  /** Commands nobody's app would send, from anyone. */
  malformed(t, random) {
    for (let i = 0; i < 4; i++) {
      const actor = one(random, [
        HOST,
        HOST,
        t.someone(random),
        t.someone(random),
        { id: 'nobody', host: false },
      ]);
      t.send(actor, {
        ...Object.fromEntries(
          KEYS.filter(() => random() < 0.6).map((key) => [
            key,
            t.argument(key, random),
          ]),
        ),
        action: random() < 0.95 ? one(random, [...ACTIONS, ...ONLINE]) : 7,
      });
    }
  },
  /** Someone moves between the houses of Online Play, or answers a request. */
  house(t, random) {
    const online = t.g.online;
    const actor = random() < 0.1 ? HOST : t.someone(random);
    const action = one(random, ONLINE);
    t.send(actor, {
      action,
      house: one(random, online?.houses ?? [])?.id,
      request: one(random, online?.requests ?? [])?.id,
      player: t.someone(random).id,
      players: [t.someone(random).id],
      locked: random() < 0.5,
      accept: random() < 0.7,
    });
  },
  /** A player writes in their notebook. */
  notebook(t, random) {
    const actor = t.someone(random);
    const text = token('notebook', actor.id);
    const about = {
      role: one(random, scriptRoles(t.g.script)).id,
      confidence: one(random, CONFIDENCES),
      note: text,
      marks: { feared: [Math.max(1, t.g.night)] },
    };
    t.send(actor, {
      action: 'saveNotebook',
      started: t.g.gameStartedAt,
      notebook: { text, roles: {}, players: { [t.someone(random).id]: about } },
    });
  },
  /** A private message, or one in the Medium's channel. */
  message(t, random) {
    const channel = t.g.hms?.channel;
    if (channel && random() < 0.5)
      t.send(
        { id: channel.a, host: false },
        {
          action: 'chat',
          to: 'channel',
          text: token('message', `${channel.a}+${channel.b}`),
        },
      );
    else if (random() < 0.5) {
      const to = t.someone(random).id;
      t.send(HOST, { action: 'chat', to, text: token('message', to) });
    } else {
      const actor = t.someone(random);
      t.send(actor, { action: 'chat', text: token('message', actor.id) });
    }
  },
  clock: (t, random) => t.wait(1 + Math.floor(random() ** 2 * 900)),
  undo: (t) => void t.send(HOST, { action: 'undo' }),
  rewind(t, random) {
    const { history } = t.g;
    if (history.length)
      t.send(HOST, { action: 'rewind', history: one(random, history).id });
  },
} satisfies Record<string, (t: Table, random: Random) => void>;

// ---- Runs -------------------------------------------------------------------

type Play = [Setup, Move[]];

/**
 * Plays one generated game to its end and returns what was sent to the table,
 * with the first promise it broke.
 */
function play(
  script: RoleScript,
  [setup, moves]: Play,
  planted: Partial<Engine>,
): { sent: string[]; error?: Error } {
  return fixedIds(setup.seed, () => {
    const table = new Table(script, setup, planted);
    try {
      for (const { steps, kind, seed } of moves) {
        for (let i = 0; i < steps; i++) table.step();
        INTRUSIONS[kind](table, seeded(seed));
      }
      table.finish();
    } catch (error) {
      return {
        sent: table.story(),
        error: error instanceof Error ? error : new Error(String(error)),
      };
    }
    return { sent: table.story() };
  });
}

const plays = (
  script: RoleScript,
  moves: number,
  seats: number,
): fc.Arbitrary<Play> =>
  fc.tuple(
    fc.record({
      players: fc.integer({
        min: minPlayers(script),
        max: Math.min(seats, maxPlayers(script)),
      }),
      seed: fc.noShrink(fc.nat()),
      online: fc.boolean(),
      rite: fc.boolean(),
    }),
    fc.array(
      fc.record({
        steps: fc.nat({ max: 8 }),
        kind: fc.noShrink(
          fc.constantFrom(...(Object.keys(INTRUSIONS) as Move['kind'][])),
        ),
        seed: fc.noShrink(fc.nat()),
      }),
      { maxLength: moves, size: 'max' },
    ),
  );

export type ModelRun = {
  script: RoleScript;
  /** How many games to play. */
  runs: number;
  seed: number;
  /** The most moves in a game, and the most players at its table. */
  moves: number;
  seats: number;
  /** Replays one failing game: the path its message prints. */
  path?: string;
  /** Faults to plant in the engine, to see them found. */
  planted?: Partial<Engine>;
};

/**
 * Plays `runs` generated games, or only the one `path` names, and returns how
 * many commands they took. A failure throws one error: the broken promise,
 * the replay command with its seed, and the shrunk list of commands that
 * leads to it.
 */
export async function runModel(run: ModelRun): Promise<number> {
  const { script, runs, seed, moves, seats, planted = {} } = run;
  const games = plays(script, moves, seats);
  let commands = 0;
  let { path } = run;
  let [failing]: Play[] = path
    ? await fc.sample(games, { seed, path, numRuns: 1 })
    : [];
  if (!path)
    await fc.assert(
      fc.property(games, (game) => {
        const { sent, error } = play(script, game, planted);
        commands += sent.length;
        if (error) throw error;
      }),
      {
        seed,
        numRuns: runs,
        // The report below replaces fast-check's own.
        noDefaultPlugins: true,
        plugins: [
          () => ({
            onAllRunsComplete({ counterexample, counterexamplePath }) {
              if (!counterexample) return;
              [failing] = counterexample;
              path = counterexamplePath ?? undefined;
            },
          }),
        ],
      },
    );
  if (!failing) return commands;
  const { sent, error } = play(script, failing, planted);
  if (!error) return sent.length;
  throw new Error(
    [
      `${SCRIPTS[script]}: ${error.message}`,
      `Replay: npm run test:model -- --script ${script} --seed ${seed} --moves ${moves} --seats ${seats} --path ${path}`,
      `The ${sent.length} commands at a table of ${failing[0].players}:`,
      ...sent.map((line, i) => `${i + 1}. ${line}`),
    ].join('\n'),
    { cause: error },
  );
}
