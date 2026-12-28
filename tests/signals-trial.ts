// Games between CPU players, listened to: what they say to everyone is read
// as Village Square text, so there is a table's talk to study without any
// person's. The AI Storyteller plays by its mechanics alone, or, in the
// second game of a matched pair, with the evidence the talk gave.
import { defaultSeat, type GameSettings } from '../lib/ai-games/settings.ts';
import { startMatch, step } from '../lib/ai-games/match.ts';
import type { MatchEvent } from '../lib/ai-games/events.ts';
import { ENGINE, type Engine } from '../lib/ai-games/state.ts';
import { project } from '../lib/game/signals/graph.ts';
import { observe, type Observation } from '../lib/game/signals/observe.ts';
import { sceneOf, type Scene } from '../lib/game/signals/shadow.ts';
import { styleOf } from '../lib/game/storyteller/styles.ts';
import type { Game } from '../lib/game/types.ts';
import { DEFAULT_CONFIG } from '../lib/rite/types.ts';

export type Trial = {
  /** Every Librarian or Teacher clue the AI Storyteller was about to give. */
  scenes: Scene[];
  observations: Observation[];
  events: MatchEvent[];
  ending: string;
  /** Milliseconds from the first night to the end, by the game's clock. */
  length: number;
};
export type TrialOptions = {
  seed: string;
  seats?: number;
  script?: GameSettings['script'];
  /**
   * Every night after the first counts as one after a won Night Rite, so
   * information roles learn again. AI games have no Night Rite of their
   * own: this stands in for its reward.
   */
  refresh?: boolean;
  /** False to play the game with nobody listening. */
  listen?: boolean;
};

const settingsOf = (o: TrialOptions): GameSettings => ({
  seed: o.seed,
  script: o.script ?? 'horrors',
  seats: Array.from({ length: o.seats ?? 8 }, (_, i) => defaultSeat(i)),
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

export function play(o: TrialOptions): Trial {
  const observations: Observation[] = [];
  const scenes: Scene[] = [];
  const engine: Engine = {
    ...ENGINE,
    ...(o.refresh && {
      tick(g, now) {
        const moved = ENGINE.tick(g, now);
        rewarded(g);
        return moved;
      },
      execute(g, actor, c, now) {
        const said = ENGINE.execute(g, actor, c, now);
        rewarded(g);
        return said;
      },
    }),
    turn(g, d, revision, now) {
      if (o.listen !== false && d) {
        const scene = sceneOf(g, d, project(g, observations), now);
        if (scene) scenes.push(scene);
      }
      return ENGINE.turn(g, d, revision, now);
    },
  };
  const m = startMatch(settingsOf(o));
  const began = m.now;
  const events: MatchEvent[] = [];
  while (!m.ending)
    for (const e of step(m, engine)) {
      events.push(e);
      if (e.type !== 'say' || o.listen === false) continue;
      const audience = m.game.players
        .filter((p) => !p.departed)
        .map((p) => p.id);
      const at = {
        round: o.seed,
        transcript: o.seed,
        consent: 1,
        phase: m.game.phase,
        day: m.game.day,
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
    ending: JSON.stringify(m.ending),
    length: m.now - began,
  };
}
