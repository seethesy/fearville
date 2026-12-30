import {
  dealtRoles,
  role,
  AUTOMATIC_MIN_SEATS,
  type Game,
  type Actor,
  type Field,
  type Control,
} from '../types.ts';
import { eligibleVoters } from '../engine.ts';
import { hmsControls } from '../hms-view.ts';
import { check, select, overrideFields, input, voteChoice } from './fields.ts';
import { claimControls } from './claims.ts';
import { hostPhaseControls } from './host.ts';
import { nominationControls } from './nominations.ts';
import { hostSeatControls } from './seats.ts';
import { automaticLobbyIssue, organizes } from '../storyteller/table.ts';
export function controls(g: Game, a: Actor, now = Date.now()): Control[] {
  const SR = dealtRoles(g);
  const roleOptions = SR.map((r) => ({ value: r.id, label: r.name }));
  const ps = g.players
    .slice()
    .sort((a, b) => a.seat - b.seat)
    .map((p) => ({
      value: p.id,
      label: `${p.seat}. ${p.name}${a.host && p.role ? ` (${role(p.role)?.name ?? p.role})` : ''}`,
    }));
  const result: Control[] = [];
  const add = (
    action: string,
    title: string,
    description: string,
    fields: Field[] = [],
    danger = false,
  ) =>
    result.push({
      action,
      title,
      description,
      fields:
        a.host &&
        action !== 'edit' &&
        !fields.some((f) => f.key === 'phaseToken')
          ? [
              ...fields,
              {
                key: 'phaseToken',
                label: '',
                type: 'hidden',
                value: `${g.day}:${g.night}:${g.phase}`,
              },
            ]
          : fields,
      danger,
    });
  if (!a.host && g.phase === 'lobby') {
    const me = g.players.find((p) => p.id === a.id);
    if (me?.seat)
      add(
        'leaveSeat',
        'Leave Seat',
        'Release your seat and stay in the lobby.',
      );
    else if (me) {
      const open = Array.from(
        {
          // Seats for everyone who has joined, at least a table's fewest. A
          // table the server runs stops admitting people at its most.
          length: Math.max(
            g.automatic ? AUTOMATIC_MIN_SEATS : 5,
            g.players.length,
            ...g.players.map((p) => p.seat),
          ),
        },
        (_, i) => i + 1,
      )
        .filter((seat) => !g.players.some((p) => p.seat === seat))
        .map((seat) => ({ value: String(seat), label: `Seat ${seat}` }));
      add('claimSeat', 'Claim a seat', 'Choose an open place at the table.', [
        select('seat', 'Open seat', open, open[0]?.value),
      ]);
    }
  }
  organizerControls(g, a, result, add);
  hostPhaseControls(g, a, SR, ps, result, add, now);
  claimControls(g, a, ps, add, result);
  hmsControls(g, a, ps, add);
  if (a.host)
    for (const c of result) if (waitsForStoryteller(c)) c.waiting = true;
  const me = g.players.find((p) => p.id === a.id);
  if (
    g.phase === 'nomination' &&
    (a.host || (me?.alive && !g.nominators.includes(a.id)))
  )
    add(
      'nominate',
      a.host ? 'Enter a nomination' : 'Make a nomination',
      'Each living player may nominate once per day; each player may be nominated once per day.',
      [
        ...(a.host
          ? [
              select(
                'by',
                'Nominator',
                ps.filter((o) =>
                  g.players.some(
                    (p) =>
                      p.id === o.value &&
                      p.alive &&
                      !p.departed &&
                      !g.nominators.includes(p.id),
                  ),
                ),
                '',
                true,
              ),
            ]
          : []),
        select(
          'target',
          'Nominee',
          ps.filter(
            (o) =>
              !g.nominees.includes(o.value) &&
              g.players.some((p) => p.id === o.value && p.alive && !p.departed),
          ),
          '',
          true,
        ),
        ...(a.host ? overrideFields : []),
      ],
    );
  if (a.host) nominationControls(g, add);
  const voters = eligibleVoters(g);
  if (
    g.phase === 'voting' &&
    voters.length &&
    (a.host || voters.some((p) => p.id === a.id))
  )
    add(
      'vote',
      'Cast your vote',
      'Votes are public and can change until voting closes. The nominee cannot vote. A dead player spends their token only on a counted yes.',
      [
        ...(a.host
          ? [
              select(
                'player',
                'Player',
                ps.filter((o) => voters.some((p) => p.id === o.value)),
                voters[0]?.id,
              ),
            ]
          : []),
        select(
          'yes',
          'Vote',
          [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
            { value: 'null', label: 'Abstain' },
          ],
          voteChoice(g.active?.votes, a.host ? voters[0]?.id : a.id),
        ),
      ],
    );
  // A table the server runs has nobody to write to.
  if (!g.automatic)
    add(
      'chat',
      a.host ? 'Message a player' : 'Message Storyteller',
      'Private conversation. Keep the app open to receive replies.',
      [
        ...(a.host
          ? [
              select(
                'to',
                'Recipient',
                [
                  { value: 'all', label: 'Everyone (public announcement)' },
                ].concat(ps),
                'all',
              ),
            ]
          : []),
        { ...input('text', 'Message', '', 'textarea'), required: true },
      ],
    );
  hostSeatControls(g, a, SR, ps, roleOptions, add);
  // At a table the server runs, the organizer takes the group back.
  if (g.phase === 'ended' && (!(g.automatic || g.director) || organizes(g, a)))
    add(
      'returnLobby',
      'Return to lobby',
      'Keep this lobby, its players, and seat order for another game. The completed game remains available as a recap.',
    );
  return result;
}

