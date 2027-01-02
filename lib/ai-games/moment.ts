// One moment of an AI game: the clock, the AI Storyteller's turns and what
// each player does, with a look at the rules after every change.
import {
  declareDecision,
  nominateDecision,
  planFor,
  voteDecision,
  roleToday,
} from '../game/cpu/day.ts';
import { bluffScore } from '../game/cpu/bluff.ts';
import { answerDecision, placeDecision } from '../game/cpu/company.ts';
import { drawsFor } from '../game/cpu/draw.ts';
import { company } from '../game/cpu/hearing.ts';
import { remember } from '../game/cpu/hunch.ts';
import { nameOfRole } from '../game/cpu/lore.ts';
import { nightDecision } from '../game/cpu/night.ts';
import { agree } from '../game/cpu/pact.ts';
import { canPlot, news, plot, settledWith } from '../game/cpu/plot.ts';
import { readOwn } from '../game/cpu/read.ts';
import { readTable } from '../game/cpu/record.ts';
import { STYLES } from '../game/cpu/style.ts';
import { invented } from '../game/cpu/reasons.ts';
import { claimKey, sentence } from '../game/cpu/talk-text.ts';
import { tellOf } from '../game/cpu/tells.ts';
import { keeps, trusted, type Moment as Talk } from '../game/cpu/share.ts';
import { differs } from '../game/cpu/tales.ts';
import { talkDecision } from '../game/cpu/talk.ts';
import { suspects, think, type Thought } from '../game/cpu/think.ts';
import type { Claim, Draw, Mind, Room, Sight } from '../game/cpu/types.ts';
import { eligibleVoters } from '../game/engine.ts';
import { pendingDeath } from '../game/hms.ts';
import { waitingClaims } from '../game/rules/shared.ts';
import { missingChoices } from '../game/storyteller/director.ts';
import type { Command, Game, Phase } from '../game/types.ts';
import { view, type GameView } from '../game/view.ts';
import { winningSide, type WinningSide } from '../game/winner.ts';
import { UserError } from '../http/response.ts';
import { attempt } from './breaker.ts';
import { inspect, leaks, outOfPlot, overheard } from './checks.ts';
import {
  weighed,
  type CheckName,
  type EventBody,
  type MatchEvent,
} from './events.ts';
import { answers, enter, leave, roomFor, roomOf, whisper } from './rooms.ts';
import {
  copyOf,
  STARTS_AT,
  upToDate,
  type Act,
  type Engine,
  type Match,
} from './state.ts';
import { ballotEvent, saidAloud, tellerEvents } from './teller.ts';

/** More nights than any game needs: each one but the first costs a player. */
const MOST_NIGHTS = 60;
const SECOND = 1000;
/**
 * How often a Breaker tries a forbidden move in a part of a game. There is
 * a defense and a vote for every nominee, so less often in those.
 */
const tries = (phase: Phase) =>
  phase === 'defense' || phase === 'voting' ? 0.15 : 0.5;
const NOBODY = { id: '', host: false };
const DAY: Phase[] = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];
const cycleOf = (g: Game) => (g.phase === 'night' ? g.night : g.day);
const wordsOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What ended a game, by the side that won it. */
const WHY: Record<WinningSide, string> = {
  good: 'the Horror is dead',
  evil: 'two players are left and one is the Horror',
  jester: 'the Jester was executed',
};

export class Moment {
  events: MatchEvent[] = [];
  private views = new Map<string, GameView>();
  private m: Match;
  private engine: Engine;
  constructor(m: Match, engine: Engine) {
    this.m = upToDate(m);
    this.engine = engine;
  }
  private emit(body: EventBody) {
    const { m } = this;
    m.events++;
    this.events.push({
      n: m.events,
      at: m.now - STARTS_AT,
      phase: m.game.phase,
      cycle: cycleOf(m.game),
      ...body,
    });
  }

