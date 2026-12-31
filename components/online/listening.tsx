'use client';
// Whether the AI Storyteller may read what is said to everyone, which every
// player decides for themselves and which is never needed to play. Players
// are asked in the lobby, with what is read and what becomes of it before
// the answer; during a game one line says whether it is on, and any player
// can stop it for the whole game with one tap.
import { useSwitch } from '@/components/remote-switches';
import { useTableOnline } from '@/hooks/use-table-actions';
import { INFLUENCE_TERMS, LISTENING_TERMS } from '@/lib/game/online/listening';
import type { GameView } from '@/lib/game/view';
import { useHouseAction } from './house-actions.ts';
import { ActionButton } from './houses.tsx';

const WHAT_IS_READ =
  'If every player agrees, the AI Storyteller reads what is said to everyone in the Village Square during the next game: the claims, and messages in English. It never reads houses, notes or night choices.';
/** What a player agrees to, in full, before the button. */
export const LISTENING_NOTICE = [
  WHAT_IS_READ,
  'It keeps no copy of it, and in this test nothing it reads changes the game. Any player can stop it at any time, for the whole game. If one player does not agree, you all play the same game without it.',
];
/** The same where what is said may break a near tie between two clues. */
export const INFLUENCE_NOTICE = [
  WHAT_IS_READ,
  'In this test, what you say can make a small difference to a game that is not rated. When a Librarian or a Teacher learns something true and several truths would do about equally well, the AI Storyteller may choose one about a player the table openly disagrees about. Nothing else in the game changes.',
  'It keeps no copy of what is said, and does not tell anyone when this happened. Any player can stop it at any time, for the whole game; a clue already given stays. If one player does not agree, you all play the same game without it.',
];
/** The notices this app can show, by the name an answer gives them. */
const NOTICES: Readonly<Record<string, readonly string[]>> = {
  [LISTENING_TERMS]: LISTENING_NOTICE,
  [INFLUENCE_TERMS]: INFLUENCE_NOTICE,
};

/** The lobby's question, and the organizer's way to ask it. */
export function ListeningQuestion({ game }: { game: GameView }) {
  const connected = useTableOnline();
  const { run, pending, error } = useHouseAction();
  const pilot = useSwitch('ai');
  const reading = useSwitch('ai.text');
  const open = pilot && reading;
  const organizer = !!game.storyteller?.organizer;
  const asked = game.online?.listening;
  // Someone who agreed can always take it back, also while it is closed.
  if (!game.online || !(open ? asked || organizer : asked?.agreed)) return null;
  const { transcript } = game.online;
  // An answer names the notice it was read under. The table refuses it when
  // that is not the one it asks under, as in an app that does not know it.
  const terms =
    asked?.terms && NOTICES[asked.terms] ? asked.terms : LISTENING_TERMS;
  const off = !connected || !!pending;
  return (
    <section className="listening" aria-labelledby="listening-title">
      <h3 id="listening-title">May the AI Storyteller read public claims?</h3>
      {asked ? (
        <>
          {NOTICES[terms].map((text) => (
            <p key={text}>{text}</p>
          ))}
          <p className="hint">
            <output>
              {asked.agreed ? 'You agreed. ' : ''}
              {asked.count} of {asked.players} players have agreed.
            </output>
          </p>
        </>
      ) : (
        <p>
          This is a closed test for invited accounts. Ask, and every player
          decides for themselves here in the lobby.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="listening-actions">
        {asked && (
          <ActionButton
            className="secondary"
            pending={pending === 'agreeListening'}
            disabled={off}
            onClick={() =>
              void run({
                action: 'agreeListening',
                agree: !asked.agreed,
                transcript,
                terms,
              })
            }
          >
            {asked.agreed ? 'Take back my agreement' : 'I agree'}
          </ActionButton>
        )}
        {organizer && open && (
          <ActionButton
            className={asked ? 'quiet-link' : 'secondary'}
            pending={pending === 'automaticListening'}
            disabled={off}
            onClick={() =>
              void run({
                action: 'automaticListening',
                enabled: !asked,
                version: game.version,
              })
            }
          >
            {asked ? 'Stop asking the players' : 'Ask the players'}
          </ActionButton>
        )}
      </div>
    </section>
  );
}

/** During a game: whether it is on, and the way to stop it. */
export function ListeningStatus({ game }: { game: GameView }) {
  const connected = useTableOnline();
  const { run, pending, error } = useHouseAction();
  const listening = game.online?.listening;
  if (!listening || listening.state === 'asking') return null;
  const on = listening.state === 'on';
  return (
    <div className="listening-status">
      <p className="hint">
        <output>
          {on
            ? `The AI Storyteller reads what is said to everyone here${listening.terms === INFLUENCE_TERMS ? ', and it can make a small difference to a clue' : ''}. Every player agreed to it.`
            : 'The AI Storyteller does not read what is said in this game.'}
        </output>
      </p>
      {on && (
        <ActionButton
          className="quiet-link"
          pending={pending === 'agreeListening'}
          disabled={!connected || !!pending}
          onClick={() => void run({ action: 'agreeListening', agree: false })}
        >
          Stop it for this game
        </ActionButton>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
