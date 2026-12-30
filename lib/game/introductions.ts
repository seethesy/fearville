import { messageCard, playersPart, rolesPart, words } from './message-card.ts';
import {
  role,
  uuid,
  isCelestialsScript,
  type CardPart,
  type Game,
} from './types.ts';

/** Keeps what a player is told on their first night for their character card. */
export function keepStartInformation(
  g: Game,
  player: string,
  task: string,
  text: string,
) {
  if (g.phase !== 'night') return;
  if (g.night !== 1 && !g.hms?.lateStart?.includes(player)) return;
  g.startTold ??= {};
  // A task told again corrects what it told before.
  const others = (g.startTold[player] ?? []).filter((t) => t.task !== task);
  g.startTold[player] = [...others, { task, text }];
}

/** What Evil learns of the Celestial on the first night. */
export const celestialLine = (g: Game) =>
  g.players.some((p) => p.role === 'celestial')
    ? 'A Celestial is in play.'
    : 'No Celestial is in play.';

// Only called when the Storyteller resolves the corresponding first-night task.
// Store the delivered information, rather than recomputing it after role changes.
export function deliverIntroduction(
  g: Game,
  task: 'minioninfo' | 'demoninfo',
  at: number,
) {
  const haunts = g.players.filter((p) => role(p.role)?.team === 'minion');
  const horrors = g.players.filter((p) => role(p.role)?.team === 'demon');
  const detailed = isCelestialsScript(g.script);
  const list = (players: typeof haunts, withRoles = false) =>
    players
      .map((p) => `${p.name}${withRoles ? ` (${role(p.role)?.name})` : ''}`)
      .join(', ') || 'None';
  const teamInfo =
    task === 'minioninfo'
      ? `Your Horror is ${list(horrors, detailed)}. Haunts: ${list(haunts)}.`
      : `Your Haunts: ${list(haunts, detailed)}.${g.players.length >= 7 ? ` Your Horror masks: ${g.bluffs.map((id) => role(id)?.name).join(', ')}.` : ''}`;
  const celestial = detailed ? ` ${celestialLine(g)}` : '';
  const named = (players: typeof haunts, label: string, withRoles = false) =>
    players.length
      ? playersPart(players, label, withRoles)
      : words(`${label}: None.`);
  const teamParts: CardPart[] =
    task === 'minioninfo'
      ? [named(horrors, 'Your Horror', detailed), named(haunts, 'Haunts')]
      : [
          named(haunts, 'Your Haunts', detailed),
          ...(g.players.length >= 7 && g.bluffs.length
            ? [rolesPart(g.bluffs, 'Your Horror masks')]
            : []),
        ];
  const recipients = task === 'demoninfo' ? horrors : haunts;
  g.nightIntroductions ??= {};
  for (const p of recipients.filter((p) => !p.departed)) {
    const id = uuid();
    const text = `You are ${task === 'demoninfo' ? 'the Horror' : 'a Haunt'} (${role(p.role)?.name}). ${teamInfo}${celestial}`;
    g.nightIntroductions[p.id] = { id, text };
    g.messages.push({
      id,
      from: 'host',
      to: p.id,
      text,
      at,
      kind: 'info',
      card: messageCard('Your team', [
        rolesPart(
          [p.role],
          `You are ${task === 'demoninfo' ? 'the Horror' : 'a Haunt'}`,
        ),
        ...teamParts,
        ...(celestial ? [words(celestial.trim())] : []),
      ]),
    });
    keepStartInformation(g, p.id, task, text);
  }
  return `${teamInfo}${celestial} Sent privately to ${task === 'demoninfo' ? 'the Horror' : 'Haunts'}.`;
}
