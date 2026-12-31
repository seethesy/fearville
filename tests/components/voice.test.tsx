import '../../app/styles/parts.css';
import '../../app/styles/online.css';
import '../../app/styles/voice.css';
import { useEffect, useState } from 'react';
import { expect, inject, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { VoiceBar } from '@/components/online/voice-bar';
import { VoiceControls } from '@/components/online/voice-controls';
import { VoicePanel } from '@/components/online/voice-panel';
import { TableActions } from '@/hooks/use-table-actions';
import { VoiceProvider } from '@/hooks/use-voice';
import type { GameView } from '@/lib/game/view';
import type { VoiceRequest, VoiceTransport } from '@/lib/voice/frames';
import type { OpenRoom, RoomEvents, VoiceRoom } from '@/lib/voice/room';

const views = () => inject('tables').voice;
let off: string[] = [];
vi.stubGlobal('fetch', async () =>
  Response.json({ off, maintenance: '', kill: [] }),
);

/** The room the page is in, standing in for the voice service. */
type Heard = { mic: boolean; hears: readonly string[]; events: RoomEvents };
let rooms: (Heard & { channel: string; closed: boolean })[] = [];
let micRefused = '';
const openRoom: OpenRoom = async (events) => {
  const state = {
    mic: false,
    hears: [] as readonly string[],
    events,
    channel: '',
    closed: false,
  };
  const room: VoiceRoom = {
    connect: async (place) => {
      state.channel = place.channel;
      rooms.push(state);
    },
    hear: (speakers) => {
      state.hears = speakers;
    },
    volume: () => undefined,
    speak: async (still) => {
      if (micRefused)
        throw Object.assign(new Error('No.'), { name: micRefused });
      return (state.mic = still());
    },
    hush: () => {
      state.mic = false;
    },
    output: () => undefined,
    play: () => undefined,
    close: () => {
      state.closed = true;
      state.mic = false;
    },
  };
  return room;
};
const live = () => rooms.filter((room) => !room.closed);
const speaking = () => live().filter((room) => room.mic).length;

/** What the page asked the table, and the speaker ids it was given. */
let asked: VoiceRequest[] = [];
let sent: Record<string, unknown>[] = [];
let down = false;
let change: (game: GameView, session?: string) => void;

function Table({ start, session }: { start: GameView; session: string }) {
  const [now, setNow] = useState<{ game: GameView; session?: string }>({
    game: start,
    session,
  });
  useEffect(() => {
    change = (game, next = session) => setNow({ game, session: next });
  }, [session]);
  const [transport] = useState<VoiceTransport>(() => ({
    ask: async (request) => {
      asked.push(request);
      if (down)
        return {
          type: 'voice',
          id: request.id,
          ok: false,
          error: 'Voice is not available right now. You can still write.',
        };
      if (request.leave)
        return { type: 'voice', id: request.id, ok: true, left: true };
      const { voice } = start.online!;
      const mine =
        voice!.here.find((x) => x.seat === start.me)?.speaker ??
        'new-' + asked.length;
      return {
        type: 'voice',
        id: request.id,
        ok: true,
        url: 'wss://voice.example.invalid',
        pass: 'pass',
        channel: request.channel,
        speaker: request.channel === 'broadcast' ? 'cast' : mine,
        speak: voice!.speak,
      };
    },
  }));
  const { game } = now;
  return (
    <VoiceProvider
      game={game}
      session={now.session}
      transport={transport}
      open={openRoom}
    >
      <main className="table-shell">
        <VoiceBar game={game} session={now.session} />
        <div className="panel village-square">
          {game.host && <VoiceControls game={game} connected />}
          <VoicePanel game={game} session={now.session} />
        </div>
      </main>
    </VoiceProvider>
  );
}
let leave: (() => Promise<void> | void) | undefined;
async function show(game: GameView, session: string, width = 390) {
  // One table at a time: a test can look at several.
  await leave?.();
  [rooms, asked, sent, down, micRefused] = [[], [], [], false, ''];
  localStorage.clear();
  await page.viewport(width, 844);
  const run = async (_: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(init!.body as string));
    return Response.json({ ok: true, summary: 'Done.' });
  };
  const shown = await render(
    <TableActions value={run as unknown as typeof fetch}>
      <Table start={game} session={session} />
    </TableActions>,
  );
  leave = () => shown.unmount();
}
const panel = () => page.getByRole('region', { name: 'Voice', exact: true });
const pane = () => panel().last();
const button = (name: string | RegExp) =>
  pane().getByRole('button', { name, exact: true });