  /** Changes with anything that moves a match on. */
  private mark() {
    const { m } = this;
    return `${m.revision} ${m.acts.length} ${m.now} ${m.stretch}`;
  }
  /** Everything due at `at`. */
  play(at: number): MatchEvent[] {
    const { m } = this;
    m.steps++;
    const before = this.mark();
    m.now = at;
    try {
      this.due();
    } catch (e) {
      // Neither the clock nor the AI Storyteller can be left out.
      this.fail('errors', wordsOf(e));
      this.stuck('The game broke');
    }
    if (m.ending) return this.events;
    if (m.game.night > MOST_NIGHTS) this.stuck('It never came to an end');
    else if (before === this.mark()) this.stuck('Nothing was left to happen');
    return this.events;
  }

  private due() {
    const { m } = this;
    // The first moment is the first night's beginning.
    if (!m.stretch) return this.look();
    if (m.game.deadline !== null && m.game.deadline <= m.now) {
      const next = copyOf(m.game);
      if (this.engine.tick(next, m.now)) this.commit(next);
    }
    this.serverTurns();
    const due = m.acts
      .filter((a) => a.at <= m.now)
      .sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1));
    m.acts = m.acts.filter((a) => a.at > m.now);
    for (const act of due) {
      if (m.ending) return;
      if (act.stretch !== m.stretch) continue;
      try {
        this.perform(act);
      } catch (e) {
        // The game goes on without what one player was about to do.
        this.fail('errors', wordsOf(e));
      }
      this.serverTurns();
    }
    const pause = m.game.director?.pause;
    if (m.ending || !pause) return;
    // Nobody answers for a CPU, and no admin is there to try again.
    if (pause.reason !== 'choice')
      this.stuck(`The AI Storyteller stopped (${pause.code})`);
    else if (pause.lapsed) this.stuck('A night choice was never made');
  }

  private stuck(reason: string) {
    const { m } = this;
    const { phase } = m.game;
    m.ending = {
      kind: 'stuck',
      reason,
      last: `step ${m.steps}, ${phase === 'night' ? 'night' : 'day'} ${cycleOf(m.game)}`,
    };
    m.acts = [];
    this.emit({ type: 'end', ending: m.ending, why: reason });
  }

  // ---------------------------------------------------------- the rules

  private fail(check: CheckName, found: string) {
    const { m } = this;
    // A rule that stays broken is one failure, not one for every step.
    if (m.checks.failed.some((f) => f.check === check && f.found === found))
      return;
    m.checks.failed.push({ check, found, step: m.steps });
    this.emit({ type: 'check', check, found, step: m.steps });
  }
  /** Tries one rule. `found` says what is wrong, or is ''. */
  private check(name: CheckName, found: string) {
    this.m.checks.tried++;
    if (found) this.fail(name, found);
  }

  private commit(game: Game, director = this.m.director) {
    const { m } = this;
    const before = m.game;
    const ballot = ballotEvent(before, game);
    if (ballot) this.emit(ballot);
    // Every private conversation ends with Discovery.
    if (before.phase === 'discovery' && game.phase !== 'discovery')
      for (const room of m.open.rooms) this.parts(room, room.seats, true);
    m.game = game;
    // A match keeps its own account of what happened, so the one a recap is
    // made from need not grow with it.
    game.decisions = [];
    if (game.director) m.director = director;
    else delete m.director;
    m.revision++;
    this.views.clear();
    const { tried, found } = inspect(before, game);
    m.checks.tried += tried;
    for (const f of found) this.fail(f.check, f.found);
    this.look();
  }
  /** Everybody sees the game as it now stands. */
  private look() {
    const { m } = this;
    const { game } = m;
    const begins = this.observe();
    // As a part of the game begins every player looks at their page, which is
    // when a Nightstalker sees its glimpse. After any other change one is checked.
    const seats = begins
      ? game.players
      : [game.players[m.revision % game.players.length]];
    for (const p of seats) {
      if (begins && !m.ending) this.sight(p.id);
      this.check('views', leaks(game, p.id, this.seen(p.id)).join(' '));
    }
  }

  private serverTurns() {
    const { m, engine } = this;
    const talk = saidAloud(m.open);
    // More turns than any one moment of a twenty-seat game takes.
    for (let i = 0; i < 200 && !m.ending; i++) {
      const turn = engine.turn(
        m.game,
        m.director,
        m.revision,
        m.now,
        undefined,
        talk,
      );
      if (!turn) break;
      for (const e of tellerEvents(
        m.game,
        m.director,
        m.revision,
        m.now,
        turn.game,
        talk,
      )) {
        this.emit(e);
        if (e.type === 'tell' && e.true !== undefined && !e.impaired)
          this.check(
            'truth',
            e.true
              ? ''
              : `${this.name(e.seat)} was told something untrue by a working ability.`,
          );
      }
      this.commit(turn.game, turn.director);
    }
  }

  // -------------------------------------------------- what the table sees

  private name(id: string) {
    return this.m.game.players.find((p) => p.id === id)?.name ?? '';
  }

  /** Takes in the table as it stands. True when a part of the game begins. */
  private observe(): boolean {
    const { m } = this;
    const g = m.game;
    const settling =
      waitingClaims(g).length > 0 || (g.phase !== 'night' && pendingDeath(g));
    if (!settling) readTable(m.open, view(g, NOBODY, m.revision, m.now));
    const stretch = stretchOf(g);
    const begins = stretch !== m.stretch;
    if (begins) {
      m.stretch = stretch;
      m.acts = [];
      const ends =
        g.deadline ?? (g.phase === 'night' && g.nightChoiceDeadline) ?? null;
      this.emit({
        type: 'phase',
        ...(ends && ends > m.now && { timer: ends - m.now }),
      });
      if (g.phase === 'ended') {
        this.won();
        return true;
      }
      if (g.phase === 'dayReview') this.beliefs();
      if (g.phase === 'night' && g.night === 1) this.whisper();
      this.plan();
    }
    if (g.phase === 'night') this.planVisits();
    else this.planOwed();
    return begins;
  }

  // Evil players who were told of each other settle their claims.
  private whisper() {
    const plans = agree(
      this.m.minds.map(({ seat }) => this.sight(seat)),
      (label) => this.table(label),
      bluffScore,
    );
    if (plans) this.emit({ type: 'pact', plans });
  }

  private won() {
    const { m } = this;
    m.ending = {
      kind: 'won',
      winner: winningSide(m.game.winner) ?? 'evil',
      neutral: [...(m.game.hms?.travelerWins ?? [])],
    };
    this.emit({
      type: 'end',
      ending: m.ending,
      why: WHY[m.ending.winner],
    });
  }

  private beliefs() {
    const { m } = this;
    this.emit({
      type: 'beliefs',
      seats: m.game.players.map((p) => {
        const sight = this.sight(p.id);
        const { mind } = sight;
        const thought = think(sight);
        remember(sight, thought);
        const knows = mind.side === 'evil' && (mind.horror || !!mind.boss);
        const chances = knows ? thought.seems : thought.horror;
        return {
          seat: p.id,
          ...(knows && { knows: true as const }),
          top: suspects(chances)
            .slice(0, 2)
            .map((id) => ({
              seat: id,
              chance: Math.round(chances[id] * 100) / 100,
            })),
        };
      }),
    });
  }

  // -------------------------------------------------- who does what, when

  private table(label: string) {
    return drawsFor(this.m.settings.seed, 'table')(label);
  }
  private add(
    seat: string,
    kind: Act['kind'],
    key: string,
    after: number,
    within: number,
  ) {
    const { m } = this;
    const full = `${m.stretch}/${kind}/${key}`;
    const share = this.table(`${seat} ${full}`);
    m.acts.push({
      seat,
      kind,
      key: full,
      stretch: m.stretch,
      at: m.now + Math.round((after + share * (within - after)) * SECOND),
    });
  }

  // A stretch of play begins: who will do what in it, and when.
  private plan() {
    const { m } = this;
    const g = m.game;
    const night = g.phase === 'night';
    const time = night ? 55 : (g.timers[g.phase] ?? 60) - 5;
    const styleOf = (i: number) => STYLES[m.minds[i].cpu.archetype];
    for (const mind of m.minds)
      if (
        mind.cpu.archetype === 'Breaker' &&
        this.table(`${mind.seat} ${m.stretch} tries`) < tries(g.phase)
      )
        this.add(mind.seat, 'try', '', 2, time);
    switch (g.phase) {
      case 'discovery':
      case 'discussion':
        g.players.forEach((p, i) => {
          const turns =
            1 + Math.round(styleOf(i).talk * (g.phase === 'discovery' ? 2 : 1));
          for (let t = 0; t < turns; t++) {
            const share = time / turns;
            this.add(p.id, 'say', String(t), 3 + share * t, share * (t + 1));
          }
          if (g.phase === 'discussion')
            this.add(p.id, 'declare', '', time / 2, time);
        });
        break;
      case 'nomination': {
        const left = g.deadline ? (g.deadline - m.now) / SECOND - 3 : time;
        for (const p of g.players)
          if (p.alive && !g.nominators.includes(p.id))
            this.add(p.id, 'nominate', '', 2, Math.max(3, left));
        break;
      }
      case 'defense':
        this.add(g.active!.by, 'say', 'by', 1, 5);
        this.add(g.active!.target, 'say', 'nominee', 6, 20);
        g.players.forEach((p, i) => {
          if (p.id === g.active!.target || p.id === g.active!.by) return;
          if (this.table(`${p.id} ${m.stretch} speaks`) < styleOf(i).talk * 0.6)
            this.add(p.id, 'say', 'plan', 20, time);
        });
        break;
      case 'voting':
        for (const p of eligibleVoters(g)) {
          const mind = this.mind(p.id);
          // An able Evil player waits to see what the others say.
          const late = mind.side === 'evil' && mind.cpu.skill === 'Expert';
          this.add(p.id, 'vote', '', late ? 40 : 3, late ? 54 : 38);
        }
        break;
      case 'dayReview':
        for (const p of g.players) this.add(p.id, 'declare', '', 5, 40);
        break;
    }
  }
  // Night choices open one after another as the night goes on.
  private planVisits() {
    const { m } = this;
    for (const t of missingChoices(m.game)) {
      const key = `${m.game.night}/${t.key}`;
      if (m.asked.includes(key)) continue;
      m.asked.push(key);
      this.add(t.player, 'visit', t.key, 3, 45);
    }
  }
  // A Vengeful player owes the table a name.
  private planOwed() {
    const { m } = this;
    for (const id of Object.keys(m.game.hms?.hag ?? {})) {
      const key = `${m.game.day}/owed/${id}`;
      if (m.asked.includes(key) || !DAY.includes(m.game.phase)) continue;
      m.asked.push(key);
      this.add(id, 'declare', 'owed', 5, 25);
    }
  }

  // -------------------------------------------------- what a player does

  private mind(seat: string): Mind {
    return this.m.minds.find((x) => x.seat === seat)!;
  }
  /** What the seat's own page shows now. */
  private seen(seat: string): GameView {
    const { m } = this;
    const known = this.views.get(seat);
    if (known) return known;
    const page = pageOf(m, seat);
    this.views.set(seat, page);
    return page;
  }
  private sight(seat: string): Sight {
    return sightOf(this.m, seat, this.seen(seat));
  }

  /** Sends what a player does. `tried` names it should it be refused. */
  private send(seat: string, c: Command, tried: string) {
    const { m } = this;
    const next = copyOf(m.game);
    try {
      this.engine.execute(next, { id: seat, host: false }, c, m.now);
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      this.emit({
        type: 'attempt',
        seat,
        tried,
        expected: 'accepted',
        accepted: false,
        happened: e.message,
        ok: false,
      });
      this.check('legal', `${this.name(seat)} ${tried}: ${e.message}`);
      return;
    }
    this.check('legal', '');
    this.commit(next);
  }

  private perform(act: Act) {
    const sight = this.sight(act.seat);
    const thought = think(sight);
    const draw = drawsFor(this.m.settings.seed, `${act.seat}/${act.key}`);
    switch (act.kind) {
      case 'visit':
        return this.visit(act.seat, sight, thought, draw);
      case 'say':
        if (this.m.game.phase === 'discovery')
          return this.turn(act.seat, sight, thought, draw);
        return this.say(act.seat, sight, thought, draw);
      case 'nominate':
        return this.nominate(act.seat, sight, thought, draw);
      case 'vote':
        return this.vote(act.seat, sight, thought, draw);
      case 'declare':
        return this.declares(act.seat, sight, thought, draw);
      case 'try':
        return this.tries(act.seat, sight, draw);
    }
  }

  private visit(seat: string, sight: Sight, thought: Thought, draw: Draw) {
    const { m } = this;
    const card = sight.view.nightChoice;
    const d = nightDecision(sight, thought, draw);
    if (!card || !d) return;
    const { targets, pick, flag, pass } = d.value;
    const { mind } = sight;
    const role = m.game.players.find((p) => p.id === seat)!.role;
    this.emit({
      type: 'visit',
      seat,
      role: mind.tonight || role,
      targets,
      ...(pick && { pick }),
      ...(flag !== undefined && { hidden: flag }),
      choice: weighed(d),
    });
    mind.visits.push({
      night: sight.view.night,
      seats: targets,
      role: mind.tonight || mind.role,
    });
    if (mind.cpu.archetype === 'Breaker')
      m.spent[seat] = {
        ...m.spent[seat],
        night: { task: card.task, round: card.round, target: targets[0] ?? '' },
      };
    this.send(
      seat,
      {
        action: 'nightChoice',
        task: card.task,
        round: card.round,
        ...(pass
          ? { pass: true }
          : {
              target: targets[0],
              ...(targets[1] && { target2: targets[1] }),
              ...(pick && { pick }),
              ...(flag !== undefined && { flag }),
            }),
      },
      `as ${nameOfRole(role)} chooses ${d.label}`,
    );
  }

  // -------------------------------------------------- who talks to whom

  /**
   * A turn to speak in Discovery: where to be first, and then what to say
   * there. The day begins at the open table, so somebody always speaks to
   * everybody before anybody is taken aside.
   */
  private turn(seat: string, sight: Sight, thought: Thought, draw: Draw) {
    const { m } = this;
    const begun = m.open.spoken.some((s) => s.day === m.game.day);
    if (begun) this.goes(seat, sight, thought, draw);
    const room = roomOf(m, seat);
    if (room && this.plots(room)) return;
    this.say(seat, sight, thought, draw, !begun);
  }
  /**
   * Evil players alone with each other settle what to do next, once a day, and
   * part before anybody wonders. False when these have nothing to settle.
   */
  private plots(room: Room): boolean {
    const { m } = this;
    const { seats } = room;
    const sights = seats.map((id) => this.sight(id));
    if (!canPlot(sights) || sights.every((s) => settledWith(s, seats)))
      return false;
    const day = m.game.day;
    const told = news(sights).map(({ by, claim }) => {
      const line = whisper(m, room, { day, by, claim });
      this.check('private', overheard(m, line).join(' '));
      return { seat: by, text: sentence(claim, by, (id) => this.name(id)) };
    });
    const again = sights.some((s) => planFor(s));
    const plan = plot(sights, sights.map(think), (l) =>
      this.table(`${day} ${seats.join(' ')} ${l}`),
    );
    this.emit({ type: 'plot', plan, told, ...(again && { again }) });
    this.check('private', outOfPlot(m, seats, plan).join(' '));
    this.parts(room, seats);
    return true;
  }
  private goes(seat: string, sight: Sight, thought: Thought, draw: Draw) {
    const { m } = this;
    const d = placeDecision(sight, thought, (l) => draw('place ' + l));
    const place = d.value;
    if (place.to === 'here') return;
    const mine = roomOf(m, seat);
    if (place.to === 'aside' && !this.agrees(place.seat, seat)) return;
    if (mine) this.parts(mine, [seat]);
    const room = roomFor(m, place);
    if (!room) return;
    this.emit({
      type: 'join',
      seat,
      room: room.id,
      with: [...room.seats],
      ...(place.to === 'aside' && { begins: true }),
      choice: weighed(d),
    });
    enter(m, room, seat);
  }
  /** Whether somebody goes along with the player who wants a word. */
  private agrees(seat: string, by: string): boolean {
    const sight = this.sight(seat);
    const draw = drawsFor(
      this.m.settings.seed,
      `${seat}/${this.m.stretch}/asked by ${by}/${this.m.open.together.length}`,
    );
    const d = answerDecision(sight, think(sight), draw, by);
    if (!d.value) this.emit({ type: 'refuse', seat, by, choice: weighed(d) });
    return d.value;
  }
  private parts(room: Room, seats: readonly string[], over = false) {
    leave(this.m, room, seats);
    this.emit({
      type: 'leave',
      seats: [...seats],
      room: room.id,
      left: [...room.seats],
      ...(over && { over: true }),
    });
  }

  private say(
    seat: string,
    sight: Sight,
    thought: Thought,
    draw: Draw,
    opens = false,
  ) {
    const { m } = this;
    const moment: Talk = m.game.phase === 'defense' ? 'defense' : 'day';
    const plan =
      moment === 'defense' && sight.view.active
        ? voteDecision(asVoter(sight), thought, (l) => draw('plan ' + l))
        : null;
    const d = talkDecision(sight, thought, draw, moment, plan, opens);
    const room = roomOf(m, seat);
    const claim = d.value;
    const honest = claim ? honestly(claim, sight) : undefined;
    const other = claim && differs(sight, company(sight), claim);
    const tell = claim ? tellOf(claim, sight, draw) : undefined;
    this.emit({
      type: 'say',
      seat,
      claim,
      text: claim ? sentence(claim, seat, (id) => this.name(id)) : '',
      ...(room && {
        room: room.id,
        to: room.seats.filter((id) => id !== seat),
      }),
      ...(honest !== undefined && { honest }),
      ...(other && {
        differs: {
          to: other.to,
          text: sentence(other.claim, seat, (id) => this.name(id)),
        },
      }),
      ...(tell && { tell }),
      ...this.shares(sight, thought, claim),
      choice: weighed(d),
    });
    if (!claim) return;
    const said = { day: m.game.day, by: seat, claim, ...(tell && { tell }) };
    if (!room) {
      m.open.spoken.push({ n: m.open.spoken.length + 1, ...said });
      return;
    }
    const line = whisper(m, room, said);
    this.check('private', overheard(m, line).join(' '));
    const label = `${seat} ${m.events} `;
    answers(m, line, (l) => this.table(label + l));
  }

  /**
   * Whom a player trusts as they say what they are or know, or why they do
   * not. What they keep to themselves is noted once a day.
   */
  private shares(
    sight: Sight,
    thought: Thought,
    claim: Claim | null,
  ): { trusts?: string[]; keeps?: string } {
    const { mind } = sight;
    const others = company(sight);
    if (mind.side !== 'good') return {};
    if (claim && ['role', 'result', 'told'].includes(claim.kind))
      return others ? { trusts: trusted(sight, thought) } : {};
    const day = this.m.game.day;
    const why = mind.kept === day ? '' : keeps(sight, thought, others);
    if (!why) return {};
    mind.kept = day;
    return { trusts: trusted(sight, thought), keeps: why };
  }

  private nominate(seat: string, sight: Sight, thought: Thought, draw: Draw) {
    const d = nominateDecision(sight, thought, draw);
    if (!d) return;
    this.emit({ type: 'nominate', seat, target: d.value, choice: weighed(d) });
    if (d.value)
      this.send(
        seat,
        { action: 'nominate', target: d.value },
        `nominates ${this.name(d.value)}`,
      );
  }

  private vote(seat: string, sight: Sight, thought: Thought, draw: Draw) {
    const { m } = this;
    const { active } = sight.view;
    const d = voteDecision(sight, thought, draw);
    if (!active || !d) return;
    this.emit({
      type: 'vote',
      seat,
      target: active.target,
      yes: d.value,
      choice: weighed(d),
    });
    if (sight.mind.cpu.archetype === 'Breaker')
      m.spent[seat] = {
        ...m.spent[seat],
        ballot: { id: active.id, target: active.target },
      };
    this.send(
      seat,
      { action: 'vote', yes: d.value, ballot: active.id },
      `votes ${d.label} on ${this.name(active.target)}`,
    );
  }

  private declares(seat: string, sight: Sight, thought: Thought, draw: Draw) {
    const d = declareDecision(sight, thought, draw);
    if (!d) return;
    const action =
      d.value?.action ??
      (roleToday(sight) === 'magistrate'
        ? 'magistrateDeclare'
        : 'vigilanteDeclare');
    const target = d.value?.target || (d.value ? sight.view.leader.target : '');
    this.emit({
      type: 'declare',
      seat,
      what: DECLARED[action],
      target,
      choice: weighed(d),
    });
    if (d.value)
      this.send(
        seat,
        {
          action: d.value.action,
          ...(d.value.target && { target: d.value.target }),
          ...(d.value.action !== 'hagDeclare' && { confirm: true }),
        },
        `declares a ${DECLARED[action]}: ${this.name(target)}`,
      );
  }

  // A forbidden move, on a copy that is thrown away whatever happens.
  private tries(seat: string, sight: Sight, draw: Draw) {
    const { m } = this;
    const a = attempt(sight, m.spent[seat] ?? {}, draw);
    let refused = '';
    try {
      this.engine.execute(
        copyOf(m.game),
        { id: seat, host: false },
        a.command,
        m.now,
      );
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      refused = e.message;
    }
    this.emit({
      type: 'attempt',
      seat,
      tried: a.tried,
      expected: 'refused',
      accepted: !refused,
      happened: refused || 'It was accepted.',
      ok: !!refused,
      why: a.why,
    });
    this.check(
      'refused',
      refused ? '' : `${this.name(seat)} ${a.tried}, and it was accepted.`,
    );
  }
}

