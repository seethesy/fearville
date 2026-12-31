import '../../app/styles/day.css';
import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { CometAnnouncement } from '@/app/table/page/comet-announcement';
import { cometMoment } from '@/app/table/page/moment-keys';
import { TableMoments } from '@/app/table/page/moments';
import { DawnRow } from '@/app/table/page/town';
import { MOTION } from '@/lib/motion';
import type { GameView } from '@/lib/game/view';

const views = () => inject('tables').celestials.comet;
const LONG = 'Maximilian of the Northern Gate';
const comet = () => page.getByTestId('comet-announcement');
const box = () => document.querySelector<HTMLElement>('.moment-comet')!;

test('each result shows its player, dark at first, and the sentence; a tap or a key ends the one on screen', async () => {
  await page.viewport(320, 640);
  const end = vi.fn();
  const moment = cometMoment(views().day)!;
  await render(
    <CometAnnouncement moment={moment} reduced={false} onEnd={end} />,
  );
  await expect.element(comet()).toHaveTextContent('Dawn · Night 2');
  await expect
    .element(comet().getByRole('status'))
    .toHaveTextContent(`The Comet has identified ${LONG} as Evil.`);
  // The death was told before it: this portrait is whole.
  expect(box().querySelector('.is-dead, .moment-death-stroke')).toBeNull();
  // The longest name fits the narrowest phone.
  for (const part of box().querySelectorAll('span'))
    if (/name|words|line/.test(part.className)) {
      expect(part.scrollWidth).toBeLessThanOrEqual(part.clientWidth + 1);
      expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(320);
    }
  // Only what the browser moves by itself, all of it within the same length.
  for (const move of box().getAnimations({ subtree: true })) {
    const { duration, delay } = move.effect!.getTiming();
    expect(Number(duration) + Number(delay)).toBeLessThanOrEqual(MOTION.comet);
    for (const frame of (move.effect as KeyframeEffect).getKeyframes())
      for (const property of Object.keys(frame))
        expect([
          'transform',
          'opacity',
          'offset',
          'computedOffset',
          'easing',
          'composite',
        ]).toContain(property);
  }
  await comet().click();
  await expect
    .element(comet().getByRole('status'))
    .toHaveTextContent('The Comet has identified P3 as Neutral.');
  expect(end).not.toHaveBeenCalled();
  await userEvent.keyboard('{Enter}');
  expect(end).toHaveBeenCalledOnce();
});

test('under Reduce motion the end picture stands at once', async () => {
  const moment = cometMoment(views().day)!;
  await render(<CometAnnouncement moment={moment} reduced onEnd={() => {}} />);
  await expect.element(comet()).toBeVisible();
  expect(box().getAnimations({ subtree: true })).toEqual([]);
  expect(
    getComputedStyle(box().querySelector('.moment-comet-dark')!).display,
  ).toBe('none');
  expect(
    getComputedStyle(box().querySelector('.moment-comet-words')!).opacity,
  ).toBe('1');
});

test('the day page keeps who died and what the Comets found', async () => {
  await render(<DawnRow game={views().day} />);
  const row = page.getByRole('region', { name: 'Last night' });
  await expect.element(row).toHaveTextContent(`${LONG} died in the night.`);
  await expect
    .element(row)
    .toHaveTextContent('The Comet has identified P3 as Neutral.');
});

// The moments themselves, in the order of the morning.
beforeEach(() => {
  sessionStorage.clear();
  localStorage.removeItem('fearville-dawn:NIGHT:' + views().day.me);
});
afterEach(() => localStorage.setItem('fearville-motion', 'off'));
const moments = (game: GameView) => (
  <TableMoments
    game={game}
    revealed
    setRevealed={() => {}}
    openOwnRules={() => {}}
    refresh={async () => {}}
  />
);

test('at dawn the sunrise and the death come first, then the Comet, then the dawn dialog; it plays once', async () => {
  localStorage.removeItem('fearville-motion');
  const shown = await render(moments(views().night));
  await shown.rerender(moments(views().day));
  await page.getByTestId('title-card').click();
  await expect.element(page.getByTestId('death-announcement')).toBeVisible();
  await expect.element(comet()).not.toBeInTheDocument();
  await page.getByTestId('death-announcement').click();
  await expect.element(comet()).toBeVisible();
  const dialog = page.getByRole('dialog', { name: 'Dawn · Night 2' });
  await expect.element(dialog).not.toBeInTheDocument();
  await comet().click();
  await comet().click();
  await expect.element(comet()).not.toBeInTheDocument();
  await expect
    .element(dialog)
    .toHaveTextContent(`The Comet has identified ${LONG} as Evil.`);
  // Another phase of the day, and the page opened again, play nothing.
  await shown.rerender(moments({ ...views().day, phase: 'discussion' }));
  await expect.element(comet()).not.toBeInTheDocument();
  await shown.unmount();
  await render(moments(views().day));
  await new Promise((done) => setTimeout(done, 300));
  expect(document.querySelector('.moment-overlay')).toBeNull();
});
