'use client';
import { playSound } from '@/components/hub/sound';
import { haptic } from '@/lib/native/bridge';
import { useAccount } from '@/components/hub/account-context';
import { useKeepAwake } from '@/hooks/use-keep-awake';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { noteTable } from '@/lib/crash-reports/client';
import { newestView } from '@/lib/game/live';
import type { GameView } from '@/lib/game/view';
import type { Control, SetupStep } from '@/lib/game/types';
import type { TablePage } from './player-pages.tsx';
import { useTableSocket } from '@/hooks/use-table-socket';
import { MOTION, prefersReducedMotion } from '@/lib/motion';
import { type Values } from './fields.tsx';
import { actionSound } from './sound-keys.ts';
import { isTableSpeaker } from '@/lib/sound/speaker';
import {
  controlValues,
  pendingKey,
  pendingState,
  predictOwn,
  withPredictions,
  type PendingActions,
  type Prediction,
} from './pending.ts';
export function useTableState() {
  const [serverGame, setGame] = useState<GameView | null>(null),
    [error, setError] = useState(''),
    [connectionError, setConnectionError] = useState(''),
    [authError, setAuthError] = useState(false),
    // The server said this credential's lobby was closed.
    [lobbyClosed, setLobbyClosed] = useState(false),
    [online, setOnline] = useState(true),
    [now, setNow] = useState(() => Date.now()),
    [offset, setOffset] = useState(0),
    [selected, setSelected] = useState<Control | null>(null),
    [values, setValues] = useState<Values>({}),
    // Actions awaiting their ack, by pending key (./pending.ts).
    [pending, setPending] = useState<PendingActions>(new Map()),
    // Dialog actions just acknowledged, showing Done before the dialog closes.
    [done, setDone] = useState<PendingActions>(new Map()),
    [predictions, setPredictions] = useState<Prediction[]>([]),
    [flash, setFlash] = useState(false),
    [notice, setNotice] = useState(''),
    [settingsOpen, setSettingsOpen] = useState(false),
    [revealed, setRevealed] = useState(false),
    [chatPlayer, setChatPlayer] = useState(''),
    // The open tab, and the one under it: Rules opened from the player's own
    // card goes back to the page the card lay over.
    [page, setPage] = useState<TablePage>({ tab: 'flow' }),
    // The open step of the Storyteller's Setup tab (the lobby's Seats tab).
    [setupStep, setSetupStep] = useState<SetupStep>('roles'),
    [compact, setCompact] = useState(false),
    [sandboxPov, setSandboxPov] = useState('host'),
    [roleError, setRoleError] = useState('');
  const activeTab = page.tab;
  const setActiveTab = useCallback((tab: string) => setPage({ tab }), []);
  const openOwnRules = useCallback((anchor?: string) => {
    setRevealed(false);
    setPage((old) => ({
      tab: 'script',
      under: old.tab === 'script' ? old.under : old.tab,
      anchor,
      asked: (old.asked ?? 0) + 1,
    }));
  }, []);
  // The rendered view: the server's, plus this player's own vote or
  // nomination while it waits for its ack.
  const game = useMemo(
    () => serverGame && withPredictions(serverGame, predictions),
    [serverGame, predictions],
  );
  // Keep phones from auto-locking while seated at this table (lobby through
  // game end). Leaving the table screen unmounts this and releases the lock.
  const { keepAwake } = useAccount().preferences;
  useKeepAwake(keepAwake && !!game);
  const [followChoice, setFollowChoice] = useState(true);
  const confirmation =
    selected?.action === 'night' &&
    game?.nightConfirmation &&
    game.nightConfirmation.task === values.task
      ? game.nightConfirmation
      : null;
  const actionControl = confirmation
    ? (game?.controls.find((c) => c.action === 'night') ?? selected)
    : selected;
  const effectiveValues: Values = {
    ...values,
    ...(confirmation ? { choiceId: confirmation.choice?.id ?? '' } : {}),
    ...(confirmation?.choice && followChoice
      ? {
          target: confirmation.choice.target,
          target2: confirmation.choice.target2,
          ...(confirmation.choice.target3
            ? { target3: confirmation.choice.target3 }
            : {}),
        }
      : {}),
  };
  const checkConfirmation = ['start', 'dawn', 'finishDay'].includes(
    selected?.action ?? '',
  );
  const requestNumber = useRef(0);
  const inFlight = useRef<{
    controller: AbortController;
    promise: Promise<void>;
  } | null>(null);
  const cancelRefresh = useCallback(() => {
    ++requestNumber.current;
    inFlight.current?.controller.abort();
    inFlight.current = null;
  }, []);
  const latestGame = useRef<GameView | null>(null);
  // Socket acks carry no view; actions wait here for the push.
  const versionWaiters = useRef(
    new Set<{ version: number; resolve: () => void }>(),
  );
  // Leaving the page ends its waits, and an answer that comes later is
  // dropped: nothing of the table is asked for or kept after it.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    const waiters = versionWaiters.current;
    return () => {
      left.current = true;
      waiters.clear();
      latestGame.current = null;
    };
  }, []);
  const applyGame = useCallback((incoming: GameView) => {
    if (left.current) return;
    const accepted = newestView(latestGame.current, incoming);
    if (accepted === latestGame.current) return;
    latestGame.current = accepted;
    // Before the view is drawn: a view that cannot be is what gets reported.
    noteTable(accepted.code, accepted.phase);
    setGame(accepted);
    setOffset(accepted.serverNow - Date.now());
    for (const waiter of versionWaiters.current)
      if (accepted.version >= waiter.version) {
        versionWaiters.current.delete(waiter);
        waiter.resolve();
      }
  }, []);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 800px)');
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const refresh = useCallback(
    (force = true): Promise<void> => {
      if (left.current) return Promise.resolve();
      if (inFlight.current && !force) return inFlight.current.promise;
      inFlight.current?.controller.abort();
      const number = ++requestNumber.current;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const promise = (async () => {
        try {
          const r = await fetch(
            `/api/game?compactRecaps=1${sandboxPov === 'host' ? '' : `&pov=${encodeURIComponent(sandboxPov)}`}`,
            {
              cache: 'no-store',
              credentials: 'same-origin',
              signal: controller.signal,
            },
          );
          const d = (await r.json()) as GameView & {
            error?: string;
            reason?: string;
          };
          if (number !== requestNumber.current) return;
          if (!r.ok) {
            if (r.status === 401) {
              setAuthError(true);
              setLobbyClosed(d.reason === 'lobbyClosed');
            }
            throw Error(d.error || 'Cannot connect to the table.');
          }
          applyGame(d);
          setOnline(true);
          setAuthError(false);
          setLobbyClosed(false);
          setConnectionError('');
        } catch (e) {
          if (number !== requestNumber.current) return;
          setOnline(false);
          setConnectionError(
            controller.signal.aborted
              ? 'The connection timed out. Retrying automatically…'
              : e instanceof Error
                ? e.message
                : 'Cannot connect. Retrying automatically…',
          );
        } finally {
          clearTimeout(timeout);
          if (number === requestNumber.current) inFlight.current = null;
        }
      })();
      inFlight.current = { controller, promise };
      return promise;
    },
    [applyGame, sandboxPov],
  );
  useEffect(() => {
    cancelRefresh();
    return cancelRefresh;
  }, [sandboxPov, cancelRefresh]);
  const socketPoll = useCallback(() => refresh(false), [refresh]);
  /**
   * Resolve once the screen shows `version` or later. The push for an
   * action normally lands with its ack; if it is late (or the change left this
   * seat's view unchanged, so nothing is pushed), fetch the view instead of
   * keeping the action pending or showing the view from before it.
   */
  const untilVersion = useCallback(
    (version: number | undefined): Promise<void> => {
      if (
        version === undefined ||
        (latestGame.current?.version ?? 0) >= version
      )
        return Promise.resolve();
      return new Promise((resolve) => {
        const waiter = { version, resolve };
        versionWaiters.current.add(waiter);
        setTimeout(() => {
          if (!versionWaiters.current.delete(waiter)) return;
          void refresh(false).finally(resolve);
        }, 1500);
      });
    },
    [refresh],
  );
  const receiveView = useCallback(
    (incoming: GameView) => {
      applyGame(incoming);
      setOnline(true);
      setAuthError(false);
      setLobbyClosed(false);
      setConnectionError('');
    },
    [applyGame],
  );
  const socket = useTableSocket({
    code: game?.code,
    me: game?.sandboxHost || game?.observer ? sandboxPov : game?.me,
    pov: sandboxPov,
    version: game?.version,
    onView: receiveView,
    poll: socketPoll,
  });
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) setRevealed(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  function open(control: Control) {
    if (control.action === 'chat') {
      // A player's only control of this kind writes to the Storyteller.
      if (!game?.host) setChatPlayer('host');
      setActiveTab('messages');
      return;
    }
    if (!socket.connected) return;
    if (control.fields.every((field) => field.type === 'hidden')) {
      void submit(control, controlValues(control));
      return;
    }
    setSelected(control);
    setFollowChoice(true);
    setValues({
      ...Object.fromEntries(control.fields.map((f) => [f.key, f.value ?? ''])),
      ...(control.action === 'vote' ? { ballot: game?.active?.id ?? '' } : {}),
    });

    setError('');
  }
  // The ref guards a double tap before React re-renders; the state renders it.
  const pendingRef = useRef(new Map<string, string>());
  const setPendingKey = (key: string, action: string | null) => {
    if (action === null) pendingRef.current.delete(key);
    else pendingRef.current.set(key, action);
    setPending(new Map(pendingRef.current));
  };
  /** How a control looks while actions are in flight (./pending.ts). */
  const actionPending = (action: string, payload: Record<string, unknown>) =>
    pendingState(
      pending,
      pendingKey(action, payload, !!game?.host),
      action,
      done,
    );
  const controlPending = (control: Control, payload = controlValues(control)) =>
    actionPending(control.action, payload);
  const predictionNumber = useRef(0);
  // A rolled-back prediction flashes red with the error cue, as Night Rite does.
  const rejectCue = () => {
    setFlash(true);
    playSound('error.action', undefined, { fallback: 'error' });
    haptic('error');
    setTimeout(() => setFlash(false), 400);
  };
  /**
   * Send an action. Returns why it was refused, or '' once the server took
   * it. `ownError` leaves showing the reason to the caller; without it the
   * open dialog or the page shows it.
   */
  async function submit(
    control = actionControl,
    payload = effectiveValues,
    ownError = false,
  ) {
    if (!control || !socket.connected) return 'Not sent. Try again.';
    const key = pendingKey(control.action, payload, !!game?.host);
    if (pendingRef.current.has(key)) return 'Not sent. Try again.';
    setPendingKey(key, control.action);
    setError('');
    const opened = selected;
    let refused = 'Action failed.';
    // A player's own vote or nomination shows as cast at once; its dialog
    // closes and the control keeps the pending state until the ack.
    const prediction =
      game &&
      predictOwn(game, control.action, payload, ++predictionNumber.current);
    if (prediction) {
      setPredictions((old) => [...old, prediction]);
      setSelected(null);
      haptic('tap');
    }
    try {
      const r = await socket.fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          action: control.action,
          ...(control.action === 'edit'
            ? { base: controlValues(control) }
            : {}),
          ...(game?.sandboxHost && sandboxPov !== 'host'
            ? { pov: sandboxPov }
            : {}),

          version: game?.version,
        }),
      });
      const data = (await r.json()) as {
        error: string;
        summary: string;
        version?: number;
        game?: GameView;
      };
      if (!r.ok) {
        if (r.status === 409) {
          await refresh();
        }
        throw Error(data.error);
      }
      if (data.game) applyGame(data.game);
      else await untilVersion(data.version);
      if (control.action === 'vote' && !prediction) haptic('tap');
      // On the table's speaker the phase cue answers a press that moved the
      // phase on.
      const sound = game && actionSound(control.action, game);
      if (
        sound &&
        (!isTableSpeaker(game) || latestGame.current?.phase === game?.phase)
      )
        playSound(sound);
      setNotice(data.summary);
      refused = '';
    } catch (e) {
      if (e instanceof Error && e.message) refused = e.message;
      if (!ownError) setError(refused);
      if (prediction) rejectCue();
      else playSound('error.action');
    } finally {
      if (prediction)
        setPredictions((old) => old.filter((p) => p.id !== prediction.id));
      setPendingKey(key, null);
    }
    if (refused) return refused;
    // The server's new view is already showing. Only the dialog the action
    // came from waits, with Done on its button, then closes; a dialog
    // opened since is left alone.
    if (opened && !prediction) await holdDone(key, control.action);
    setSelected((current) => (current === opened ? null : current));
    return '';
  }
  /** Shows Done on a dialog's button for a moment (none under Reduce motion). */
  async function holdDone(key: string, action: string) {
    if (prefersReducedMotion()) return;
    setDone((old) => new Map(old).set(key, action));
    await new Promise((resolve) => setTimeout(resolve, MOTION.done));
    setDone((old) => {
      if (old.get(key) !== action) return old;
      const next = new Map(old);
      next.delete(key);
      return next;
    });
  }
  /** Opens a step of the Setup tab from anywhere in the table. */
  const openSetupStep = useCallback(
    (step: SetupStep) => {
      setSetupStep(step);
      setActiveTab('seats');
    },
    [setActiveTab],
  );
  async function assignSeatRole(player: string, nextRole: string) {
    const key = pendingKey('assignRole', { player }, true);
    if (
      !game?.host ||
      game.phase !== 'lobby' ||
      pendingRef.current.has(key) ||
      !socket.connected
    )
      return;
    setPendingKey(key, 'assignRole');
    setRoleError('');
    try {
      const response = await socket.fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assignRole',
          player,
          role: nextRole,
          version: game.version,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        summary?: string;
        version?: number;
        game?: GameView;
      };
      if (!response.ok)
        throw Error(data.error || 'Could not assign the character.');
      if (data.game) applyGame(data.game);
      else await untilVersion(data.version);
      playSound('host.role.assign');
      setNotice(data.summary ?? 'Character assigned.');
    } catch (e) {
      setRoleError(
        e instanceof Error ? e.message : 'Could not assign the character.',
      );
      await refresh();
    } finally {
      setPendingKey(key, null);
    }
  }
  return {
    authError,
    lobbyClosed,
    connectionError,
    assignSeatRole,
    game,
    now,
    offset,
    open,
    socket,
    actionPending,
    controlPending,
    predictions,
    flash,
    activeTab,
    setActiveTab,
    rulesPage: page,
    openOwnRules,
    setupStep,
    setSetupStep,
    openSetupStep,
    selected,
    settingsOpen,
    online,
    setSettingsOpen,
    sandboxPov,
    setSelected,
    setSandboxPov,
    refresh,
    notice,
    setNotice,
    error,
    compact,
    setRevealed,
    revealed,
    roleError,
    setChatPlayer,
    chatPlayer,
    actionControl,
    submit,
    confirmation,
    followChoice,
    setFollowChoice,
    effectiveValues,
    setValues,
    checkConfirmation,
  };
}
export type TableState = ReturnType<typeof useTableState>;
