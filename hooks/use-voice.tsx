'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useSwitch } from '@/components/remote-switches';
import type { GameView } from '@/lib/game/view';
import { NO_CALL, VoiceCall, type CallView } from '@/lib/voice/call';
import type { VoiceTransport } from '@/lib/voice/frames';
import type { OpenRoom } from '@/lib/voice/room';
import { voiceTable } from '@/lib/voice/table';

/** One table's voice, for every control on its page. */
export type Voice = {
  call: VoiceCall;
  /** Hold a button to talk, in place of a microphone that stays on. */
  hold: boolean;
  setHold: (hold: boolean) => void;
  /** The devices chosen for this visit to the table; '' is the system's own. */
  devices: { microphone: string; speaker: string };
  pick: (kind: 'microphone' | 'speaker', id: string) => void;
};
const VoiceContext = createContext<Voice | null>(null);

/** The voice service's client loads when somebody first joins voice. */
const openRoom: OpenRoom = async (events) =>
  (await import('@/lib/voice/livekit-room')).openRoom(events);

const HOLD = 'fearville-voice-hold';
function heldBefore() {
  try {
    return localStorage.getItem(HOLD) === '1';
  } catch {
    return false;
  }
}

/**
 * Voice for the table page and everything in it. It stands over the tabs, so
 * a call goes on while the player reads their notes, and it ends with the
 * page. `open` stands in for the voice service in a test.
 */
export function VoiceProvider({
  game,
  session,
  transport,
  open = openRoom,
  children,
}: {
  game: GameView;
  session?: string;
  transport: VoiceTransport;
  open?: OpenRoom;
  children: ReactNode;
}) {
  const offered = useSwitch('online.voice');
  const online = !!game.online?.voice;
  const { code, me } = game;
  const call = useMemo(
    // Another table or another seat is another call.
    () => (online && code && me ? new VoiceCall({ transport, open }) : null),
    [online, transport, open, code, me],
  );
  // The switch offers voice, and turned off it takes nobody out of a call. As
  // long as somebody talks, the Storyteller can mute them.
  const now = useCallOf(call);
  const there =
    offered ||
    now.joined ||
    now.casting !== 'off' ||
    !!game.online?.voice?.control?.joined.length;
  const [hold, setHeld] = useState(heldBefore);
  const [devices, setDevices] = useState({ microphone: '', speaker: '' });
  useEffect(() => {
    if (!call) return;
    call.start();
    // A page kept for the Back button must not keep talking.
    const away = () => call.leave();
    window.addEventListener('pagehide', away);
    return () => {
      window.removeEventListener('pagehide', away);
      call.stop();
    };
  }, [call]);
  useEffect(() => {
    call?.update(voiceTable(game, session));
  }, [call, game, session]);
  const setHold = useCallback(
    (next: boolean) => {
      call?.setMic(false);
      call?.setCast(false);
      setHeld(next);
      try {
        localStorage.setItem(HOLD, next ? '1' : '0');
      } catch {
        /* It holds for this visit. */
      }
    },
    [call],
  );
  const pick = useCallback(
    (kind: 'microphone' | 'speaker', id: string) => {
      setDevices((old) => ({ ...old, [kind]: id }));
      if (kind === 'microphone') call?.pickMicrophone(id);
      else call?.pickSpeaker(id);
    },
    [call],
  );
  const voice = useMemo(
    () => (call && there ? { call, hold, setHold, devices, pick } : null),
    [call, there, hold, setHold, devices, pick],
  );
  return (
    <VoiceContext.Provider value={voice}>{children}</VoiceContext.Provider>
  );
}

/** This table's voice, or null where there is none. */
export const useVoice = () => useContext(VoiceContext);

const never = () => () => undefined;
const none = () => NO_CALL;
function useCallOf(call?: VoiceCall | null): CallView {
  return useSyncExternalStore(
    call?.subscribe ?? never,
    call?.snapshot ?? none,
    none,
  );
}
/** The state of the call as it is now. */
export const useCallView = (voice: Voice | null) => useCallOf(voice?.call);
