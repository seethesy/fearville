// Which device is the table's speaker. The game is played in one room, so a
// sound the whole table witnesses (nightfall, a death, a phase change) plays
// on one device only: the Storyteller's. In the Sandbox that is the
// Storyteller's own view, not a player's view of the same table. A player's
// phone plays only its own feedback (a tap, a page change, a puzzle move, the
// role reveal); an admin watching a live table plays nothing of the table.

type Viewer = {
  /** This device is the Storyteller (lib/game/view/player.ts). */
  host: boolean;
  /** An admin watching a live table, read-only. */
  observer?: boolean;
};

/** Whether this device plays the table's sounds. */
export function isTableSpeaker(game: Viewer | null | undefined) {
  return !!game?.host && !game.observer;
}
