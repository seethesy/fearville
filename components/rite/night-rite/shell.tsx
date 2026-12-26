'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameView } from '@/lib/game/view';
import type { RiteView, RitePuzzleView } from '@/lib/rite/view';
import { vigilNames } from '@/lib/rite/types';
import { playSound } from '@/components/hub/sound';
import { haptic } from '@/lib/native/bridge';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { slideLength, slideSound } from '@/lib/rite/motion';
import { optimisticPuzzle } from '@/lib/rite/optimistic';
import { RiteSetup } from './setup.tsx';
import { Escape } from './escape.tsx';
import { Laboratory } from './laboratory.tsx';
import { Case } from './case.tsx';
import { Divination } from './divination.tsx';
import { HostVigil } from './vigil.tsx';
import { useVigilSolve, VigilResult } from './result.tsx';
import { SolvedBurst } from '@/components/rite/solved-moment';
import { EscapeEnding } from '@/components/rite/escape-ending';
import { boardSolved } from '@/lib/rite/board';
import type { SoundEvent } from '@/lib/sound/events';
export type Reply = {
  rite: RiteView;
  serverNow: number;
  version: number;
  error?: string;
  summary?: string;
};
/**
 * Sends a Rite action. Resolves true when the server accepted it, and false
 * when it was refused (or a ritual faltered), so the board can show where.
 */
export type Send = (
  action: string,
  payload?: Record<string, unknown>,
) => Promise<boolean>;
/** The sound of each accepted puzzle move, on the acting player's device. The
 * laboratory's shelves sound their own pours. */
const MOVE_SOUNDS: Partial<Record<string, SoundEvent>> = {
  riteBoardMove: 'rite.move.escape',
  riteNotes: 'rite.move.sphinx',
  riteGridSubmit: 'rite.move.sphinx',
  riteRitualPick: 'rite.move.ritual',
  riteRitualPerform: 'rite.move.ritual',
};
/** What a refused action says, whether this device or the server refused it. */
const REFUSED = 'That action could not be completed.';
/** A ruined lab seen this soon after this device's own failed move is it. */
const OWN_FAILURE = 1500;

