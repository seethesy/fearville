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
import {
  casesFrom,
  labCases,
  lookaheadReport,
} from '../lib/game/storyteller/lookahead.ts';
import { opportunityReport } from '../lib/game/storyteller/opportunities.ts';
import {
  AUTOMATIC_SETUPS,
  type AutomaticSetup,
} from '../lib/game/storyteller/setups.ts';
import { AUTOMATIC_SCRIPT } from '../lib/game/storyteller/table.ts';
import type { FakeTable } from './director-table.ts';
import { pilot, playOut, seat, start } from './pilot-table.ts';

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

const stepsOf = (table: FakeTable) =>
  table.events.flatMap((e) =>
    e.kind === 'step'
      ? [{ step: e.step, before: e.before, director: e.director }]
      : [],
  );
/**
 * For each table size, the first listed setup with a Librarian or a
 * Teacher, the roles whose clue is chosen.
 */
const hasClue = (s: AutomaticSetup) =>
  s.roles.some((id) => id === 'hoflibrarian' || id === 'teacher');
const RITE_SETUPS = AUTOMATIC_SETUPS.filter(
  (s, i, all) =>
    hasClue(s) &&
    all.findIndex((x) => x.players === s.players && hasClue(x)) === i,
);

/**
 * Plays every setup `GAMES_EACH` times each way, and one game per table
 * size with the Night Rite on and every vigil solving its puzzle, and
 * returns the reports.
 */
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
        await playOut(p, now, {
          execute: executed,
          // Vigilantes spend their kill in half of the games.
          ...(executed === 'others' && { kill: 2 }),
        });
        rehearsals.push({
          setup,
          executed,
          secret,
          steps: stepsOf(p.table),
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
  const rite: Rehearsal[] = [];
  for (const setup of RITE_SETUPS) {
    const [secret] = secretsFor(setup.id, 1, 'rehearse-rite');
    const p = pilot({ seats: setup.players, secret: () => secret });
    await p.table.act(seat(1), { action: 'automaticRite', enabled: true }, 900);
    await playOut(p, await start(p, 1_000), { execute: 'others', rite: true });
    rite.push({
      setup,
      executed: 'others',
      secret,
      steps: stepsOf(p.table),
      game: p.table.game,
      director: p.table.record,
    });
  }
  const played = (r: Rehearsal, source: 'rehearsal' | 'rite') =>
    casesFrom({
      name: `${r.setup.id} ${r.secret}`,
      source,
      steps: r.steps,
    });
  return {
    rehearsals,
    rite,
    report: coverageReport(rehearsals, concentration),
    opportunities: opportunitiesOf(rehearsals),
    lookahead: lookaheadReport([
      ...labCases(),
      ...rehearsals.flatMap((r) => played(r, 'rehearsal')),
      ...rite.flatMap((r) => played(r, 'rite')),
    ]),
  };
}
