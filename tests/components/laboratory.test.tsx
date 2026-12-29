import { useEffect, useState } from 'react';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Laboratory } from '@/components/rite/night-rite/laboratory';
import { pour } from '@/lib/rite/lab';
import type { Vial } from '@/lib/rite/types';

const START = [[0, 1, 1], [1, 1], [0, 0, 0], [2, 2, 2, 2], []];
const shelves = (layers: number[][]): Vial[] =>
  layers.map((own, i) => ({ id: `v${i}`, shape: 0, layers: own }));

/**
 * A member's laboratory on their turn. As the vigil's screen does, it shows a
 * pour at once and waits for the server, which `answer` settles: accepted, or
 * refused with the shelves as they were.
 */
async function open(phase: 'turn' | 'wait' = 'turn') {
  const refused = vi.fn<(reason: string) => void>();
  const sent = vi.fn<(action: string) => void>();
  const server: {
    answer: (accepted: boolean) => void;
    show: (layers: number[][]) => void;
  } = { answer: () => {}, show: () => {} };
  function Vigil() {
    const [vials, setVials] = useState(() => shelves(START));
    const [early, setEarly] = useState<Vial[] | null>(null);
    useEffect(() => {
      server.show = (layers) => setVials(shelves(layers));
    }, []);
    return (
      <Laboratory
        puzzle={{ type: 'lab', phase, turn: 'turn', vials: early ?? vials }}
        busy={!!early}
        onRefused={refused}
        send={(action, payload) => {
          sent(action);
          const { from, to } = payload as { from: string; to: string };
          const after = pour(vials, { from, to });
          if (!after) return Promise.resolve(false);
          setEarly(after);
          return new Promise((resolve) => {
            server.answer = (accepted) => {
              if (accepted) setVials(structuredClone(after));
              setEarly(null);
              resolve(accepted);
            };
          });
        }}
      />
    );
  }
  await render(<Vigil />);
  return { refused, sent, server };
}

const vial = (n: number) =>
  page.getByRole('button', { name: new RegExp(`^Vial ${n}\\b`) });
const announced = page.getByRole('status');

test('a locked vial is refused by tap and by key, says why and stays focusable', async () => {
  const { refused, sent } = await open();
  await expect
    .element(vial(4))
    .toHaveAccessibleName(
      'Vial 4: 4 units of blue with stars; full and locked',
    );
  await vial(4).click();
  expect(refused).toHaveBeenCalledTimes(1);
  expect(refused.mock.lastCall![0]).toMatch(/full of one liquid and locked/);
  await expect.element(vial(4)).toHaveAttribute('aria-pressed', 'false');
  await expect.element(vial(4)).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await userEvent.keyboard(' ');
  expect(refused).toHaveBeenCalledTimes(3);
  await expect.element(vial(4)).toHaveAttribute('aria-pressed', 'false');
  // Nothing was picked, so the next vial tapped is the source.
  await vial(1).click();
  await expect.element(vial(1)).toHaveAttribute('aria-pressed', 'true');
  expect(sent).not.toHaveBeenCalled();
});

test('a pour is announced once the server accepts it, with the vial it locks, and an undo says nothing', async () => {
  const { server } = await open();
  // Vial 4 was locked when the board opened.
  await expect.element(announced).toHaveTextContent(/^$/);
  await vial(1).click();
  await vial(2).click();
  await expect.element(vial(2)).toHaveAccessibleName(/full and locked$/);
  await expect.element(announced).toHaveTextContent(/^$/);
  server.answer(true);
  await expect
    .element(announced)
    .toHaveTextContent(
      /^Poured vial 1 into vial 2\. Vial 2 is full of red with bubbles and locked\.$/,
    );
  // The same shelves in the next poll change nothing; an undo clears it.
  server.show([[0], [1, 1, 1, 1], [0, 0, 0], [2, 2, 2, 2], []]);
  await expect.element(announced).toHaveTextContent(/^Poured vial 1/);
  server.show(START);
  await expect.element(vial(2)).toHaveAccessibleName(/room for 2 more units$/);
  await expect.element(announced).toHaveTextContent(/^$/);
});

test('of another member’s pour only the lock is announced', async () => {
  const { server } = await open('wait');
  server.show([[0], [1, 1, 1, 1], [0, 0, 0], [2, 2, 2, 2], []]);
  await expect
    .element(announced)
    .toHaveTextContent(/^Vial 2 is full of red with bubbles and locked\.$/);
});

test('a pour the server refuses is never announced', async () => {
  const { server } = await open();
  await vial(1).click();
  await vial(2).click();
  await expect.element(vial(2)).toHaveAccessibleName(/full and locked$/);
  server.answer(false);
  await expect.element(vial(2)).toHaveAccessibleName(/room for 2 more units$/);
  await expect.element(announced).toHaveTextContent(/^$/);
});