export function NightRite({
  game,
  mode = 'play',
}: {
  game: GameView;
  mode?: 'play' | 'setup';
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [prediction, setPrediction] = useState<RitePuzzleView | null>(null);
  const sending = useRef(false);
  const [reply, setReply] = useState<Reply>({
      rite: game.rite,
      serverNow: game.serverNow,
      version: game.version,
    }),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const latest = useRef(reply);
  const [clock, setClock] = useState(() => ({
    now: Date.now(),
    offset: game.serverNow - Date.now(),
  }));
  useEffect(() => {
    const timer = setInterval(
      () => setClock((old) => ({ ...old, now: Date.now() })),
      250,
    );
    return () => clearInterval(timer);
  }, []);
  const apply = useCallback((next: Reply) => {
    if (
      next.version > latest.current.version ||
      (next.version === latest.current.version &&
        next.serverNow >= latest.current.serverNow)
    ) {
      latest.current = next;
      const now = Date.now();
      setClock({ now, offset: next.serverNow - now });
      setReply(next);
    }
  }, []);
  useEffect(() => {
    apply({
      rite: game.rite,
      version: game.version,
      serverNow: game.serverNow,
    });
  }, [game.rite, game.version, game.serverNow, apply]);
  // A refusal is announced in the alert below, with the error cue and
  // vibration; the board shows which piece and what blocked it. A failed
  // attempt (a ruined brew, a faltering ritual) and a ruined lab another
  // member caused have their own sounds on the same error path.
  const failedAt = useRef(0);
  const fail = useCallback(
    (message: string, event: SoundEvent = 'rite.illegal') => {
      setError(message);
      if (
        event !== 'rite.timeout' ||
        Date.now() - failedAt.current > OWN_FAILURE
      )
        playSound(event, undefined, { fallback: 'error' });
      if (event !== 'rite.timeout') failedAt.current = Date.now();
      haptic('error');
    },
    [],
  );
  const send: Send = async (action, payload = {}) => {
    if (sending.current || !online) return false;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const current = latest.current;
      const before =
        current.rite && !current.rite.host ? current.rite.puzzle : null;
      const early = before && optimisticPuzzle(before, { action, ...payload });
      if (early) setPrediction(early);
      const response = await actionFetch('/api/rite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          version: current.version,
          epoch: current.rite?.epoch,
          night: game.night,
          ...(game.sandboxHost && !game.host ? { pov: game.me } : {}),
          ...payload,
        }),
      });
      const next: Reply = await response.json();
      if (!response.ok) throw Error(next.error || REFUSED);
      apply(next);
      setNotice(next.summary ?? '');
      if (
        next.summary?.includes('falters') ||
        next.summary?.includes('ruined')
      ) {
        fail(next.summary, 'puzzle.failed');
        return false;
      }
      if (!game.host) {
        haptic('tap');
        const move = MOVE_SOUNDS[action];
        if (move)
          playSound(
            move,
            undefined,
            before?.blocks && early?.blocks
              ? slideSound(slideLength(before.blocks, early.blocks))
              : undefined,
          );
      }
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : REFUSED);
      return false;
    } finally {
      sending.current = false;
      setPrediction(null);
      setBusy(false);
    }
  };
  const r = reply.rite;
  const own = r && !r.host ? (prediction ?? r.puzzle) : null;
  const deadline = own?.vote?.deadline || own?.deadline || r?.windowEnd;
  const seconds = deadline
    ? Math.max(0, Math.ceil((deadline - clock.now - clock.offset) / 1000))
    : null;
  const { done, onRest, solving, phase, ending, live } = useVigilSolve(
    own,
    r && !r.host ? `${game.code}:${r.epoch}:${r.squad.id}` : '',
  );
  const result = own && r && (
    <VigilResult
      own={own}
      rite={`${game.code}:${r.epoch}`}
      {...{ solving, live }}
    />
  );
  const previous = useRef<{
    ruined?: string;
    phase?: string;
    vote?: string;
    result?: string;
  } | null>(null);
  useEffect(() => {
    const was = previous.current;
    previous.current = {
      ruined: own?.ruined,
      phase: own?.phase,
      vote: own?.vote?.id,
      result: own?.voteResult?.id,
    };
    if (!was) return;
    if (own?.phase === 'turn' && was.phase === 'wait')
      playSound('rite.turn.start', undefined, { fallback: 'phase' });
    if (own?.ruined && own.ruined !== was.ruined) fail(REFUSED, 'rite.timeout');
    // The lab's undo or reset vote, on every device of the vigil.
    const vigil = r && !r.host ? `${game.code}:${r.epoch}` : '';
    if (own?.vote && own.vote.id !== was.vote)
      playSound('rite.vote.open', `${vigil}:${own.vote.id}`);
    if (own?.voteResult && own.voteResult.id !== was.result)
      playSound('rite.vote.result', `${vigil}:${own.voteResult.id}:result`);
  }, [own, fail, r, game.code]);
  if (!game.host && !r) return null;
  // With the Night Rite off, the Storyteller's game shows nothing of it.
  if (mode === 'play' && r?.host && !r.enabled && !r.squads.length) return null;
  const names = r?.host ? vigilNames(r.squads) : [];
  if (
    mode === 'setup' &&
    (!game.host ||
      !r?.host ||
      !(
        game.phase === 'lobby' ||
        (r.status === 'dormant' && game.night < r.config.opensNight)
      ))
  )
    return null;
  return (
    <section className="night-rite" aria-label="Night Rite">
      <header className="rite-heading">
        <h2>
          {mode === 'setup'
            ? 'Night vigil setup'
            : r?.status === 'complete'
              ? 'The Rite is complete.'
              : r && !r.host
                ? r.squad.title
                : 'Keep the candles burning.'}
        </h2>
      </header>
      {seconds !== null && (
        <p className="rite-state" role="timer">
          <span className="figure">{seconds}s</span> remaining
        </p>
      )}
      {r?.host ? (
        <>
          {mode === 'setup' &&
            (game.phase === 'lobby' ||
              (r.status === 'dormant' && game.night < r.config.opensNight)) && (
              <RiteSetup
                key={JSON.stringify([r.config, r.plans])}
                game={game}
                config={r.config}
                plans={r.plans}
                issues={r.issues}
                send={send}
                busy={busy || !online}
              />
            )}
          {mode === 'play' && r.preparing && (
            <p className="rite-state">Preparing the vigils’ puzzles…</p>
          )}
          {mode === 'play' && r.squads.length > 0 && (
            <div className="rite-host" data-tutorial="rite-host">
              <p>
                {r.squads.filter((s) => s.completeNight).length} of{' '}
                {r.squads.length} vigils complete · {r.needed} needed
              </p>
              {r.squads.map((s, i) => (
                <HostVigil
                  key={s.id}
                  name={names[i]}
                  squad={s}
                  game={game}
                  send={send}
                  busy={busy || !online}
                />
              ))}
              {r.status === 'open' && game.phase === 'night' && (
                <button
                  className="secondary"
                  disabled={busy || !online}
                  onClick={() => void send('riteForce')}
                >
                  Close Rite now
                </button>
              )}
            </div>
          )}
        </>
      ) : mode === 'setup' ? null : (
        r && (
          <>
            <p className="rite-meta">
              {game.phase === 'night'
                ? `Night ${game.night}`
                : `Day ${game.day}`}{' '}
              · Your vigil of {r.squad.members.length}
            </p>
            <div className="rite-roster">
              {r.squad.members.map((m) => (
                <span key={m.id} className={m.id === game.me ? 'you' : ''}>
                  <b>{m.name.charAt(0)}</b>
                  {m.id === game.me ? 'You' : m.name}
                </span>
              ))}
            </div>
            {!own ? (
              <p className="rite-state">
                {r.redealing
                  ? 'Your puzzle is preparing. Plan with your vigil.'
                  : `Your puzzle opens on night ${r.opensNight}. Meet your vigil and plan together.`}
              </p>
            ) : (
              <>
                {own.phase === 'lock' && (
                  <p className="rite-state">
                    Finish your character task. Your puzzle opens shortly.
                  </p>
                )}
                {own.phase === 'wait' && (
                  <p className="rite-state">
                    Waiting for your turn. Keep this screen open.
                  </p>
                )}
                {own.phase === 'locked' && (
                  <p className="rite-state">
                    Sealed for tonight. Wait for dawn.
                  </p>
                )}
                {own.phase === 'day' && (
                  <p className="rite-state">
                    Plan together by day. Act when night falls.
                  </p>
                )}
                {done && own.type !== 'board' && result}
                <div
                  className="rite-board"
                  data-solved={done || undefined}
                  data-pattern={own.type}
                  data-solving={solving || undefined}
                >
                  {solving && <SolvedBurst />}
                  {own.type === 'board' && (
                    <Escape
                      puzzle={own}
                      send={send}
                      busy={busy || !online}
                      onBlocked={() => fail(REFUSED)}
                      // Another member's board can be older than the solve:
                      // the scene shows only what this one holds.
                      ending={
                        <EscapeEnding
                          phase={phase}
                          clear={boardSolved(own.blocks ?? [])}
                        />
                      }
                    />
                  )}
                  {own.type === 'lab' && (
                    <Laboratory
                      puzzle={own}
                      send={send}
                      busy={busy || !online}
                      onPicked={() => setError('')}
                      onRefused={fail}
                      onRest={onRest}
                    />
                  )}
                  {own.type === 'grid' && (
                    <Case
                      key={`${r.epoch}:${game.me}`}
                      name={`${game.code}:${r.epoch}:${r.squad.id}:${game.me}`}
                      puzzle={own}
                      send={send}
                      busy={busy || !online}
                    />
                  )}
                  {own.type === 'ritual' && (
                    <Divination
                      puzzle={own}
                      send={send}
                      busy={busy || !online}
                      name={(id) =>
                        game.players.find((p) => p.id === id)?.name ?? 'Player'
                      }
                    />
                  )}
                </div>
                {/* Below an Escape board, once its ending is over: the board
                    stays put while the scene plays on it. */}
                {done && own.type === 'board' && !ending && result}
              </>
            )}
          </>
        )
      )}
      {error && (
        <p className="rite-error" role="alert">
          {error}
        </p>
      )}
      {notice && !error && <output className="rite-notice">{notice}</output>}
    </section>
  );
}
