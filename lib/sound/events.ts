// The sound events the app can ask for, one per row of the inventory in
// docs/audio/sfx-events.md (tests/sound-events.test.ts keeps the two in
// step). An event sounds only when public/audio/sfx/ holds a file named
// after it (`<event>.wav` or `<event>.mp3`); with no file it is silent. An
// event may also have numbered variants (`<event>.<n>.mp3`) to choose from.

/**
 * Each event's minimum gap in milliseconds: a repeat of the same event
 * sooner than this is dropped, so quick taps and puzzle moves do not stack
 * into noise. Events that happen once per occurrence keep the default.
 */
const DEFAULT_GAP = 150;

export const SOUND_EVENTS = {
  'app.open': DEFAULT_GAP,
  'page.change': 120,
  'ui.tap': 80,
  'ui.toggle': 250,
  'seat.claim': DEFAULT_GAP,
  'game.start': DEFAULT_GAP,
  'role.reveal': DEFAULT_GAP,
  'night.start': DEFAULT_GAP,
  'dawn.announce': DEFAULT_GAP,
  'dusk.start': DEFAULT_GAP,
  'phase.change': DEFAULT_GAP,
  'timer.warning': DEFAULT_GAP,
  'timer.expire': DEFAULT_GAP,
  'timer.alarm': DEFAULT_GAP,
  'nomination.open': DEFAULT_GAP,
  'vote.cast.self': DEFAULT_GAP,
  'vote.cast.public': 250,
  'ballot.result': DEFAULT_GAP,
  'execution.confirm': DEFAULT_GAP,
  'death.public': DEFAULT_GAP,
  'death.public.second': 100,
  'death.private': DEFAULT_GAP,
  'death.stroke': 100,
  'vigilante.shot': DEFAULT_GAP,
  'plank.slam': 300,
  'declaration.publish': DEFAULT_GAP,
  'message.received': 400,
  'night.choice.request': DEFAULT_GAP,
  'rite.turn.start': DEFAULT_GAP,
  'rite.move.escape': 90,
  'rite.move.lab': 90,
  'rite.fill.lab': DEFAULT_GAP,
  'rite.move.sphinx': 90,
  'rite.move.ritual': 90,
  // Crack the Case. Clues and squares are tapped fast: each tap sounds.
  'case.note': 40,
  'case.clue.cross': 40,
  'case.clue.wipe': 40,
  // Board edits are already distinct. Soul strokes schedule every square.
  'souls.soul': 0,
  'souls.grave': 0,
  'souls.step': 0,
  'souls.back': 0,
  'souls.cancel': 0,
  'puzzle.shudder': 0,
  'souls.link': 0,
  'souls.win': 0,
  'souls.reset': 0,
  'souls.switch': 0,
  'seal.stone': 0,
  'seal.step': 0,
  'seal.back': 0,
  'seal.cancel': 0,
  'seal.lift': 0,
  'seal.link': 0,
  'seal.win': 0,
  'seal.reset': 0,
  'seal.switch': 0,
  // Spellcaster: one for each animation, by the same name.
  'spell.first': 0,
  'spell.join': 0,
  'spell.drag': 0,
  'spell.back': 0,
  'spell.embers': 0,
  'spell.irons': 0,
  'spell.fireflies': 0,
  'spell.ring': 0,
  'spell.last': 0,
  'spell.quill': 0,
  'spell.burn': 0,
  'spell.seep': 0,
  'spell.carry': 0,
  'spell.wrong': 0,
  'spell.glint': 0,
  'spell.hop': 0,
  'spell.coals': 0,
  'spell.extra': 0,
  'spell.stir': 0,
  'spell.dunk': 0,
  'spell.trade': 0,
  'spell.line': 0,
  'spell.open': 0,
  'spell.win': 0,
  'spell.concede': 0,
  'case.wrong': 300,
  'rite.illegal': 300,
  'rite.timeout': 300,
  'rite.vote.open': DEFAULT_GAP,
  'rite.vote.result': DEFAULT_GAP,
  // The slider itself asks once a change, so none is dropped.
  'puzzle.level': 0,
  'puzzle.solved': DEFAULT_GAP,
  'puzzle.failed': 300,
  'rite.complete': DEFAULT_GAP,
  'game.end.good': DEFAULT_GAP,
  'game.end.evil': DEFAULT_GAP,
  'game.end.jester': DEFAULT_GAP,
  'game.end.traveler': DEFAULT_GAP,
  'mvp.vote': DEFAULT_GAP,
  'tutorial.open': 400,
  'error.action': 400,
  'connection.lost': 1000,
  'connection.restored': 1000,
  'host.timer.pause': DEFAULT_GAP,
  'host.task.resolve': DEFAULT_GAP,
  'host.role.assign': 250,
  'host.override': DEFAULT_GAP,
} as const satisfies Record<string, number>;

export type SoundEvent = keyof typeof SOUND_EVENTS;

/**
 * The events the soundtrack dips under, so they are heard clearly over it:
 * outcomes, reveals and calls to act. Taps, page knocks, puzzle moves and the
 * like are left out, or the music would keep dipping.
 */
export const OVER_MUSIC: ReadonlySet<SoundEvent> = new Set<SoundEvent>([
  'app.open',
  'game.start',
  'role.reveal',
  'night.start',
  'dawn.announce',
  'dusk.start',
  'phase.change',
  'timer.warning',
  'timer.expire',
  'nomination.open',
  'ballot.result',
  'execution.confirm',
  'death.public',
  'death.public.second',
  'death.stroke',
  'vigilante.shot',
  'plank.slam',
  'declaration.publish',
  'rite.turn.start',
  'rite.timeout',
  'rite.vote.open',
  'rite.vote.result',
  'puzzle.solved',
  'puzzle.failed',
  'spell.win',
  'case.wrong',
  'rite.complete',
  'game.end.good',
  'game.end.evil',
  'game.end.jester',
  'game.end.traveler',
]);

export function isSoundEvent(name: string): name is SoundEvent {
  return Object.hasOwn(SOUND_EVENTS, name);
}

/** The folder, under the site root, that holds the event files. */
export const SOUND_FOLDER = '/audio/sfx';

/** File types an event file may have, in the order one is preferred. */
export const SOUND_TYPES = ['wav', 'mp3'] as const;

/** An event's plain file (`ui.tap`) or a numbered variant (`rite.move.lab.2`). */
export type SoundName = SoundEvent | `${SoundEvent}.${number}`;

function isSoundName(name: string): name is SoundName {
  return isSoundEvent(name.replace(/\.[1-9]\d*$/, ''));
}

/**
 * The URL of each sound in the folder. Names that are not `<event>` or
 * `<event>.<n>` with a known type and a known event are left out; where a
 * sound has both types, the WAV wins (no encoder padding at its start).
 */
export function soundFileMap(files: readonly string[]) {
  const map = new Map<SoundName, string>();
  for (const type of SOUND_TYPES)
    for (const file of files) {
      if (!file.endsWith(`.${type}`)) continue;
      const name = file.slice(0, -type.length - 1);
      if (isSoundName(name) && !map.has(name))
        map.set(name, `${SOUND_FOLDER}/${file}`);
    }
  return map;
}

/** The sounds of the puzzles, which a table in one room does not hear: they
 * would tell who plays one. */
export const isPuzzleSound = (event: string) =>
  /^(rite|case|puzzle|souls|seal|spell)\./.test(event);
