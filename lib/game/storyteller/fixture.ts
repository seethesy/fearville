// The eight-seat Lanterns example the clue comparison runs on: a fixed deal
// with made-up seat ids, built through the ordinary Storyteller commands.
// Offline and test data only. No table is ever seated from it.
import { execute, nightChoiceTask, tasks } from '../engine.ts';
import { presetById } from '../hof/presets.ts';
import { newGame, newPlayer, type Game } from '../types.ts';
import { AUTOMATIC_HOST_NAME, newAutomaticGame } from './table.ts';

const HOST = { id: 'host', host: true };
/** The Lanterns roles, in the example's seat order (seat 1 first). */
export const LANTERNS_ROLES = [
  'hoflibrarian',
  'watchman',
  'teacher',
  'drifter',
  'detective',
  'carpenter',
  'succubus',
  'monster',
];
export const LANTERNS_MASKS = ['doctor', 'judge', 'vigilante'];
/** Seat `n` of the example is `s<n>`. */
export const seatId = (n: number) => 's' + n;

/**
 * The example dealt and on its first night: the Amnesiac Carpenter on seat
 * 6, the Detective's Sinful Villager on seat 2 (the Watchman) and three
 * unused masks. The Succubus has already chosen the Drifter for tonight.
 * `roles` moves the same roles to other seats and `amnesiac` names another
 * Villager role to carry the curse.
 */
export function lanternsFixture(
  now = 1,
  roles: readonly string[] = LANTERNS_ROLES,
  amnesiac = 'carpenter',
): Game {
  const g = newGame('LANTRN', 'Storyteller');
  g.assignmentSeed = 'lanterns-example';
  g.players = roles.map((_, i) => ({
    ...newPlayer('Seat ' + (i + 1), i + 1),
    id: seatId(i + 1),
  }));
  execute(
    g,
    HOST,
    { action: 'choosePreset', preset: lanternsPreset().id },
    now,
  );
  roles.forEach((id, i) =>
    execute(
      g,
      HOST,
      { action: 'assignRole', player: seatId(i + 1), role: id },
      now,
    ),
  );
  const seatOf = (id: string) => seatId(roles.indexOf(id) + 1);
  execute(
    g,
    HOST,
    {
      action: 'start',
      curse_amnesiac: seatOf(amnesiac),
      redHerring: seatOf('watchman'),
      bluff1: LANTERNS_MASKS[0],
      bluff2: LANTERNS_MASKS[1],
      bluff3: LANTERNS_MASKS[2],
    },
    now,
  );
  const succubus = seatOf('succubus');
  const visit = nightChoiceTask(g, succubus)!;
  execute(
    g,
    { id: succubus, host: false },
    {
      action: 'nightChoice',
      task: visit.key,
      round: visit.round,
      target: seatOf('drifter'),
    },
    now,
  );
  return g;
}
/** The seat that organizes the example when the server runs it. */
export const ORGANIZER = seatId(1);
/** The account the example's organizer rights belong to. */
export const ORGANIZER_ACCOUNT = 'organizer-account';
/**
 * The example at a table the server runs: the same deal, with `organizer`
 * as the seat that made the table.
 */
export function organizedLanterns(
  now = 1,
  roles: readonly string[] = LANTERNS_ROLES,
  amnesiac = 'carpenter',
  organizer = ORGANIZER,
): Game {
  const g = lanternsFixture(now, roles, amnesiac);
  g.hostName = AUTOMATIC_HOST_NAME;
  g.automatic = { organizer, account: ORGANIZER_ACCOUNT };
  return g;
}
/**
 * A full lobby at a table the server runs, before any deal: `players`
 * people on seats 1 to `players` with the ids `s1` onwards, made by the
 * player on `organizer`'s seat. `name` gives each seat's display name.
 */
export function standardLobby(
  players: number,
  organizer = 1,
  name: (seat: number) => string = (seat) => 'Seat ' + seat,
  account = ORGANIZER_ACCOUNT,
): Game {
  const { game, player } = newAutomaticGame('LANTRN', name(organizer), account);
  player.id = seatId(organizer);
  player.seat = organizer;
  game.automatic = { organizer: player.id, account };
  for (let seat = 1; seat <= players; seat++)
    if (seat !== organizer)
      game.players.push({ ...newPlayer(name(seat), seat), id: seatId(seat) });
  return game;
}
/** The eight-seat lobby of the Lanterns example. */
export const lanternsLobby = (
  organizer = 1,
  name?: (seat: number) => string,
  account?: string,
) => standardLobby(LANTERNS_ROLES.length, organizer, name, account);
function lanternsPreset() {
  const preset = presetById('horrors-8-lanterns');
  if (!preset) throw Error('The Lanterns preset is missing.');
  return preset;
}
/**
 * Resolves the night tasks before `key` as the Storyteller would, once the
 * night-choice window has closed at `now`.
 */
export function resolveUntil(g: Game, key: string, now: number) {
  for (;;) {
    const task = tasks(g).find((t) => !t.done);
    if (!task || task.key === key) return task;
    const choice = g.nightChoices?.[task.key];
    execute(
      g,
      HOST,
      {
        action: 'night',
        task: task.key,
        night: g.night,
        ...(choice && { target: choice.target, choiceId: choice.id }),
      },
      now,
    );
  }
}
