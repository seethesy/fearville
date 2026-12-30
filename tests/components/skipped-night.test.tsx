import '../../app/styles/day.css';
import { expect, inject, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { titleMoment } from '@/app/table/page/moment-keys';
import { SkyChange } from '@/app/table/page/sky-change';
import { DawnRow } from '@/app/table/page/town';
import type { GameView } from '@/lib/game/view';

/** The morning after an Amaterasu skipped the night. */
const morning = (): GameView => ({
  ...inject('tables').celestials.comet.day,
  dawnAnnouncement: { id: 'skip', night: 2, names: [], skipped: true },
});
const LINE = 'The night passes in a moment.';

test('the sunrise says that the night passed, on one line of the narrowest phone', async () => {
  await page.viewport(320, 640);
  await render(
    <SkyChange
      moment={titleMoment(morning())!}
      reduced={false}
      speaker={false}
      onEnd={() => {}}
    />,
  );
  const line = document.querySelector('.sky-line')!;
  expect(line).toHaveTextContent(LINE);
  const box = line.getBoundingClientRect();
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(320);
  expect(box.height).toBeLessThan(40);
  expect(document.querySelector('.sky-name')).toHaveTextContent('Day 2');
});

test('the day page says it all day, instead of who died', async () => {
  await render(<DawnRow game={morning()} />);
  const row = page.getByRole('region', { name: 'Last night' });
  await expect.element(row).toHaveTextContent(LINE);
  expect(row.element().textContent).toBe(LINE);
});
