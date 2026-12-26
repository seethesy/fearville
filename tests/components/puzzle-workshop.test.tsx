import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PuzzleTuning } from '@/components/admin/puzzles';
import {
  DEFAULT_GENERATION,
  type GenerationSettings,
} from '@/lib/rite/generation-settings';

afterEach(() => vi.unstubAllGlobals());

/** The workshop on the Standard laboratory, with a server that keeps saves. */
async function openLab() {
  const saved: GenerationSettings[] = [];
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    const body =
      typeof init?.body === 'string'
        ? (JSON.parse(init.body) as { settings: GenerationSettings })
        : undefined;
    if (body) saved.push(body.settings);
    return Response.json({
      settings: body?.settings ?? DEFAULT_GENERATION,
      revision: saved.length,
    });
  });
  await render(<PuzzleTuning />);
  await page.getByRole('combobox', { name: /^Puzzle/ }).selectOptions('lab');
  return saved;
}
const liquids = () => page.getByLabelText('Liquids', { exact: true });
const units = () => page.getByLabelText('Units per vial');
const publish = () => page.getByRole('button', { name: 'Publish settings' });

test('the laboratory shows its liquids and units, and publishes both', async () => {
  const saved = await openLab();
  await expect.element(liquids()).toHaveValue(6);
  await expect.element(units()).toHaveValue(4);
  await liquids().fill('4');
  await units().fill('4');
  await page.getByLabelText('Maximum optimal pours').fill('14');
  await publish().click();
  await expect.element(page.getByText('Published revision 1.')).toBeVisible();
  expect(saved[0].profiles.standard.lab).toEqual({
    minMoves: 14,
    maxMoves: 14,
    colors: 4,
    units: 4,
  });
});

test('a size with no stored board is refused with the sizes to choose from', async () => {
  const saved = await openLab();
  await units().fill('5');
  await publish().click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent(
      /standard: no stored laboratory has 6 liquids of 5 units\. Choose 3 or 4 liquids of 3 units/,
    );
  expect(saved).toHaveLength(0);
});
