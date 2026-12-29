import '../../app/hub.css';
import '../../app/styles/shell.css';
import '../../app/styles/scenes.css';
import '../../app/styles/puzzles.css';
import '../../app/styles/puzzle-stars.css';
import '../../app/styles/puzzle-room.css';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { HubShell } from '@/components/hub/shell';
import { CampaignTab } from '@/components/puzzles/campaign-tab';
import { PauseScreen } from '@/components/puzzles/pause';
import { PuzzleRoom, type RoomTab } from '@/components/puzzles/room';

beforeEach(() => {
  vi.stubGlobal('fetch', () =>
    Promise.resolve(Response.json({ account: null })),
  );
  document.documentElement.classList.add('reduce-motion');
});
afterEach(async () => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('reduce-motion', 'larger-text');
  await page.viewport(390, 844);
});

const NAMES = ['Play', 'Campaign', 'Saved', 'Leaderboard'];
const TABS: RoomTab[] = NAMES.map((label) => ({
  id: label,
  label,
  content: () =>
    label === 'Campaign' ? (
      <CampaignTab
        game="board"
        others={[]}
        progress={{ pattern: 'board', levels: 10, solved: [], unfinished: [] }}
        busy={false}
        error=""
        back={{ current: null }}
        onGame={() => {}}
        onPlay={() => {}}
      />
    ) : (
      <p className="first">{label}</p>
    ),
}));
function Room() {
  const [tab, setTab] = useState('Play');
  return (
    <AccountProvider>
      <PuzzleRoom tabs={TABS} tab={tab} onTab={setTab} />
    </AccountProvider>
  );
}
const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!;
const box = (selector: string) => find(selector).getBoundingClientRect();
const button = (name: string) =>
  page
    .getByRole('group', { name: 'Puzzle Room sections' })
    .getByRole('button', { name, exact: true });
/** The strength an element is drawn at. */
const strength = (selector: string) =>
  Number(getComputedStyle(find(selector)).opacity);
const drawn = () =>
  Promise.all([...document.querySelectorAll('img')].map((img) => img.decode()));

test('on a phone the tabs are in the same place on all four, whole at 320px', async () => {
  for (const [width, larger] of [
    [390, false],
    [320, false],
    [320, true],
  ] as const) {
    await page.viewport(width, 844);
    document.documentElement.classList.toggle('larger-text', larger);
    const { unmount } = await render(<Room />);
    const places = [];
    for (const name of NAMES) {
      await button(name).click();
      const row = box('.puzzle-room-tabs');
      expect(row.top).toBe(47);
      expect(row.bottom).toBe(87);
      expect(box('.puzzle-room-panel').top).toBe(99);
      places.push(
        NAMES.map((tab) => button(tab).element().getBoundingClientRect().left),
      );
    }
    for (const place of places) expect(place).toEqual(places[0]);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    const boxes = NAMES.map((tab) =>
      button(tab).element().getBoundingClientRect(),
    );
    boxes.forEach((tab, i) => {
      expect(tab.right).toBeLessThanOrEqual(
        i < 3 ? boxes[i + 1].left - 4 : width - 16,
      );
      // It takes a tap over 44px from top to bottom, above what follows.
      const taken = [];
      for (let y = 40; y < 99; y++)
        if (
          document.elementFromPoint((tab.left + tab.right) / 2, y) ===
          button(NAMES[i]).element()
        )
          taken.push(y);
      expect(taken.length, NAMES[i]).toBeGreaterThanOrEqual(44);
    });
    // Help and Settings keep the whole of theirs.
    for (const action of document.querySelectorAll('.shell-action')) {
      const { left, right, bottom } = action.getBoundingClientRect();
      expect(
        document
          .elementFromPoint((left + right) / 2, bottom - 1)
          ?.closest('.shell-action'),
      ).toBe(action);
    }
    await unmount();
  }
});

