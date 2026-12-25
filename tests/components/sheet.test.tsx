import { useState } from 'react';
import { afterEach, expect, test } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Sheet } from '@/components/ui/sheet';

const names = Array.from({ length: 30 }, (_, i) => `Player ${i + 1}`);

/** A sheet with a long list and a main button, and the button that opens it. */
async function open() {
  function Page() {
    const [shown, setShown] = useState(false);
    return (
      <main>
        <button type="button" onClick={() => setShown(true)}>
          Declare
        </button>
        <button type="button">Behind</button>
        <Sheet
          open={shown}
          onOpenChange={setShown}
          title="Choose a player"
          footer={
            <button type="button" className="primary">
              Send
            </button>
          }
        >
          {names.map((name) => (
            <button type="button" className="secondary" key={name}>
              {name}
            </button>
          ))}
        </Sheet>
      </main>
    );
  }
  await render(<Page />);
  await page.getByRole('button', { name: 'Declare' }).click();
  const sheet = page.getByRole('dialog', { name: 'Choose a player' });
  await expect.element(sheet).toBeVisible();
  return sheet;
}

const opener = page.getByRole('button', { name: 'Declare' });
const box = (element: Element) => element.getBoundingClientRect();
const settled = (element: Element) =>
  Promise.all(element.getAnimations().map((a) => a.finished));

/** The system's Reduce motion setting. */
const reduceMotion = (on: boolean) =>
  (
    cdp() as unknown as {
      send: (method: string, params: object) => Promise<unknown>;
    }
  ).send('Emulation.setEmulatedMedia', {
    features: [
      {
        name: 'prefers-reduced-motion',
        value: on ? 'reduce' : 'no-preference',
      },
    ],
  });

afterEach(async () => {
  await reduceMotion(false);
  await page.viewport(390, 844);
});

test('Tab stays inside, both ways', async () => {
  const sheet = (await open()).element();
  await expect.poll(() => sheet.contains(document.activeElement)).toBe(true);
  // The close button is the last stop; Tab wraps from it to the first.
  const close = page.getByRole('button', { name: 'Close' });
  (close.element() as HTMLElement).focus();
  await userEvent.keyboard('{Tab}');
  await expect
    .element(page.getByRole('button', { name: 'Player 1', exact: true }))
    .toHaveFocus();
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  await expect.element(close).toHaveFocus();
});

test('Escape closes it and focus returns to the control that opened it', async () => {
  const sheet = await open();
  await userEvent.keyboard('{Escape}');
  await expect.element(sheet).not.toBeInTheDocument();
  await expect.element(opener).toHaveFocus();
});

test('the close button closes it and focus returns', async () => {
  const sheet = await open();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect.element(sheet).not.toBeInTheDocument();
  await expect.element(opener).toHaveFocus();
});

test('at 320 by 600 only the list scrolls and the main button stays on screen', async () => {
  await page.viewport(320, 600);
  const sheet = (await open()).element();
  await settled(sheet);
  const list = sheet.querySelector('.sheet-body')!;
  const send = page.getByRole('button', { name: 'Send' }).element();
  expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
  expect(sheet.scrollHeight).toBeLessThanOrEqual(sheet.clientHeight);
  const before = box(send);
  expect(before.top).toBeGreaterThan(0);
  expect(before.bottom).toBeLessThanOrEqual(600);
  list.scrollTop = list.scrollHeight;
  expect(box(send).top).toBe(before.top);
  await expect
    .element(page.getByRole('button', { name: 'Player 30' }))
    .toBeInViewport();
  expect(box(sheet).left).toBe(0);
  expect(box(sheet).right).toBe(320);
  expect(Math.round(box(sheet).bottom)).toBe(600);
});

test('on a wide screen it opens in the middle, as a popup does', async () => {
  await page.viewport(1280, 800);
  const sheet = (await open()).element();
  expect(getComputedStyle(sheet).animationName).toBe('popup-in');
  await settled(sheet);
  expect(Math.round(box(sheet).left + box(sheet).right)).toBe(1280);
  expect(Math.round(box(sheet).top + box(sheet).bottom)).toBe(800);
});

test('it slides up, and under Reduce motion it is simply there', async () => {
  const moving = getComputedStyle((await open()).element());
  expect(moving.animationName).toBe('sheet-in');
  expect(moving.animationDuration).toBe('0.23s');
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

  await reduceMotion(true);
  await opener.click();
  const still = page.getByRole('dialog').element();
  expect(getComputedStyle(still).animationDuration).toBe('0s');
  const veil = document.querySelector('.popup-veil')!;
  expect(getComputedStyle(veil).animationDuration).toBe('0s');
});