/** The page a player in this seat would be sent now. */
export const pageOf = (m: Match, seat: string): GameView =>
  view(m.game, { id: seat, host: false }, m.revision, m.now);
/**
 * All a CPU goes by: its own page, what the whole table has seen and its
 * memory of both. Nothing else of the game reaches it.
 */
export function sightOf(m: Match, seat: string, page = pageOf(m, seat)): Sight {
  const mind = m.minds.find((x) => x.seat === seat)!;
  readOwn(mind, page);
  return { view: page, open: m.open, mind };
}

const DECLARED = {
  vigilanteDeclare: 'kill',
  magistrateDeclare: 'pardon',
  hagDeclare: 'death',
} as const;

/** Names the stretch of play the game is in: its phase and which one. */
function stretchOf(g: Game): string {
  switch (g.phase) {
    case 'night':
      return 'night ' + g.night;
    case 'nomination':
    case 'defense':
    case 'voting':
      return `day ${g.day} ${g.phase} ${g.nominees.length}`;
    default:
      return `day ${g.day} ${g.phase}`;
  }
}
// During the defense nobody may vote yet, so a plan is made as if they could.
function asVoter(sight: Sight): Sight {
  const active = sight.view.active!;
  return {
    ...sight,
    view: { ...sight.view, active: { ...active, myVoteSubmitted: false } },
  };
}
/**
 * Whether a player tells what their own card and results say. For an
 * accusation only a reason they made up is marked.
 */
function honestly(claim: Claim, sight: Sight): boolean | undefined {
  const { mind } = sight;
  if (claim.kind === 'accuse')
    return claim.ground && invented(sight, claim.target, claim.ground)
      ? false
      : undefined;
  if (claim.kind === 'role')
    return [mind.role, ...mind.roles].includes(claim.role);
  if (claim.kind !== 'result') return undefined;
  const key = claimKey(claim);
  return mind.results.some((r) => claimKey({ kind: 'result', ...r }) === key);
}
