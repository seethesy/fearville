import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  NOTICE_MS,
  noticeLift,
  ShortNotice,
  showNotice,
} from '@/components/short-notice';

const region = () => document.querySelector('.short-notice')!;
const box = (element: Element) => element.getBoundingClientRect();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  document.documentElement.classList.remove('reduce-motion');
});

test('it is read out, stays 3 seconds, then goes', async () => {
  await render(<ShortNotice />);
  // The live region is in the page before the words, so they are read out.
  expect(region().getAttribute('aria-live')).toBe('polite');
  expect(region().textContent).toBe('');
  showNotice('Table code copied.');
  await vi.waitFor(() =>
    expect(region().textContent).toBe('Table code copied.'),
  );
  expect(NOTICE_MS).toBe(3000);
  vi.advanceTimersByTime(2999);
  expect(region().textContent).toBe('Table code copied.');
  vi.advanceTimersByTime(1);
  await vi.waitFor(() => expect(region().textContent).toBe(''));
});

test('one shows at a time, and a new one gets its own 3 seconds', async () => {
  await render(<ShortNotice />);
  showNotice('Table code copied.');
  vi.advanceTimersByTime(2000);
  showNotice('Report sent.');
  await vi.waitFor(() => expect(region().textContent).toBe('Report sent.'));
  expect(region().children).toHaveLength(1);
  vi.advanceTimersByTime(2000);
  expect(region().textContent).toBe('Report sent.');
  vi.advanceTimersByTime(1000);
  await vi.waitFor(() => expect(region().textContent).toBe(''));
});

test('it moves up clear of a button and lets taps through', async () => {
  await render(
    <main>
      <button
        type="button"
        style={{ position: 'fixed', bottom: 0, left: 0, right: 0, height: 90 }}
      >
        Start the first night
      </button>
      <ShortNotice />
    </main>,
  );
  showNotice('Table code copied.');
  await vi.waitFor(() => expect(region().children).toHaveLength(1));
  const button = page
    .getByRole('button', { name: 'Start the first night' })
    .element();
  await vi.waitFor(() =>
    expect(box(region()).bottom).toBeLessThan(box(button).top),
  );
  expect(getComputedStyle(region()).pointerEvents).toBe('none');
});

test('the lift skips a full stack of controls, and is 0 with no free place', () => {
  const at = (top: number, bottom: number, left = 0, right = 390) => ({
    top,
    bottom,
    left,
    right,
  });
  const notice = at(700, 750, 100, 290);
  expect(noticeLift(notice, [])).toBe(0);
  expect(noticeLift(notice, [at(700, 750, 300, 390)])).toBe(0);
  // Above the button at 720, then above the one at 640: 640 - 6 - 50.
  expect(noticeLift(notice, [at(640, 690), at(720, 770)])).toBe(700 - 584);
  expect(noticeLift(notice, [at(0, 800)])).toBe(0);
});

test('under Reduce motion it is simply there', async () => {
  await render(<ShortNotice />);
  showNotice('Table code copied.');
  await vi.waitFor(() => expect(region().children).toHaveLength(1));
  const line = getComputedStyle(region().children[0]!);
  expect(line.animationName).toBe('notice-in');
  expect(line.animationDuration).toBe('0.23s');
  document.documentElement.classList.add('reduce-motion');
  expect(line.animationDuration).toBe('0s');
});
