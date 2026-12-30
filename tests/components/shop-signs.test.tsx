import '../../app/styles/signpost.css';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';
import { SOON_SIGN } from '@/components/coming-soon';
import { ShopSigns, scriptSigns } from '@/components/shop-signs';

const sign = (name: string) => page.getByRole('radio', { name });
const swings = () =>
  document
    .querySelector('.shop-signs')!
    .getAnimations({ subtree: true })
    .filter((move) => move.effect?.getTiming().iterations === Infinity);

test('one sign for each script the app offers, in either version', () => {
  const names = (on: string[]) =>
    scriptSigns((script) => on.includes(script)).map(({ name }) => name);
  expect(names(['horrors', 'horrorsPlus', 'holyMoonStars'])).toEqual([
    'Horrors of Fearville',
    'Divine Celestials',
  ]);
  expect(names(['celestialsPlus'])).toEqual(['Divine Celestials']);
  expect(names([])).toEqual([]);
});

test('a tap or the keyboard chooses a sign, and its state is spoken', async () => {
  const onChange = vi.fn();
  const signs = scriptSigns(() => true);
  const show = (value: string, disabled = false) => (
    <ShopSigns label="Script" {...{ signs, value, onChange, disabled }} />
  );
  const view = await render(show('horrors'));
  await expect
    .element(page.getByRole('radiogroup', { name: 'Script' }))
    .toBeVisible();
  await expect.element(sign('Horrors of Fearville')).toBeChecked();
  await sign('Divine Celestials').click();
  expect(onChange).toHaveBeenLastCalledWith('holyMoonStars');

  await view.rerender(show('holyMoonStars'));
  await expect.element(sign('Divine Celestials')).toBeChecked();
  // One Tab stop, the chosen sign; an arrow moves and Enter chooses.
  (sign('Divine Celestials').element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowLeft}');
  await expect.element(sign('Horrors of Fearville')).toHaveFocus();
  expect(onChange).toHaveBeenCalledTimes(1);
  await userEvent.keyboard('{Enter}');
  expect(onChange).toHaveBeenLastCalledWith('horrors');

  await view.rerender(show('horrors', true));
  await expect.element(sign('Divine Celestials')).toBeDisabled();
});

test('the sign of a script on its way says so, and hosting never offers it', async () => {
  const onChange = vi.fn();
  const offered = scriptSigns(() => true);
  expect(offered.map(({ id }) => id)).not.toContain(SOON_SIGN.id);
  await render(
    <ShopSigns
      label="Script"
      signs={[...offered, SOON_SIGN]}
      value="horrors"
      onChange={onChange}
    />,
  );
  const soon = page.getByRole('radio', {
    name: 'Harboured Secrets, coming soon',
    exact: true,
  });
  await soon.click();
  expect(onChange).toHaveBeenLastCalledWith(SOON_SIGN.id);
});

test('the signs swing a little, and hang still under Reduce motion', async () => {
  localStorage.removeItem('fearville-motion');
  try {
    await render(
      <ShopSigns
        label="Script"
        signs={scriptSigns(() => true)}
        value="horrors"
        onChange={() => {}}
      />,
    );
    expect(swings()).toHaveLength(2);
    document.documentElement.classList.add('reduce-motion');
    await expect.poll(swings).toEqual([]);
  } finally {
    document.documentElement.classList.remove('reduce-motion');
    localStorage.setItem('fearville-motion', 'off');
  }
});
