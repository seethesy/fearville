// Games between CPU players, listened to: what they say to everyone is read
// as Village Square text, so there is a table's talk to study without any
// person's. The AI Storyteller plays by its mechanics alone, or, in the
// second game of a matched pair, with the evidence the talk gave.
import type { GameSettings } from '../lib/ai-games/settings.ts';
import { settledSeat } from './ai-table.ts';
import { startMatch, step } from '../lib/ai-games/match.ts';
import type { MatchEvent } from '../lib/ai-games/events.ts';
import { ENGINE, type Engine } from '../lib/ai-games/state.ts';
import { heatOf, project, TRIAL_SETTINGS } from '../lib/game/signals/graph.ts';
import { observe, type Observation } from '../lib/game/signals/observe.ts';
import { sceneOf, type Scene } from '../lib/game/signals/shadow.ts';
import { styleOf } from '../lib/game/storyteller/styles.ts';
import type { Game } from '../lib/game/types.ts';
import { drawsFor } from '../lib/game/cpu/draw.ts';
import { resolveRite } from '../lib/rite/engine.ts';
import { DEFAULT_CONFIG } from '../lib/rite/types.ts';

export type Trial = {
  /** Every Librarian or Teacher clue the AI Storyteller was about to give. */
  scenes: Scene[];
  observations: Observation[];
  events: MatchEvent[];
  /** Who won: Good, or Evil. */
  good: boolean;
  /** Milliseconds from the first night to the end, by the game's clock. */
  length: number;
  /** Clues given after the first day that the mechanics alone chose or not. */
  clues: TrialClue[];
  /** Turns the server could not take as it should. */
  faults: number;
  /** The table won its Night Rite. */
  won: boolean;
};
export type TrialClue = {
  /** True: the recipient's ability was working, and so is the clue. */
  sound: boolean;
  /** One of its players was disputed when it was given. */
  disputed: boolean;
  /** Evidence chose it over the mechanical pick. */
  moved: boolean;
};
export type TrialOptions = {
  seed: string;
  seats?: number;
  script?: GameSettings['script'];
  /**
   * The chance that the table wins its Night Rite on a night it is open, from
   * 0 to 1. AI games have no puzzles: a draw of the seed stands in for them.
   * The rest is the game's own rule: it opens on the second night, stays open
   * until it is won, is won once, and what it gives back is given back.
   */
  rite?: number;
  /**
   * Every night after the first counts as one after a won Night Rite, so
   * information roles learn again on each. No real table can have that: it
   * offers far more choices than a game does.
   */
  refresh?: boolean;
  /** False to play the game with nobody listening. */
  listen?: boolean;
  /** True to let what is heard break near ties. */
  influence?: boolean;
  /** Which seats type what they say; the others say it where nobody reads. */
  typing?: (seat: number) => boolean;
  /** Takes the server's turns in place of the engine. */
  turn?: Engine['turn'];
};

const settingsOf = (o: TrialOptions): GameSettings => ({
  seed: o.seed,
  script: o.script ?? 'horrors',
  seats: Array.from({ length: o.seats ?? 8 }, (_, i) => settledSeat(i)),
  roles: { from: 'random' },
  storyteller: styleOf('balanced'),
});

/** The state a won Night Rite leaves for the night that follows it. */
function rewarded(g: Game) {
  if (g.phase !== 'night' || g.night < 2 || g.rite?.infoNight === g.night)
    return;
  g.rite = {
    config: { ...DEFAULT_CONFIG },
    seed: 'reward',
    epoch: 'reward',
    status: 'complete',
    plans: [],
    squads: [],
    resolvedNight: g.night - 1,
    completedNight: g.night - 1,
    infoNight: g.night,
    rewardApplied: true,
  };
}

/** By day, whether the night just over won the table its Night Rite. */
function won(g: Game, o: TrialOptions, now: number) {
  if (
    !o.rite ||
    g.rite ||
    g.phase === 'night' ||
    g.phase === 'ended' ||
    g.night < DEFAULT_CONFIG.opensNight ||
    // The same draw at every chance: a likelier win comes no later.
    drawsFor(o.seed, 'rite')('night-' + g.night) >= o.rite
  )
    return;
  g.rite = {
    config: { ...DEFAULT_CONFIG, enabled: true, threshold: 0 },
    seed: 'reward',
    epoch: 'reward',
    status: 'open',
    plans: [],
    squads: [],
    resolvedNight: g.night - 1,
  };
  resolveRite(g, now, true);
  // Nothing of it is left to play or to show.
  g.rite.config.enabled = false;
}

export function play(o: TrialOptions): Trial {
  const observations: Observation[] = [];
  const scenes: Scene[] = [];
  const clues: TrialClue[] = [];
  let faults = 0;
  const reward = (g: Game, now: number) =>
    o.refresh ? rewarded(g) : won(g, o, now);
  const engine: Engine = {
    ...ENGINE,
    ...((o.refresh || o.rite) && {
      tick(g, now) {
        const moved = ENGINE.tick(g, now);
        reward(g, now);
        return moved;
      },
      execute(g, actor, c, now) {
        const said = ENGINE.execute(g, actor, c, now);
        reward(g, now);
        return said;
      },
    }),
    turn(g, d, revision, now, _none, talk) {
      if (o.listen === false || !d)
        return ENGINE.turn(g, d, revision, now, null, talk);
      const evidence = project(g, observations, TRIAL_SETTINGS);
      const scene = sceneOf(g, d, evidence, now);
      const turn = (o.turn ?? ENGINE.turn)(
        g,
        d,
        revision,
        now,
        o.influence ? evidence : null,
        talk,
      );
      // A player who did not choose in time is waited for, at any table.
      const pause = turn?.game.director?.pause;
      if (turn?.faults || (pause && pause.reason !== 'choice')) faults++;
      if (!scene) return turn;
      scenes.push(scene);
      const fact = turn?.director.facts.at(-1);
      if (fact && scene.category !== 'first-night')
        clues.push({
          sound: fact.sound,
          disputed: fact.seats.some((s) => evidence && heatOf(evidence, s) > 0),
          moved: !!o.influence && scene.lean.why === 'changed',
        });
      return turn;
    },
  };
  const m = startMatch(settingsOf(o));
  const began = m.now;
  const events: MatchEvent[] = [];
  while (!m.ending)
    for (const e of step(m, engine)) {
      events.push(e);
      if (e.type !== 'say' || o.listen === false) continue;
      if (o.typing && !o.typing(Number(e.seat.slice(1)))) continue;
      const audience = m.game.players
        .filter((p) => !p.departed)
        .map((p) => p.id);
      const at = {
        round: o.seed,
        transcript: o.seed,
        consent: 1,
        phase: m.game.phase,
        day: m.game.day,
        seats: audience,
        audience,
      };
      const heard = {
        id: 'm' + events.length,
        from: e.seat,
        text: e.text,
      };
      observations.push(...observe(m.game, at, heard, observations));
    }
  return {
    scenes,
    observations,
    events,
    good: m.ending!.kind === 'won' && m.ending!.winner === 'good',
    length: m.now - began,
    clues,
    faults,
    won: !!m.game.rite?.rewardApplied,
  };
}
