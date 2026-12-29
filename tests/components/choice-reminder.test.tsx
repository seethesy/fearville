import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ChoiceReminder } from '@/app/table/page/choice-reminder';
import { OnceQuestion } from '@/components/night-choice/once-question';
import { Sheet } from '@/components/ui/sheet';
import { allowHaptics } from '@/lib/native/bridge';

const DOUBLE = [80, 100, 80];
const vibrate = vi.fn<(pattern: unknown) => boolean>(() => true);
beforeEach(async () => {
  await page.viewport(390, 844);
  vibrate.mockClear();
  Object.defineProperty(navigator, 'vibrate', {
    configurable: true,
    value: vibrate,
  });
});
afterEach(() => allowHaptics(true));
/** The buzzes since the last look, over `ms`. */
const buzzes = async (ms = 1_200) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  return vibrate.mock.calls.splice(0).map(([pattern]) => pattern);
};

/** A tall Tonight card below `above` pixels of other things. */
function Table({
  choice,
  above = 0,
}: {
  choice: string | null;
  above?: number;
}) {
  const [sheet, setSheet] = useState(false);
  const [puzzle, setPuzzle] = useState(false);
  const [notes, setNotes] = useState(false);
  return (
    <>
      <button onClick={() => setNotes((on) => !on)}>Notes</button>
      <button onClick={() => setSheet(true)}>Role</button>
      <button onClick={() => setPuzzle(true)}>Puzzle</button>
      <div style={{ height: above }} />
      <section
        data-slot="tonight-card"
        style={{ height: 500 }}
        hidden={notes}
        aria-label="Tonight"
      >
        <button>Choose</button>
      </section>
      <Sheet open={sheet} onOpenChange={setSheet} title="Your role">
        A long text about it.
      </Sheet>
      {puzzle && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 50 }}
          data-testid="puzzle"
        >
          <button onClick={() => setPuzzle(false)}>Back</button>
        </div>
      )}
      <ChoiceReminder choice={choice} />
    </>
  );
}
const press = (name: string) => page.getByRole('button', { name }).click();

test('the card in view keeps the phone still; a tab, a sheet or a puzzle over it buzzes', async () => {
  await render(<Table choice="a" />);
  expect(await buzzes()).toEqual([]);

  await press('Notes');
  expect(await buzzes()).toEqual([DOUBLE]);
  await press('Notes');
  expect(await buzzes(2_000)).toEqual([]);

  await press('Role');
  expect(await buzzes()).toEqual([DOUBLE]);
  await page.getByRole('button', { name: 'Close' }).click();
  expect(await buzzes(2_000)).toEqual([]);

  await press('Puzzle');
  expect(await buzzes()).toEqual([DOUBLE]);
  await press('Back');
  expect(await buzzes()).toEqual([]);
});

test('the choice’s own question over the card is no reason to buzz', async () => {
  const ask = (open: boolean) => (
    <>
      <Table choice="a" />
      <OnceQuestion
        open={open}
        once={{ ask: 'Visit {who}?' }}
        who="P3"
        pick=""
        clock={null}
        online
        onClose={() => {}}
        onConfirm={() => {}}
      />
    </>
  );
  const { rerender } = await render(ask(false));
  await buzzes();
  await rerender(ask(true));
  await expect
    .element(page.getByRole('alertdialog', { name: 'Visit P3?' }))
    .toBeVisible();
  expect(await buzzes(11_000)).toEqual([]);
});

test('scrolled out of view the card does not count as on screen', async () => {
  await render(<Table choice="a" above={1_500} />);
  expect(await buzzes()).toEqual([DOUBLE]);
  document.querySelector('[data-slot="tonight-card"]')!.scrollIntoView();
  expect(await buzzes()).toEqual([]);
});

test('no choice, or Vibration off: the phone lies still', async () => {
  const { rerender } = await render(<Table choice={null} above={1_500} />);
  expect(await buzzes()).toEqual([]);
  allowHaptics(false);
  await rerender(<Table choice="a" above={1_500} />);
  expect(await buzzes()).toEqual([]);
});

test('a choice that opens on the card in view taps once', async () => {
  const { rerender } = await render(<Table choice={null} />);
  await rerender(<Table choice="a" />);
  expect(await buzzes()).toEqual([10]);
});