// What the table waits for: a declaration a player has made, the one a
// Vengeful player owes, the new target of an Executioner, the lover of a new
// Star-crossed player, whose curse a Red Tulip breaks, and whom Isis revives
// where too many died at once. A form that only records what might still be
// declared is not one.
const waitsForStoryteller = (c: Control) =>
  [
    'ruleClaim',
    'hagDeclare',
    'newTarget',
    'eclipseFalls',
    'tulipHolder',
    'newLover',
    'isisRevives',
  ].includes(c.action);

type Add = (
  action: string,
  title: string,
  description: string,
  fields?: Field[],
  danger?: boolean,
) => void;
// The organizer's own controls at a table the server runs. None can name
// a seat, a role or a choice: each sends a command with no arguments, but
// for the cancellation, which names the stop it was offered for.
function organizerControls(g: Game, a: Actor, result: Control[], add: Add) {
  if (!organizes(g, a)) return;
  if (g.phase === 'lobby') {
    const rite = !!g.rite?.config.enabled;
    add(
      'automaticRite',
      rite ? 'Play without the Night Rite' : 'Play the Night Rite',
      rite
        ? 'The next game has no puzzles at night.'
        : 'From the second night every player solves a puzzle with a small vigil, drawn at random when the game starts. If enough vigils finish, spent abilities come back and some characters learn again the next night.',
      [{ key: 'enabled', label: '', type: 'hidden', value: !rite }],
    );
    add(
      'startAutomatic',
      'Start the game',
      'The AI Storyteller deals every seat a private character and the first night begins. Nobody sees another seat’s character, and that includes you.',
    );
    const issue = automaticLobbyIssue(g);
    if (issue) result[result.length - 1].reason = issue;
  }
  if (g.director?.pause?.reason === 'integrity')
    add(
      'directorRetry',
      'Try again',
      'The AI Storyteller stopped and could not go on. Ask it to check the game and carry on from where it stopped.',
    );
  const pause = g.director?.pause;
  if (pause?.lapsed)
    add(
      'cancelRound',
      'Cancel this round',
      'The game cannot go on. Cancelling ends it for everyone now: nobody wins, no characters are revealed and nothing is recorded. Everyone keeps their seat for a new game. This cannot be undone.',
      [
        { key: 'pause', label: '', type: 'hidden', value: pause.id },
        check('confirm', 'End this round for everyone with no result'),
      ],
      true,
    );
}
