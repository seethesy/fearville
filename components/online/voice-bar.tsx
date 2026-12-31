'use client';
import { useId, useRef } from 'react';
import { Megaphone, Mic, MicOff } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { useCallView, useVoice } from '@/hooks/use-voice';
import { TalkButton, type TalkWords } from './talk-button.tsx';
import { voiceStatus } from './voice-words.ts';

export const MIC_WORDS: TalkWords = {
  on: 'Turn microphone on',
  off: 'Turn microphone off',
  hold: 'Hold to talk',
  held: 'Talking',
};
/** What everyone reads while the Storyteller speaks to everyone. */
export const CAST_NOTICE = 'The Storyteller is speaking to everyone.';

/** The microphone's button, wherever it stands. */
export function MicButton({
  game,
  describedBy,
}: {
  game: GameView;
  describedBy?: string;
}) {
  const voice = useVoice();
  const view = useCallView(voice);
  if (!voice) return null;
  const Icon = view.mic === 'on' ? Mic : MicOff;
  return (
    <TalkButton
      state={view.mic}
      hold={voice.hold}
      words={MIC_WORDS}
      icon={<Icon aria-hidden="true" />}
      disabled={
        !view.speak ||
        view.deaf ||
        view.casting !== 'off' ||
        !game.online?.voice?.speak
      }
      describedBy={describedBy}
      set={(on) => voice.call.setMic(on)}
    />
  );
}

/**
 * Voice on every screen of the table but the Village Square's own, the end of
 * a game too: who can hear this person now, with the microphone and the way
 * out beside it. While the microphone is on it stays in view as the page
 * scrolls. It also says that the Storyteller is speaking to everyone, to those
 * who have not joined voice too.
 */
export function VoiceBar({
  game,
  session,
}: {
  game: GameView;
  session?: string;
}) {
  const voice = useVoice();
  const view = useCallView(voice);
  const line = useId();
  const words = useRef<HTMLOutputElement>(null);
  const cast = !!game.online?.voice?.broadcast && !game.host;
  if (!voice || (!view.joined && !cast && view.casting === 'off')) return null;
  const { call } = voice;
  // The button goes away with the press, and focus to what came of it.
  const join = () => {
    call.join();
    words.current?.focus();
  };
  return (
    <section
      className="voice-bar"
      aria-label="Voice"
      data-live={view.mic === 'on' || view.casting !== 'off' || undefined}
    >
      <output id={line} ref={words} tabIndex={-1} className="voice-bar-lines">
        {cast && (
          <strong className="voice-cast-line">
            <Megaphone aria-hidden="true" />
            {CAST_NOTICE}
            {!view.joined && ' Join voice to listen.'}
          </strong>
        )}
        {view.casting !== 'off' ? (
          <strong className="voice-cast-line">
            <Megaphone aria-hidden="true" />
            You are speaking to everyone who joined voice.
          </strong>
        ) : (
          view.joined && <span>{voiceStatus(game, session, view)}</span>
        )}
      </output>
      <div className="voice-bar-actions">
        {view.casting !== 'off' ? (
          <button
            type="button"
            className="danger button-small"
            onClick={() => call.setCast(false)}
          >
            Stop speaking
          </button>
        ) : view.joined ? (
          <>
            {(view.state === 'on' || view.state === 'joining') && (
              <MicButton game={game} describedBy={line} />
            )}
            {view.waitsForTap && (
              <button
                type="button"
                className="secondary"
                onClick={() => call.play()}
              >
                Turn sound on
              </button>
            )}
            {view.state === 'failed' && (
              <button type="button" className="secondary" onClick={join}>
                Try again
              </button>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() => call.leave()}
            >
              Leave voice
            </button>
          </>
        ) : (
          <button type="button" className="secondary" onClick={join}>
            Join voice
          </button>
        )}
      </div>
    </section>
  );
}
