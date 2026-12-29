import '../../app/styles/tokens.css';
import '../../app/styles/shell.css';
import '../../app/styles/table-puzzle.css';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { MoreTabs, TableNavigation } from '@/app/table/page/header';
import { Tabs } from '@/components/ui/tabs';
import type { GameView } from '@/lib/game/view';
import type { TableTab } from '@/app/table/page/tabs';

const items: TableTab[] = [
  { value: 'control', label: 'Controls', icon: 'controls' },
  { value: 'messages', label: 'Messages', icon: 'messages', unread: true },
];
const badge = (
  <span className="message-badge" aria-label="2 unread messages">
    2
  </span>
);

/** The bar's More item with Messages among the tabs it holds. */
function Bar() {
  const [tab, setTab] = useState('flow');
  return (
    <div className="shell-nav">
      <MoreTabs items={items} tab={tab} setActiveTab={setTab} badge={badge} />
    </div>
  );
}

test('More shows the red count of a page inside it, and is lit once that page is open', async () => {
  await render(<Bar />);
  const more = page.getByRole('button', { name: /^More/ });
  await expect.element(more).toHaveAccessibleName('More 2 unread messages');
  await expect.element(more.getByText('2', { exact: true })).toBeVisible();
  await expect.element(more).not.toHaveAttribute('data-current');

  await more.click();
  const messages = page.getByRole('menuitemradio', { name: /^Messages/ });
  await expect
    .element(messages)
    .toHaveAccessibleName('Messages 2 unread messages');
  await messages.click();
  await expect.element(messages).not.toBeInTheDocument();
  await expect.element(more).toHaveAttribute('data-current', 'true');
  await expect.element(more).toHaveFocus();
});

/** What the bar reads of a view. */
const seat = (view: Partial<GameView>) =>
  ({
    code: 'ABCDE',
    me: 'p1',
    host: false,
    observer: false,
    online: false,
    players: [],
    messages: [],
    ...view,
  }) as unknown as GameView;

test.for([
  ['lobby', false, ['Lobby', 'Cosmetic', 'Recap', 'Puzzle', 'Rules']],
  ['night', false, ['Game', 'Notes', 'Messages', 'Puzzle', 'More']],
  ['night', true, ['Game', 'Seats', 'Messages', 'Puzzle', 'More']],
] as const)(
  'the puzzle stands fourth in a phone’s bar: %s, Storyteller %s',
  async ([phase, host, names]) => {
    const openPuzzle = vi.fn();
    await render(
      <Tabs value="flow">
        <TableNavigation
          game={seat({ phase, host })}
          compact
          tab="flow"
          setActiveTab={() => {}}
          setSettingsOpen={() => {}}
          openPuzzle={openPuzzle}
        />
      </Tabs>,
    );
    for (const width of [320, 375, 390]) {
      await page.viewport(width, 700);
      const boxes = [...document.querySelectorAll('.shell-nav .shell-item')]
        .map((item) => ({
          label: item.querySelector('.shell-label')!.textContent,
          box: item.getBoundingClientRect(),
        }))
        .toSorted((a, b) => a.box.x - b.box.x);
      expect(boxes.map(({ label }) => label)).toEqual(names);
      for (const { label, box } of boxes) {
        expect(box.width, label!).toBeGreaterThanOrEqual(44);
        expect(box.height, label!).toBeGreaterThanOrEqual(44);
        expect(box.y).toBe(boxes[0].box.y);
      }
      expect(boxes[0].box.left).toBeGreaterThanOrEqual(0);
      expect(boxes[4].box.right).toBeLessThanOrEqual(width);
    }
    await page.getByRole('button', { name: 'Puzzle', exact: true }).click();
    expect(openPuzzle).toHaveBeenCalledOnce();
  },
);
