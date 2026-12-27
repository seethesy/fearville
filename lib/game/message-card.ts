// The cards of messages the game writes (MessageCard in types/state.ts). A
// message's plain text and its card are written side by side where it is
// sent, and the card only lays the same facts out: it never holds a player
// or a role the text doesn't name. The conversation draws the card; the
// messages list, notifications and the Tonight card keep the text.
import { glossarySegments } from './glossary.ts';
import {
  role,
  type CardPart,
  type CardPlayer,
  type Game,
  type MessageCard,
  type Player,
} from './types.ts';

export const words = (text: string): CardPart => ({ kind: 'text', text });

/** The players a message is about. With roles, each is shown with theirs. */
export function playersPart(
  players: Player[],
  label?: string,
  withRoles = false,
): CardPart {
  return {
    kind: 'players',
    ...(label && { label }),
    players: players.map((p) => cardPlayer(p, withRoles)),
  };
}
const cardPlayer = (p: Player, withRole = false): CardPlayer => ({
  id: p.id,
  name: p.name,
  ...(withRole && { role: p.role }),
});

/** A player by id, or nobody once they have left the table. */
export const seated = (g: Game, id: string) =>
  g.players.filter((p) => p.id === id);

export const rolesPart = (roles: string[], label?: string): CardPart => ({
  kind: 'roles',
  ...(label && { label }),
  roles,
});

/** What a player is told, said in words. */
export const answerPart = (text: string, label?: string): CardPart => ({
  kind: 'answer',
  ...(label && { label }),
  text: capital(text),
});
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The role a player is told, shown as the role itself. */
export const roleAnswer = (id: string, label?: string): CardPart => ({
  kind: 'answer',
  ...(label && { label }),
  text: role(id)?.name ?? id,
  roles: [id],
});

const listed = (text: string) => text.split(', ').filter(Boolean);

/**
 * An answer that lists players by name, as the Storyteller confirmed it.
 * The names become players only when each one is a single player here; an
 * answer in other words, or "nobody", stays words.
 */
export function namesAnswer(g: Game, given: string, label?: string): CardPart {
  const found = listed(given).map((name) => {
    const holders = g.players.filter((p) => p.name === name);
    return holders.length === 1 ? cardPlayer(holders[0]) : null;
  });
  const players = found.filter((p) => p !== null);
  return {
    ...(answerPart(given || 'Nobody', label) as CardPart & { kind: 'answer' }),
    ...(players.length && players.length === found.length && { players }),
  };
}

/** An answer that lists roles by name, looked up among `among`. */
export function rolesAnswer(
  given: string,
  among: readonly { id: string; name: string }[],
  label?: string,
): CardPart {
  const found = listed(given).map((name) => among.find((r) => r.name === name));
  const roles = found.flatMap((r) => (r ? [r.id] : []));
  return {
    ...(answerPart(given || 'None', label) as CardPart & { kind: 'answer' }),
    ...(roles.length && roles.length === found.length && { roles }),
  };
}

export const messageCard = (
  title: string,
  parts: CardPart[],
  hints: string[] = [],
): MessageCard => ({ title, parts, ...(hints.length && { hints }) });

// Which terms say most about what an ability does, the likeliest questions
// first. Being told something ("learn") is what the message itself shows.
const TERMS = ['save', 'fear', 'curse', 'mask', 'declare', 'neighbor'];
// The Horrors that kill at night, whom a save can stop.
const NIGHT_KILLERS = [
  'monster',
  'wraith',
  'ghoul',
  'werewolf',
  'dreameater',
  'miasma',
  'supernova',
];
const TOLD = /\b(learns?|told|tells?)\b/i;

/**
 * Up to two glossary terms to offer under a message about this role's
 * ability: visiting first, then a save for a Horror who kills or fear for a
 * role that is told something, then the other terms its ability uses. Only
 * the role decides, so a feared or Drunk player sees the same ones.
 */
export function abilityHints(id: string): string[] {
  const ability = role(id)?.description ?? '';
  const used = glossarySegments(ability).flatMap((s) =>
    typeof s === 'string' ? [] : [s.id],
  );
  const hints = [
    ...(used.includes('visit') ? ['visit'] : []),
    ...(NIGHT_KILLERS.includes(id) ? ['save'] : []),
    ...(TOLD.test(ability) ? ['fear'] : []),
    ...TERMS.filter((term) => used.includes(term)),
  ];
  return [...new Set(hints)].slice(0, 2);
}
