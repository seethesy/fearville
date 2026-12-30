import '../../app/styles/day.css';
import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { BreakCurse, breaksCurse } from '@/app/table/page/break-curse';

const views = () => inject('tables').celestials.redTulip;
const button = (name: string | RegExp) => page.getByRole('button', { name });
const curse = (name: string) => page.getByRole('radio', { name });
const CURSES = ['Drunk', 'Vengeful', 'Sinful', 'Fractured', 'Amnesiac'];

/** The panel as the dead Red Tulip has it, on the narrowest phone. */
async function panel(when: 'night' | 'day', refuse?: string) {
  await page.viewport(320, 640);
  const submit = vi.fn(async () => refuse);
  await render(
    <BreakCurse
      control={views()[when].controls.find(breaksCurse)!}
      submit={submit as never}
      controlPending={() => 'idle'}
      online
    />,
  );
  return submit;
}

for (const when of ['night', 'day'] as const)
  test(`a dead Red Tulip sees every curse in play and breaks one, by ${when}`, async () => {
    const submit = await panel(when);
    await expect.element(button('Choose a curse')).toBeDisabled();
    for (const name of CURSES) await expect.element(curse(name)).toBeVisible();
    const box = document.querySelector('.break-curse')!;
    expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
    await curse('Drunk').click();
    await expect
      .element(page.getByText(/^Your ability works as if you were feared/))
      .toBeVisible();
    await button('Break Drunk').click();
    expect(submit).toHaveBeenCalledOnce();
    expect((submit.mock.lastCall as unknown[])[1]).toMatchObject({
      curse: 'drunk',
    });
  });

test('a refusal is read out until they choose again', async () => {
  await panel('day', 'Choose one of the curses.');
  await curse('Sinful').click();
  await button('Break Sinful').click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('Choose one of the curses.');
  await curse('Drunk').click();
  expect(page.getByRole('alert').query()).toBeNull();
});

test('nothing is left to choose once they have', () => {
  expect(views().after.controls.some(breaksCurse)).toBe(false);
});
