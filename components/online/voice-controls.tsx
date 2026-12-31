'use client';
import { useId, useState } from 'react';
import { Megaphone } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCallView, useVoice } from '@/hooks/use-voice';
import { MUTE_IN_GAME } from '@/lib/game/online';
import type { GameView } from '@/lib/game/view';
import { useHouseAction } from './house-actions.ts';
import { ActionButton } from './houses.tsx';
import { TalkButton, type TalkWords } from './talk-button.tsx';
import { voiceRows } from './voice-words.ts';

const CAST_WORDS: TalkWords = {
  on: 'Speak to everyone',
  off: 'Stop speaking to everyone',
  hold: 'Hold to speak to everyone',
  held: 'Speaking to everyone',
};

/**
 * The Storyteller's hand in voice, among their controls: speak to everyone in
 * voice at once, wherever they are, and mute players. Neither lets the
 * Storyteller hear a house.
 */
export function VoiceControls({
  game,
  connected,
}: {
  game: GameView;
  connected: boolean;
}) {
  const voice = useVoice();
  const view = useCallView(voice);
  const { run, pending, error, clearError } = useHouseAction();
  const [open, setOpen] = useState(false);
  const id = useId();
  const online = game.online;
  const control = online?.voice?.control;
  if (!voice || !online || !control) return null;
  const { transcript } = online;
  const night = online.place === 'none';
  const busy = !!pending || !connected;
  const lobby = game.phase === 'lobby';
  const rows = voiceRows(game.players, control);
  const mute = (player: string, muted: boolean) =>
    run(
      {
        action: muted ? 'muteVoice' : 'unmuteVoice',
        player,
        transcript,
      },
      'voice:' + player,
    );
  const everyone = (
    <ActionButton
      pending={pending === 'everyone'}
      disabled={busy}
      onClick={() =>
        void run(
          {
            action: control.everyone ? 'unmuteEveryone' : 'muteEveryone',
            transcript,
          },
          'everyone',
        )
      }
    >
      {control.everyone ? 'Let players speak again' : 'Mute every player'}
    </ActionButton>
  );
  return (
    <div className="voice-controls">
      <div className="house-actions">
        <TalkButton
          state={view.casting}
          hold={voice.hold}
          words={CAST_WORDS}
          icon={<Megaphone aria-hidden="true" />}
          disabled={night || !connected}
          describedBy={id + 'cast'}
          set={(on) => voice.call.setCast(on)}
        />
        <button
          type="button"
          className="secondary"
          aria-haspopup="dialog"
          onClick={() => {
            clearError();
            setOpen(true);
          }}
        >
          Players’ voices
        </button>
      </div>
      <p className="hint" id={id + 'cast'}>
        <output>
          {view.casting === 'on'
            ? 'You are speaking to everyone who joined voice, in the Square and in every house. You hear none of them through it.'
            : night
              ? 'Nobody can be spoken to at night.'
              : view.casting === 'off' && view.notice
                ? view.notice
                : 'Speaking to everyone reaches each player who joined voice, in the Square and in every house.'}
        </output>
      </p>
      {(control.everyone || control.muted.length > 0) && (
        <ul className="house-occupants" aria-label="Players who are muted">
          {control.everyone && (
            <li>
              <span className="house-person">Every player is muted</span>
              {everyone}
            </li>
          )}
          {control.muted.map((p) => (
            <li key={p.id}>
              <span className="house-person">
                {p.name}
                <small> Muted</small>
              </span>
              <ActionButton
                className="row-action"
                pending={pending === 'voice:' + p.id}
                disabled={busy}
                aria-label={`Lift the mute on ${p.name}`}
                onClick={() => void mute(p.id, false)}
              >
                Lift
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
      {error && !open && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !pending) setOpen(false);
        }}
      >
        <DialogContent className="action-dialog">
          <DialogHeader>
            <DialogTitle>Players’ voices</DialogTitle>
            <DialogDescription>
              A muted player can listen and cannot speak, in the Square and in
              every house, until you lift it or the game ends. Lifting a mute
              turns nobody’s microphone on. Only you and that player are told.
            </DialogDescription>
          </DialogHeader>
          <div className="house-actions">{everyone}</div>
          {rows.length ? (
            <ul className="house-occupants" aria-label="Players">
              {rows.map((p) => (
                <li key={p.id}>
                  <span className="house-person">
                    {p.name}
                    <small>
                      {' '}
                      {p.muted
                        ? 'Muted'
                        : p.joined
                          ? 'In voice'
                          : 'Not in voice'}
                    </small>
                  </span>
                  <ActionButton
                    className="row-action"
                    pending={pending === 'voice:' + p.id}
                    disabled={busy || (lobby && !p.muted)}
                    aria-describedby={
                      lobby && !p.muted ? id + 'lobby' : undefined
                    }
                    aria-label={
                      p.muted ? `Lift the mute on ${p.name}` : `Mute ${p.name}`
                    }
                    onClick={() => void mute(p.id, !p.muted)}
                  >
                    {p.muted ? 'Lift' : 'Mute'}
                  </ActionButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No players are at the table.</p>
          )}
          {lobby && rows.length > 0 && (
            <p id={id + 'lobby'} className="option-reason">
              {MUTE_IN_GAME}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setOpen(false)}
            >
              Done
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
