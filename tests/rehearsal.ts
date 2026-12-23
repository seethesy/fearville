// Rehearses every setup the server deals from fixed secrets, for the
// coverage report and the test that keeps it current. Each game runs at
// the pilot table (a migrated database, accounts, the result sync), each
// seat answering from its own view.
import { chooseSetup } from '../lib/game/storyteller/deal.ts';
import {
  concentrationFor,
  coverageReport,
  type Rehearsal,
} from '../lib/game/storyteller/coverage.ts';
import { opportunityReport } from '../lib/game/storyteller/opportunities.ts';
import { AUTOMATIC_SETUPS } from '../lib/game/storyteller/setups.ts';
import { AUTOMATIC_SCRIPT } from '../lib/game/storyteller/table.ts';
import { pilot, playOut, start } from './pilot-table.ts';

/** Games per setup and way of voting. */
export const GAMES_EACH = 4;
/** Deals per setup for the concentration count. */
export const CONCENTRATION_SECRETS = 300;

/** The first `count` secrets whose draw lands on the setup `id`. */
export function secretsFor(id: string, count: number, word: string) {
  const players = AUTOMATIC_SETUPS.find((s) => s.id === id)!.players;
  const out: string[] = [];
  for (let i = 0; out.length < count; i++) {
    const s = `${word}-${i}`;
    if (chooseSetup(s, players)?.id === id) out.push(s);
  }
  return out;
}

/** The opportunity report of the same rehearsals. */
export const opportunitiesOf = (rehearsals: readonly Rehearsal[]) =>
  opportunityReport(
    rehearsals.map((r) => ({
      setup: r.setup.id,
      script: r.game.script ?? AUTOMATIC_SCRIPT,
      game: r.game,
      opportunities: r.director?.opportunities ?? [],
      facts: r.director?.facts ?? [],
      budget: r.director?.tuning?.budget?.round ?? 0,
    })),
  );

/** Plays every setup `GAMES_EACH` times each way and returns the reports. */
export async function rehearse(gamesEach = GAMES_EACH) {
  const rehearsals: Rehearsal[] = [];
  for (const setup of AUTOMATIC_SETUPS)
    for (const executed of ['others', 'monster'] as const)
      for (const secret of secretsFor(
        setup.id,
        gamesEach,
        `rehearse-${executed}`,
      )) {
        const p = pilot({ seats: setup.players, secret: () => secret });
        const now = await start(p, 1_000);
        await playOut(p, now, { execute: executed });
        rehearsals.push({
          setup,
          executed,
          secret,
          steps: p.table.events.flatMap((e) =>
            e.kind === 'step' ? [{ step: e.step, before: e.before }] : [],
          ),
          game: p.table.game,
          director: p.table.record,
        });
      }
  const concentration = AUTOMATIC_SETUPS.map((setup) =>
    concentrationFor(
      setup,
      secretsFor(setup.id, CONCENTRATION_SECRETS, 'spread'),
    ),
  );
  return {
    rehearsals,
    report: coverageReport(rehearsals, concentration),
    opportunities: opportunitiesOf(rehearsals),
  };
}