async function joined(game = views().square, session = 's1') {
  await show(game, session);
  await button('Join voice').click();
  await expect.element(button('Turn microphone on')).toBeEnabled();
}
const wide = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;

test('voice is offered with who is there, and joining it leaves the microphone off', async () => {
  await show(views().before, 's1');
  await expect
    .element(pane())
    .toHaveTextContent(
      'Nobody is in voice here yet. You join with your microphone off.',
    );
  await expect
    .element(pane())
    .toHaveTextContent('Nothing said in voice is recorded');
  await joined();
  await expect
    .element(pane())
    .toHaveTextContent(
      'You are listening in the Village Square. Nobody can hear you.',
    );
  expect([live().length, speaking()]).toEqual([1, 0]);
  const list = pane().getByRole('list', { name: 'In voice here' });
  await expect.element(list).toHaveTextContent('Ada (you)');
  await expect.element(list).toHaveTextContent('Storyteller');
  // Nobody from the house is named, and nobody from it is received.
  await expect.element(list).not.toHaveTextContent('Ben');
  expect(live()[0].hears).toHaveLength(3);

  await button('Turn microphone on').click();
  await expect
    .element(pane())
    .toHaveTextContent('Everyone in voice in the Village Square can hear you.');
  expect(speaking()).toBe(1);
  await button('Turn microphone off').click();
  expect(speaking()).toBe(0);
  await button('Leave voice').click();
  await expect.element(button('Join voice')).toBeVisible();
  expect(live()).toHaveLength(0);
  expect(asked.at(-1)).toMatchObject({ leave: true, channel: 'square' });
});

test('voice that is no longer offered goes on for whoever is in it, and is gone once they leave', async () => {
  const look = async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 50));
  };
  await joined();
  await button('Turn microphone on').click();
  try {
    off = ['online.voice'];
    await look();
    expect(speaking()).toBe(1);
    await button('Leave voice').click();
    await expect.poll(() => panel().elements().length).toBe(0);
    expect(live()).toHaveLength(0);
  } finally {
    off = [];
    await look();
  }
  await expect.element(button('Join voice')).toBeVisible();
});

