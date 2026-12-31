import { UserError } from '../../http/response.ts';
import {
  newOnline,
  uuid,
  type Actor,
  type Command,
  type Game,
} from '../types.ts';
import { keptVoice } from './voice.ts';

// Where a table plays: online, with the Village Square and houses, or in
// person, with no conversations in the app. The Storyteller changes it in any
// phase. It is a fact about the table, not a game decision: it takes no rewind
// snapshot and never enters the decision history, so undoing a decision leaves
// it as it is.

/** The action that switches a table between online and in person. */
export const SET_ONLINE = 'setOnline';

/** What the Storyteller's switch writes in the table's public log. */
const SWITCHED = {
  online: 'The Storyteller switched the table to online.',
  person: 'The Storyteller switched the table to in person.',
};

/**
 * Every conversation closes, with its voice: houses end and nothing said in
 * them is left.
 * The Village Square's transcript stays with the game, so a switch back in
 * the same game finds it and the game's recap has it. Returns whether
 * anything changed.
 */
export function meetInPerson(g: Game): boolean {
  if (!g.online) return false;
  const { transcript, restricted } = g.online;
  const voice = keptVoice(g);
  g.squareKept = {
    transcript,
    ...(restricted?.length && { restricted }),
    ...(voice && { voice }),
  };
  delete g.online;
  return true;
}

/**
 * The Village Square opens, with what this game already said in it and the
 * players whose chat is restricted or whose voice is muted. Returns whether anything changed.
 */
export function meetOnline(g: Game): boolean {
  if (g.online) return false;
  g.online = { ...newOnline(), ...g.squareKept };
  delete g.squareKept;
  return true;
}

/** The transcript of this game's Village Square, open or closed. */
export const squareTranscript = (g: Game): string | undefined =>
  g.online?.transcript ?? g.squareKept?.transcript;

/** Run the Storyteller's switch. The caller has checked the admin's one. */
export function setOnline(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string {
  if (!actor.host) throw new UserError('Only the Storyteller can do that.');
  if (g.sandbox || g.automatic)
    throw new UserError(
      'This table does not switch between online and in person.',
    );
  if (typeof c.online !== 'boolean')
    throw new UserError('Choose in person or online.');
  const text = c.online ? SWITCHED.online : SWITCHED.person;
  if (c.online ? meetOnline(g) : meetInPerson(g))
    g.log.push({ id: uuid(), text, at: now, public: true });
  return text;
}
