import {
  role,
  uuid,
  type Game,
  type HeldUse,
  type Command,
  type MessageCard,
  type Player,
} from '../types.ts';
import { requireThat } from '../../http/response.ts';
export { requireThat };
export function person(g: Game, id: unknown) {
  const p = g.players.find((p) => p.id === id);
  requireThat(p, 'Player not found.');
  return p;
}
export const nameOf = (g: Game, id: string) =>
  id === 'storyteller'
    ? 'the Storyteller'
    : g.players.find((p) => p.id === id)?.name || 'Nobody';
/** A guess in words: "Player 3 as Halo", or the role alone. */
export const guessLine = (g: Game, x: { player: string; role: string }) =>
  (x.player ? `${nameOf(g, x.player)} as ` : '') +
  (role(x.role)?.name ?? x.role);
/** "uses Priest: Wren": the ability Wukong uses, and on whom. */
export function usedLine(g: Game, use: HeldUse) {
  const on = [
    use.target && nameOf(g, use.target),
    use.also?.length &&
      `free: ${use.also.map((id) => nameOf(g, id)).join(', ')}`,
    ...(use.guesses ?? []).map((x) => guessLine(g, x)),
  ].filter(Boolean);
  const name = role(use.role)?.name ?? use.role;
  return `uses ${name}${on.length ? `: ${on.join(', ')}` : ''}`;
}
// A Drunk curse impairs for the whole game; a Fractured player is impaired on
// nights they use the role they were not dealt (Horrors of Fearville).
export const healthy = (p: Player) =>
  !p.poisoned &&
  p.role !== 'drunk' &&
  !p.drunk &&
  !p.feared &&
  p.curse !== 'drunk' &&
  !(p.fracturedTonight && p.fracturedTonight !== p.role);
// Players who must never learn which ability they use: an Amnesiac, a
// Fractured player and a Lost Soul (retired). Night choice task keys start
// with the role id, so these players see and post back an opaque key.
export const masksTaskKey = (p: Player) =>
  p.curse === 'amnesiac' || p.curse === 'fractured' || p.role === 'lostsoul';
/** The night choice key a player sees and posts back. */
export const MASKED_TASK = 'choice';
export const shownTaskKey = (p: Player, key: string) =>
  masksTaskKey(p) ? MASKED_TASK : key;
/**
 * Which Tonight card a private answer belongs to: the game, the night and
 * the task key as its player sees it (masked for an Amnesiac, so the key
 * never names their role).
 */
export const choiceAnswerKey = (g: Game, p: Player, key: string) =>
  `${g.gameStartedAt ?? 0}:${g.night}:${shownTaskKey(p, key)}`;
export const evil = (p: Player) =>
  ['minion', 'demon'].includes(role(p.role)?.team || '');
// Travelers are neutral: neither good nor evil.
export const alignment = (p: Player): 'good' | 'evil' | 'neutral' =>
  evil(p) ? 'evil' : role(p.role)?.team === 'traveler' ? 'neutral' : 'good';
export function log(g: Game, text: string, at: number, visible = false) {
  g.log.push({ id: uuid(), text, at, public: visible });
}
export function message(
  g: Game,
  to: string,
  text: string,
  at: number,
  kind: 'chat' | 'info' | 'correction' = 'info',
  from = 'host',
) {
  requireThat(text.length <= 12000, 'Message is too long.');
  g.messages.push({
    id: uuid(),
    from,
    to,
    text,
    at,
    kind,
    ...(to.startsWith('channel:') && g.hms?.channel
      ? { participants: [g.hms.channel.a, g.hms.channel.b] }
      : {}),
  });
}
/** Tells one player something the game wrote, with the card it is shown as. */
export function tell(
  g: Game,
  to: string,
  text: string,
  card: MessageCard,
  at: number,
) {
  message(g, to, text, at);
  g.messages.at(-1)!.card = card;
}
export function clean(x: unknown, max = 500) {
  return (
    typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean'
      ? String(x)
      : ''
  )
    .trim()
    .slice(0, max);
}
export function override(c: Command) {
  return !!c.override;
}
export function enforce(condition: unknown, message: string, c: Command) {
  requireThat(
    condition || override(c),
    message + ' Use a Storyteller override if needed.',
  );
}
/** Everyone who may answer the open vote. */
export function eligibleVoters(g: Game) {
  return g.players.filter(
    (p) => p.id !== g.active?.target && !p.departed && (p.alive || p.ghost),
  );
}
/** The most votes among these ballots, with enough to count. */
function leading(ballots: Game['ballots']) {
  const eligible = ballots.filter(
    (b) => b.count !== undefined && b.count >= b.threshold,
  );
  const max = Math.max(0, ...eligible.map((b) => b.count!));
  return eligible.filter((b) => b.count === max);
}
export function candidate(g: Game) {
  let top = leading(g.ballots);
  // A leader who died in a supernova leaves the day to whoever is voted on
  // after it, never to somebody who had fewer votes than they did.
  const nova = g.hms?.supernova;
  if (nova?.day === g.day && top.some((b) => nova.dead.includes(b.target))) {
    const later = leading(g.ballots.filter((b) => !nova.voted.includes(b.id)));
    if (later.length) top = later;
  }
  return {
    target: top.length === 1 ? top[0].target : '',
    count: top[0]?.count ?? 0,
    tied: top.length > 1,
  };
}
/**
 * Whether the server runs the table, with nobody to press a button: it moves
 * the day on when a phase's time is up and closes a vote that has every
 * answer. With a human Storyteller a phase stays open at 0:00, its passed
 * deadline kept, until they start the next one.
 */
export const runsItself = (g: Game) => !!(g.director || g.automatic);