test('the whole moon is at the top of each tab and of the pause screen, and leaves a puzzle in play', async () => {
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [1280, 800],
  ]) {
    await page.viewport(width, height);
    const room = await render(<Room />);
    for (const name of ['Play', 'Saved', 'Leaderboard']) {
      await button(name).click();
      const moon = box('.scene-moon');
      expect(moon.top).toBeGreaterThanOrEqual(4);
      expect(moon.bottom).toBeLessThan(100);
      if (width === 390) expect(moon.width).toBeCloseTo(46, 0);
      expect(strength('.scene-moon')).toBeCloseTo(0.62);
      expect(strength('.scene-clouds')).toBeCloseTo(0.62);
    }
    // On the map it stands behind the crypt instead.
    await button('Campaign').click();
    await drawn();
    expect(strength('.scene-moon')).toBe(0);
    expect(strength('.scene-clouds')).toBeCloseTo(0.62);
    const moon = box('.campaign-moon');
    const crypt = box('.campaign-crypt img');
    expect(moon.left).toBeGreaterThan(crypt.left);
    expect(moon.right).toBeLessThan(crypt.right);
    expect(moon.top).toBeLessThan(crypt.top);
    expect(moon.bottom).toBeLessThan(crypt.bottom);
    await room.unmount();

    const playing = (screen: React.ReactNode) => (
      <AccountProvider>
        <HubShell active="Puzzles" className="puzzle-room-playing">
          {screen}
        </HubShell>
      </AccountProvider>
    );
    const puzzle = await render(playing(<p>A board</p>));
    expect(strength('.scene-moon')).toBe(0);
    expect(strength('.scene-clouds')).toBe(0);
    await puzzle.rerender(
      playing(
        <PauseScreen active={0} onResume={() => {}} onLeave={() => {}} />,
      ),
    );
    expect(strength('.scene-moon')).toBeCloseTo(0.62);
    expect(box('.scene-moon').top).toBeGreaterThanOrEqual(4);
    expect(box('.scene-moon').bottom).toBeLessThanOrEqual(
      box('.puzzle-cover-plate').top,
    );
    await puzzle.unmount();
  }
});

/** The luminance of a colour from its red, green and blue, 0 to 255. */
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('the words over the moon and the clouds stand out by 4.5 to 1', async () => {
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [1280, 800],
  ]) {
    await page.viewport(width, height);
    const { unmount } = await render(<Room />);
    await drawn();
    await expect.poll(() => find('.scene-picture').dataset.ready).toBe('');
    const words = [
      ...document.querySelectorAll<HTMLElement>(
        '.puzzle-room-tabs > button, .shell-action svg',
      ),
    ].map((word) => {
      const color = getComputedStyle(word)
        .color.match(/[\d.]+/g)!
        .map(Number);
      // The word itself, not the room around it.
      const drawn = document.createRange();
      drawn.selectNodeContents(word);
      const { left, top, width, height } = (
        word.matches('svg') ? word : drawn
      ).getBoundingClientRect();
      return {
        name: word.textContent || word.classList.value,
        color,
        left,
        top,
        width,
        height,
      };
    });
    // What is behind them: the same page without its words, and without the
    // stars, which are dots of a pixel or two.
    for (const stars of document.querySelectorAll<HTMLElement>('.scene-stars'))
      stars.hidden = true;
    find('.shell-side').style.visibility = 'hidden';
    find('.shell-body').style.visibility = 'hidden';
    const picture = new Image();
    picture.src =
      'data:image/png;base64,' + (await page.screenshot({ save: false }));
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = picture.naturalWidth;
    canvas.height = picture.naturalHeight;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(picture, 0, 0);
    // The test page may be drawn smaller than it is.
    const scale = picture.naturalWidth / width;
    for (const { name, color, ...at } of words) {
      const { data } = pen.getImageData(
        Math.round(at.left * scale),
        Math.round(at.top * scale),
        Math.max(1, Math.round(at.width * scale)),
        Math.max(1, Math.round(at.height * scale)),
      );
      let behind = 0;
      for (let i = 0; i < data.length; i += 4)
        behind = Math.max(behind, luminance(Array.from(data.slice(i, i + 3))));
      expect(
        (luminance(color.slice(0, 3)) + 0.05) / (behind + 0.05),
        `${name} at ${width}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    await unmount();
  }
});