test('joining and leaving by keyboard leave the focus on what came of it', async () => {
  await show(views().square, 's1');
  const focused = () => document.activeElement?.textContent;
  (button('Join voice').element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect
    .poll(focused)
    .toBe('You are listening in the Village Square. Nobody can hear you.');
  (button('Leave voice').element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(button('Join voice')).toBeVisible();
  expect(focused()).toContain('You join with your microphone off.');
});

test('hold to talk is on only while held: by touch, by keyboard, and never past a lost focus', async () => {
  await joined();
  await button('Voice settings').click();
  const dialog = page.getByRole('dialog', { name: 'Voice settings' });
  await dialog.getByRole('checkbox', { name: 'Hold to talk' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  const talk = button('Hold to talk');
  const element = talk.element() as HTMLButtonElement;
  const pointer = (type: string) =>
    element.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0 }),
    );
  // A made-up pointer cannot be captured; a real one is.
  element.setPointerCapture = () => undefined;
  for (const release of ['pointerup', 'pointercancel']) {
    pointer('pointerdown');
    await expect.element(talk).toHaveAttribute('aria-pressed', 'true');
    expect(speaking()).toBe(1);
    pointer(release);
    expect(speaking()).toBe(0);
    await expect.element(talk).toHaveAttribute('aria-pressed', 'false');
  }
  element.focus();
  for (const key of ['{ >}', '{Enter>}']) {
    await userEvent.keyboard(key);
    await expect.element(talk).toHaveAttribute('aria-pressed', 'true');
    await userEvent.keyboard(key.replace('>', '/'));
    expect(speaking()).toBe(0);
  }
  // Every way to lose the release ends it.
  const losses: [string, () => void][] = [
    [
      'focus moves',
      () => (button('Leave voice').element() as HTMLElement).focus(),
    ],
    ['window', () => window.dispatchEvent(new Event('blur'))],
    [
      'conversation',
      () => change({ ...views().square, online: views().night.online }),
    ],
  ];
  for (const [name, lose] of losses) {
    element.focus();
    pointer('pointerdown');
    await vi.waitFor(() => expect(speaking(), name).toBe(1));
    lose();
    await vi.waitFor(() => expect(speaking(), name).toBe(0));
  }
});

test('deafen, mute for me and volume are each reached by keyboard and say what they do', async () => {
  await joined();
  await button('Turn microphone on').click();
  await button('Deafen').click();
  await expect
    .element(button('Deafen'))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(pane())
    .toHaveTextContent('You hear nobody, and nobody hears you.');
  await expect.element(button('Turn microphone on')).toBeDisabled();
  expect([live()[0].hears.length, speaking()]).toEqual([0, 0]);
  await button('Deafen').click();
  expect([live()[0].hears.length, speaking()]).toEqual([3, 0]);

  // One button in a row, and the rest behind it.
  await expect.element(button('Mute Dev for me')).not.toBeInTheDocument();
  (button('Adjust Dev').element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  (button('Mute Dev for me').element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(pane()).toHaveTextContent('Dev Muted for you');
  expect(live()[0].hears).toHaveLength(2);
  await button('Hear Dev again').click();
  expect(live()[0].hears).toHaveLength(3);
  await button('Adjust Eve').click();
  const slider = pane().getByRole('slider', { name: 'Volume of Eve' });
  (slider.element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowLeft}');
  await expect.element(slider).toHaveAttribute('aria-valuetext', '95%');
  const eve = views().square.online!.voice!.here[2].speaker;
  live()[0].events.talking([eve]);
  await expect.element(pane()).toHaveTextContent('Eve Speaking');
  expect(wide()).toBe(true);
});

test('a full Square folds its people, and still says who is speaking', async () => {
  const { square } = views();
  const voice = square.online!.voice!;
  const here = [
    ...voice.here,
    ...square.players
      .filter((p) => !voice.here.some((x) => x.seat === p.id))
      .map((p) => ({ seat: p.id, speaker: 'speaker-' + p.id })),
  ];
  expect(here.length).toBeGreaterThan(6);
  await joined({
    ...square,
    online: { ...square.online!, voice: { ...voice, here } },
  });
  const list = pane().getByRole('list', { name: 'In voice here' });
  await expect.element(pane()).toHaveTextContent('Nobody is speaking');
  await expect.element(list).not.toBeInTheDocument();
  live()[0].events.talking([voice.here[2].speaker]);
  await expect.element(pane()).toHaveTextContent('Speaking: Eve');
  const summary = pane().getByText(`In voice here (${here.length})`);
  (summary.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(list).toHaveTextContent('Eve Speaking');
  expect(wide()).toBe(true);
});

test('a refused microphone, a missing service and a mute each leave a way on', async () => {
  await joined();
  micRefused = 'NotAllowedError';
  await button('Turn microphone on').click();
  await expect
    .element(pane().getByRole('alert'))
    .toHaveTextContent('You can still listen and write.');
  expect(live()).toHaveLength(1);

  await show(views().muted.player, 's1');
  await button('Join voice').click();
  await expect.element(pane()).toHaveTextContent('The Storyteller muted you');
  await expect.element(button('Turn microphone on')).toBeDisabled();
  expect(live()).toHaveLength(1);

  await show(views().square, 's1');
  down = true;
  await button('Join voice').click();
  await expect
    .element(pane().getByRole('alert'), { timeout: 15_000 })
    .toHaveTextContent('You can still write.');
  down = false;
  await button('Try again').click();
  await expect.element(button('Turn microphone on')).toBeEnabled();
}, 30_000);

test('the bar keeps the microphone in sight away from the Square, and says when voice waits for dawn', async () => {
  await show(views().square, 's1', 320);
  expect(page.getByRole('region', { name: 'Voice' }).elements()).toHaveLength(
    1,
  );
  await button('Join voice').click();
  const bar = panel().first();
  await bar.getByRole('button', { name: 'Turn microphone on' }).click();
  await expect
    .element(bar)
    .toHaveTextContent('Everyone in voice in the Village Square can hear you.');
  expect(wide()).toBe(true);
  change({ ...views().night, me: views().square.me });
  await expect
    .element(bar)
    .toHaveTextContent(
      'Voice is closed for the night. It opens again at dawn. You come back to it by yourself, with your microphone off.',
    );
  expect(live()).toHaveLength(0);
});

test('the house’s voice is its own, and another tab of the seat is not in it', async () => {
  await show(views().house, 's2');
  await button('Join voice').click();
  await expect
    .element(pane())
    .toHaveTextContent('You are listening in your house. Nobody can hear you.');
  expect(live()[0].channel).toMatch(/^house:/);
  await expect
    .element(pane().getByRole('list', { name: 'In voice here' }))
    .toHaveTextContent('Cleopatra Featherstonehaugh');
  await show(views().house, 'another');
  await button('Join voice').click();
  await expect.element(pane()).toHaveTextContent('on another connection');
  expect([asked, live()]).toEqual([[], []]);
});

test('everyone is told that the Storyteller speaks to all, and those in voice hear it', async () => {
  await show(views().cast.outsider, 's6');
  await expect
    .element(page.getByRole('main'))
    .toHaveTextContent(
      'The Storyteller is speaking to everyone. Join voice to listen.',
    );
  await show(views().cast.player, 's4');
  await button('Join voice').click();
  await vi.waitFor(() =>
    expect(live().map((room) => room.channel)).toEqual(['square', 'broadcast']),
  );
  expect(live()[1].hears).toEqual([
    views().cast.player.online!.voice!.broadcast,
  ]);
  expect(speaking()).toBe(0);
});

test('the Storyteller speaks to everyone, mutes a player and everyone, and lifts it, by keyboard at phone width', async () => {
  await show(views().teller, 's0', 320);
  const main = page.getByRole('main');
  const cast = main.getByRole('button', { name: 'Speak to everyone' });
  (cast.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect
    .element(main)
    .toHaveTextContent('You hear none of them through it.');
  expect(live().map((room) => [room.channel, room.mic, room.hears])).toEqual([
    ['broadcast', true, []],
  ]);
  await main
    .getByRole('button', { name: 'Stop speaking', exact: true })
    .click();
  expect(live()).toEqual([]);

  await main.getByRole('button', { name: 'Players’ voices' }).click();
  const dialog = page.getByRole('dialog', { name: 'Players’ voices' });
  await expect.element(dialog).toHaveTextContent('Ben In voice');
  await expect.element(dialog).toHaveTextContent('Finn Not in voice');
  await dialog.getByRole('button', { name: 'Mute Dev' }).click();
  await dialog.getByRole('button', { name: 'Mute every player' }).click();
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[0]).toMatchObject({
    action: 'muteVoice',
    transcript: views().teller.online!.transcript,
  });
  expect(sent[1]).toMatchObject({ action: 'muteEveryone' });
  expect(wide()).toBe(true);
  await dialog.getByRole('button', { name: 'Done' }).click();

  change(views().muted.teller);
  await main.getByRole('button', { name: 'Lift the mute on Ada' }).click();
  await vi.waitFor(() =>
    expect(sent.at(-1)).toMatchObject({ action: 'unmuteVoice' }),
  );
  await show(views().lobbyTeller, 's0');
  await main.getByRole('button', { name: 'Players’ voices' }).click();
  await expect
    .element(dialog)
    .toHaveTextContent('A player can be muted once the game has started.');
  await expect
    .element(dialog.getByRole('button', { name: 'Mute Ada' }))
    .toBeDisabled();
});
