// A finished game in a few lines: who played, who won and what happened each
// night and day. It is what a person reads to say how much fun a game looked,
// so nothing here comes from the score, its parts or anybody's marks.
import { headline } from './markdown.ts';
import { curseName, listed, roleName, type Side } from './entries.ts';
import type { MatchEvent } from './events.ts';
import { capital } from './figures.ts';
import type { GameLog } from './log.ts';

export type Summary = {
  result: string;
  players: {
    name: string;
    role: string;
    curse: string;
    side: Side;
    end: string;
  }[];
  days: { title: string; lines: string[] }[];
};

type Of<T extends MatchEvent['type']> = MatchEvent & { type: T };
const only = <T extends MatchEvent['type']>(
  events: readonly MatchEvent[],
  type: T,
) => events.filter((e): e is Of<T> => e.type === type);
/** How often each seat comes up, the most often first. */
const counted = (seats: readonly string[]) =>
  [...Map.groupBy(seats, (s) => s)]
    .map(([seat, all]) => [seat, all.length] as const)
    .toSorted((a, b) => b[1] - a[1]);
const line = (title: string, parts: readonly string[]) =>
  parts.length ? [`${title}: ${parts.join(', ')}.`] : [];
const stop = (text: string) => capital(text.replace(/[.]?$/, '.'));

type Who = { name: (id: string) => string; holds: (id: string) => string };
/** The deaths of one night or day, and the ones that were stopped. */
const deaths = (events: readonly MatchEvent[], { holds }: Who) =>
  only(events, 'death')
    .filter((e) => e.cause !== 'execution')
    .map((e) =>
      e.died
        ? `${holds(e.seat)} dies.`
        : `${holds(e.seat)} is attacked and lives.`,
    );
function night(events: readonly MatchEvent[], who: Who): string[] {
  const tells = only(events, 'tell').filter((e) => e.seat);
  const told = (so: boolean) =>
    tells.filter((e) => e.true === so).map((e) => who.holds(e.seat));
  const effects = tells.flatMap((e) => e.effects);
  const what = (kind: string) => effects.filter((e) => e.what === kind);
  const died = deaths(events, who);
  return [
    ...line('Told something true', told(true)),
    ...line('Told something false', told(false)),
    ...line(
      'Feared',
      what('feared').map((e) => who.name(e.seat)),
    ),
    ...line(
      'Cursed',
      what('cursed').map(
        (e) => `${who.name(e.seat)} (${curseName(e.curse ?? '')})`,
      ),
    ),
    ...(died.length ? died : ['Nobody dies.']),
  ];
}
function day(events: readonly MatchEvent[], who: Who): string[] {
  const said = only(events, 'say');
  const claims = said.flatMap((e) =>
    e.claim?.kind === 'role'
      ? [
          `${who.name(e.seat)} (${roleName(e.claim.role)}${e.honest === false ? ', a lie' : ''}${e.to ? ', in private' : ''})`,
        ]
      : [],
  );
  const accused = said.flatMap((e) =>
    e.claim?.kind === 'accuse' ? [e.claim.target] : [],
  );
  const suspects = only(events, 'beliefs').flatMap((e) =>
    e.seats.flatMap((s) => (s.knows || !s.top[0] ? [] : [s.top[0].seat])),
  );
  const [most] = counted(suspects);
  const ballots = only(events, 'ballot');
  // Everybody alive votes on every ballot of a day, so one number will do.
  const needed = new Set(ballots.map((e) => e.needed));
  return [
    // Somebody who tells several people in turn says it once here.
    ...line('Say who they are', [...new Set(claims)]),
    ...line(
      'Accused',
      counted(accused).map(([seat, n]) => `${who.name(seat)} (${n})`),
    ),
    ...only(events, 'ruling').map(
      (e) =>
        `${who.name(e.seat)} declares a ${e.what} on ${who.name(e.target)}. ${e.works ? 'It works.' : 'It does not work.'}`,
    ),
    ...line(
      needed.size === 1 ? `Votes, with ${[...needed][0]} needed` : 'Votes',
      ballots.map(
        (e) =>
          `${who.name(e.target)} ${e.count}${needed.size === 1 ? '' : ` (${e.needed} needed)`}`,
      ),
    ),
    ...only(events, 'execution').map((e) =>
      e.seat
        ? `${who.holds(e.seat)} is executed.`
        : `Nobody is executed. ${stop(e.why)}`,
    ),
    ...deaths(events, who),
    ...(most
      ? [
          `Most suspected: ${who.name(most[0])}, by ${most[1]} of ${suspects.length}.`,
        ]
      : []),
  ];
}

export function summaryOfGame(log: GameLog): Summary {
  const seats = new Map(log.seats.map((s) => [s.id, s]));
  const name = (id: string) => seats.get(id)?.name ?? id;
  const who: Who = {
    name,
    holds: (id) => `${name(id)} (${roleName(seats.get(id)?.role ?? '')})`,
  };
  const parts = Map.groupBy(
    log.events.filter((e) => e.phase !== 'ended'),
    (e) => `${e.phase === 'night' ? 'Night' : 'Day'} ${e.cycle}`,
  );
  const { winner, reason, neutral } = log.result;
  return {
    result: `${headline(log)}: ${reason}.${
      winner !== 'jester' && neutral.length
        ? ` ${listed(neutral.map(name))} ${neutral.length === 1 ? 'wins' : 'win'} too.`
        : ''
    }`,
    players: log.seats.map((s, i) => {
      const { alive, how, died } = log.result.seats[i];
      return {
        name: s.name,
        role: s.role,
        curse: s.curse,
        side: s.side,
        end: alive ? 'Alive' : `${capital(how)}, ${died}`,
      };
    }),
    days: [...parts].map(([title, events]) => ({
      title,
      lines: title.startsWith('Night') ? night(events, who) : day(events, who),
    })),
  };
}
