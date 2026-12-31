'use client';
// The Tonight card once a night choice is sent: the chosen players (or the
// choice made), "Sent to the Storyteller", and the Storyteller's answer once
// it is in the player's own messages. One layout for every role; the role
// shows only as its icon beside the title, as the player's own view names it.
import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { AbilityMark, markLength } from '@/components/ability-mark';
import { PlayerAvatar } from '@/components/player-avatar';
import type { AbilityKind } from '@/lib/game/ability-kinds';
import { useRoleName } from '@/components/role-text';
import { role as roleDef } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import {
  chosenPlayers,
  sentTimeline,
  type Prompt,
  type SentChoice,
} from './tonight.ts';

/** What a choice that names no player made, in words. */
function madeLines(
  prompt: Prompt,
  choice: SentChoice,
  nameOf: (id: string) => string,
) {
  const lines: string[] = [];
  if (choice.pass) return ['You passed.'];
  const picked = prompt.pick?.options.find((o) => o.value === choice.pick);
  if (picked) lines.push(picked.label);
  if (prompt.guesses === 'roles')
    lines.push(...(choice.guesses ?? []).map((x) => nameOf(x.role)));
  // Where each of Vayu's visitors goes.
  for (const v of prompt.visitors ?? []) {
    const to = choice.sends?.find((x) => x.visitor === v.id)?.to;
    const name = prompt.options.find((p) => p.id === to)?.name;
    lines.push(name ? `${v.name} goes to ${name}.` : `${v.name} comes to you.`);
  }
  const use = choice.use;
  if (use) {
    const name = (id?: string) =>
      prompt.options.find((p) => p.id === id)?.name ?? '';
    const on = [
      name(use.target),
      ...(use.guesses ?? []).map((x) =>
        x.player ? `${name(x.player)} as ${nameOf(x.role)}` : nameOf(x.role),
      ),
      ...(use.also ?? []).map(name),
    ].filter(Boolean);
    const says = [nameOf(use.role), on.join(', ')].filter(Boolean).join(': ');
    lines.push(
      `${choice.target ? 'If the visit leaves you free, you' : 'You'} use ${says}.`,
    );
  }
  if (choice.text) lines.push(`“${choice.text}”`);
  if (choice.flag && prompt.flag) lines.push(prompt.flag);
  if (!lines.length && !chosenPlayers(choice).length && !choice.guesses?.length)
    lines.push('Confirmed.');
  return lines;
}

export function NightChoiceSent({
  game,
  prompt,
  choice,
  answers,
  playing,
  answerPlaying,
  kind,
}: {
  game: GameView;
  prompt: Prompt;
  choice: SentChoice;
  /** The Storyteller's private answers to this card, oldest first. */
  answers: { id: string; text: string }[];
  /** The send is playing on this device (never on a reload). */
  playing: boolean;
  /** The newest answer is arriving on this device. */
  answerPlaying: boolean;
  /** The ability's kind: its mark is drawn on each chosen avatar (or
   * beside the choice made). None for a masked choice. */
  kind: AbilityKind | null;
}) {
  const mark = (index: number, count: number) =>
    kind && <AbilityMark kind={kind} index={index} count={count} />;
  const roleName = useRoleName();
  const ids = chosenPlayers(choice);
  const nameOf = (r: string) => roleName(r, roleDef(r)?.name ?? r);
  const guess = (id: string) => {
    const r = choice.guesses?.find((g) => g.player === id)?.role;
    if (r) return nameOf(r);
    return choice.also?.includes(id) ? 'No visit' : '';
  };
  const players = ids.map((id) => {
    const option = prompt.options.find((p) => p.id === id);
    const seat = game.players.find((p) => p.id === id);
    return {
      id,
      name: option?.name ?? seat?.name ?? '',
      avatar: seat?.avatar,
      backdrop: seat?.backdrop,
      sub: guess(id),
    };
  });
  const made = madeLines(prompt, choice, nameOf);
  const time = sentTimeline(players.length, markLength(kind));
  const automatic = !!game.automatic;
  return (
    <div
      className="ability-sent"
      data-play={playing || undefined}
      style={
        {
          '--ability-mark-at': `${time.mark}ms`,
          '--ability-status-at': `${time.status}ms`,
        } as CSSProperties
      }
    >
      {players.length > 0 && (
        <ul className="ability-targets" aria-label="Your choice">
          {players.map((p, i) => (
            <li
              key={p.id}
              className="ability-target"
              style={{ '--i': i } as CSSProperties}
            >
              <span className="ability-avatar">
                <PlayerAvatar
                  avatar={p.avatar}
                  backdrop={p.backdrop}
                  id={p.id}
                />
                {mark(i, players.length)}
              </span>
              <span className="ability-target-name">{p.name}</span>
              {p.sub && <span className="ability-target-sub">{p.sub}</span>}
            </li>
          ))}
        </ul>
      )}
      {made.length > 0 && (
        <div className="ability-made">
          <div>
            {made.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {!players.length && !choice.pass && (
            <span className="ability-mark-solo">{mark(0, 1)}</span>
          )}
        </div>
      )}
      <output className="ability-status">
        <Check aria-hidden="true" />
        {automatic ? 'Sent.' : 'Sent to the Storyteller'}
      </output>
      {answers.length > 0 && (
        <section
          className="ability-answer"
          aria-label={automatic ? 'The answer' : 'The Storyteller answers'}
          data-play={answerPlaying || undefined}
        >
          <p className="ability-answer-label">
            {automatic ? 'The answer' : 'The Storyteller answers'}
          </p>
          {answers.map((m) => (
            <p key={m.id} className="ability-answer-text">
              {m.text}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
