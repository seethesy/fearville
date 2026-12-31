import type { GameView } from '@/lib/game/view';
import type { CallView } from '@/lib/voice/call';
import { voiceTable } from '@/lib/voice/table';

// What a seat reads about voice. Who can hear it is said in words in every
// state, so nobody has to work it out from an icon.

type Table = Pick<
  GameView,
  'me' | 'host' | 'online' | 'phase' | 'blockedChatSenders'
>;

/** The conversation this connection is in, named as the page names it. */
export function voicePlace(game: Table, session: string | undefined) {
  const table = voiceTable(game, session);
  if (!table?.channel) return null;
  if (table.channel === 'square') return 'the Village Square';
  const house = game.online!.directory?.houses.find(
    (h) => 'house:' + h.id === table.channel,
  );
  if (!house) return 'this house';
  return house.owner.id === game.me ? 'your house' : house.name;
}

/** Why there is no conversation to join voice in. */
function closed(game: Table) {
  if (game.phase === 'night')
    return 'Voice is closed for the night. It opens again at dawn.';
  if (game.online?.reservation || game.online?.place === 'house')
    return 'Your place in a house is on another connection. Voice is where you are.';
  return 'Voice is closed just now.';
}

/** One line: where the person is heard, by whom, and why not. */
export function voiceStatus(
  game: Table,
  session: string | undefined,
  view: CallView,
): string {
  const place = voicePlace(game, session);
  const { joined, state, mic, deaf } = view;
  if (!joined) {
    if (!place) return closed(game);
    const count = game.online!.voice!.here.length;
    const people =
      count === 0
        ? 'Nobody is in voice here yet.'
        : count === 1
          ? '1 person is in voice here.'
          : `${count} people are in voice here.`;
    return `${people} You join with your microphone off.`;
  }
  if (!session) return 'Reconnecting… Your microphone is off.';
  if (state === 'waiting' || !place)
    return `${closed(game)} You come back to it by yourself, with your microphone off.`;
  if (state === 'joining') return `Joining voice in ${place}…`;
  if (state === 'failed') return `You are not in voice in ${place}.`;
  if (deaf) return 'You hear nobody, and nobody hears you.';
  const muted = !game.online!.voice!.speak;
  if (mic === 'on') return `Everyone in voice in ${place} can hear you.`;
  if (mic === 'starting') return 'Turning your microphone on…';
  if (muted)
    return `You are listening in ${place}. The Storyteller muted you: nobody can hear you.`;
  if (!view.speak)
    return `You are listening in ${place}. This account cannot speak right now.`;
  return `You are listening in ${place}. Nobody can hear you.`;
}

/** What one person in voice is doing, in words. */
export function personState(view: CallView, seat: string, me: boolean): string {
  if (me) return view.mic === 'on' ? 'Microphone on' : 'Microphone off';
  if (view.silenced.includes(seat)) return 'Muted for you';
  if (view.talking.includes(seat)) return 'Speaking';
  return view.open.includes(seat) ? 'Microphone on' : 'Microphone off';
}

/** The rows of the Storyteller's Players' voices list. */
export function voiceRows(
  players: readonly { id: string; name: string; departed?: boolean }[],
  control: { muted: readonly { id: string }[]; joined: readonly string[] },
) {
  return players
    .filter((p) => !p.departed)
    .map(({ id, name }) => ({
      id,
      name,
      muted: control.muted.some((p) => p.id === id),
      joined: control.joined.includes(id),
    }));
}
