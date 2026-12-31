'use client';
import { useId, useRef, useState, type CSSProperties } from 'react';
import { Ear, EarOff, Megaphone } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { useCallView, useVoice, type Voice } from '@/hooks/use-voice';
import type { CallView } from '@/lib/voice/call';
import { nameList } from './house-actions.ts';
import { speakerName } from './status.ts';
import { CAST_NOTICE, MicButton } from './voice-bar.tsx';
import { VoiceSettings } from './voice-settings.tsx';
import { personState, voiceStatus } from './voice-words.ts';

/** Phones that keep the volume to their own buttons ignore a page's. */
let adjustable: boolean | undefined;
function canSetVolume() {
  if (adjustable === undefined) {
    const player = new Audio();
    player.volume = 0.5;
    adjustable = player.volume === 0.5;
  }
  return adjustable;
}

/**
 * One person in voice, with what this reader can do about hearing them. A row
 * has one button, so that twenty people stay readable on a phone.
 */
function Person({
  game,
  seat,
  voice,
  view,
}: {
  game: GameView;
  seat: string;
  voice: Voice;
  view: CallView;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const me = seat === game.me;
  const name = speakerName(game.players, seat);
  const silenced = view.silenced.includes(seat);
  const blocked = !!game.blockedChatSenders?.includes(seat);
  const volume = Math.round((view.volumes[seat] ?? 1) * 100);
  const silence = (
    <button
      type="button"
      className="row-action"
      aria-label={silenced ? `Hear ${name} again` : `Mute ${name} for me`}
      onClick={() => {
        setOpen(false);
        voice.call.silence(seat, !silenced);
      }}
    >
      {silenced ? 'Hear again' : 'Mute for me'}
    </button>
  );
  return (
    <li data-talking={(!me && view.talking.includes(seat)) || undefined}>
      <span className="house-person">
        {name}
        {me && ' (you)'}
        <small> {blocked ? 'Blocked' : personState(view, seat, me)}</small>
      </span>
      {view.joined && !me && !blocked && (
        <>
          {silenced || !canSetVolume() ? (
            silence
          ) : (
            <button
              type="button"
              className="row-action"
              aria-expanded={open}
              aria-controls={id}
              aria-label={`Adjust ${name}`}
              onClick={() => setOpen(!open)}
            >
              Adjust
            </button>
          )}
          {open && !silenced && (
            <div id={id} className="voice-volume">
              <input
                type="range"
                aria-label={`Volume of ${name}`}
                aria-valuetext={`${volume}%`}
                min="0"
                max="100"
                step="5"
                value={volume}
                style={{ '--fill': `${volume}%` } as CSSProperties}
                onChange={(e) =>
                  voice.call.setVolume(seat, Number(e.target.value) / 100)
                }
              />
              <span aria-hidden="true">{volume}%</span>
              {silence}
            </div>
          )}
        </>
      )}
    </li>
  );
}

/** Up to this many people stand open; more are folded, so that what is written
    below them stays close. */
const FOLDED_FROM = 7;

/** Who is in voice here. A folded list still says who is speaking. */
function People({
  game,
  voice,
  view,
}: {
  game: GameView;
  voice: Voice;
  view: CallView;
}) {
  const { here } = game.online!.voice!;
  if (!here.length) return null;
  const list = (
    <ul className="house-occupants" aria-label="In voice here">
      {here.map(({ seat }) => (
        <Person key={seat} {...{ game, seat, voice, view }} />
      ))}
    </ul>
  );
  if (here.length < FOLDED_FROM) return list;
  const talking = here
    .filter(({ seat }) => seat !== game.me && view.talking.includes(seat))
    .map(({ seat }) => speakerName(game.players, seat));
  return (
    <>
      {view.joined && (
        <p className="voice-talking" data-talking={!!talking.length}>
          {talking.length
            ? `Speaking: ${nameList(talking)}`
            : 'Nobody is speaking'}
        </p>
      )}
      <details className="voice-people">
        <summary>In voice here ({here.length})</summary>
        {list}
      </details>
    </>
  );
}

/**
 * Voice in the conversation the seat is in, between the houses and what is
 * written: who can hear this person, their microphone, and who is there.
 * Everything here is optional; the conversation works in writing alone, and
 * nothing said is kept.
 */
export function VoicePanel({
  game,
  session,
}: {
  game: GameView;
  session?: string;
}) {
  const voice = useVoice();
  const view = useCallView(voice);
  const [settings, setSettings] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  const id = useId();
  if (!voice || !game.online?.voice) return null;
  const { call } = voice;
  const { broadcast } = game.online.voice;
  const place = game.online.place !== 'none';
  // These buttons go away when they are pressed. Focus goes to the line that
  // says what came of it.
  const join = () => {
    call.join();
    line.current?.focus();
  };
  const leave = () => {
    call.leave();
    line.current?.focus();
  };
  return (
    <section className="voice" aria-labelledby={id + 'title'}>
      <div className="houses-head">
        <h3 id={id + 'title'}>Voice</h3>
        {!view.joined && (
          <button
            type="button"
            className="secondary"
            disabled={!place || !session}
            aria-describedby={id + 'line'}
            onClick={join}
          >
            Join voice
          </button>
        )}
      </div>
      {broadcast && !game.host && (
        <output className="voice-cast-line">
          <Megaphone aria-hidden="true" />
          <strong>
            {CAST_NOTICE}
            {!view.joined && ' Join voice to listen.'}
          </strong>
        </output>
      )}
      <p className="hint" id={id + 'line'} ref={line} tabIndex={-1}>
        <output>{voiceStatus(game, session, view)}</output>
      </p>
      {view.notice && (
        <div className="notice" aria-live="polite">
          <span>{view.notice}</span>
          <button
            type="button"
            aria-label="Dismiss update"
            onClick={() => call.dismiss()}
          >
            Dismiss
          </button>
        </div>
      )}
      {(view.error || view.micError) && (
        <p className="error" role="alert">
          {view.error || view.micError}
        </p>
      )}
      {view.joined && (
        <div className="house-actions">
          {view.state === 'failed' ? (
            <button type="button" className="secondary" onClick={join}>
              Try again
            </button>
          ) : (
            <MicButton game={game} describedBy={id + 'line'} />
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
          <button
            type="button"
            className="secondary"
            aria-pressed={view.deaf}
            aria-label="Deafen"
            onClick={() => call.setDeaf(!view.deaf)}
          >
            {view.deaf ? (
              <EarOff aria-hidden="true" />
            ) : (
              <Ear aria-hidden="true" />
            )}
            {view.deaf ? 'Deafened' : 'Deafen'}
          </button>
          <button
            type="button"
            className="secondary"
            aria-haspopup="dialog"
            aria-label="Voice settings"
            onClick={() => setSettings(true)}
          >
            Settings
          </button>
          <button type="button" className="secondary" onClick={leave}>
            Leave voice
          </button>
        </div>
      )}
      <People {...{ game, voice, view }} />
      <p className="hint">Nothing said in voice is recorded or written down.</p>
      {settings && (
        <VoiceSettings voice={voice} onClose={() => setSettings(false)} />
      )}
    </section>
  );
}
