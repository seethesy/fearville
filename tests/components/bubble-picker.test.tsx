import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  BubblePicker,
  type BubblePickerProps,
} from '@/components/bubble-picker';

const players = [
  { id: 'p1', name: 'Ava', role: 'doctor' },
  { id: 'p2', name: 'Ben', role: 'monster' },
  { id: 'p3', name: 'Cleo', role: 'judge' },
];
const targets = [
  { value: 'p1', label: 'Ava' },
  { value: 'p2', label: 'Ben', disabled: true, reason: 'Ben is out.' },
  { value: 'p3', label: 'Cleo' },
];
const roles = [
  { value: '', label: 'None' },
  { value: 'doctor', label: 'Doctor' },
  { value: 'monster', label: 'Monster' },
];

/** A picker that keeps its own value, as every caller does. */
async function open(props: Partial<BubblePickerProps> = {}) {
  const onChange = vi.fn();
  function Picker() {
    const [value, setValue] = useState(props.value ?? '');
    return (
      <BubblePicker
        label="Target"
        options={targets}
        players={players}
        {...props}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  }
  await render(<Picker />);
  return onChange;
}

const bubble = (name: string) => page.getByRole('radio', { name });

test('a tap picks a player and moves the check', async () => {
  const onChange = await open({ value: 'p1' });
  await expect
    .element(page.getByRole('radiogroup', { name: 'Target' }))
    .toBeVisible();
  await expect.element(bubble('Ava')).toBeChecked();

  await bubble('Cleo').click();
  expect(onChange).toHaveBeenCalledExactlyOnceWith('p3');
  await expect.element(bubble('Cleo')).toBeChecked();
  await expect.element(bubble('Ava')).not.toBeChecked();
});

test('a player who cannot be picked stays in the list, says why and is never picked', async () => {
  const onChange = await open();
  await expect.element(bubble('Ben')).toHaveAttribute('aria-disabled', 'true');
  await expect
    .element(bubble('Ben'))
    .toHaveAccessibleDescription(/Ben is out\./);

  // `force`: the browser would wait for a disabled button to become enabled.
  await bubble('Ben').click({ force: true });
  await expect
    .element(page.getByRole('note', { name: 'Ben card' }))
    .toHaveTextContent('Can’t pick: Ben is out.');
  expect(onChange).not.toHaveBeenCalled();
});

test('arrow keys, Home and End move the focus; only Enter or Space picks', async () => {
  const onChange = await open({ value: 'p1' });
  await userEvent.keyboard('{Tab}');
  await expect.element(bubble('Ava')).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}');
  await expect.element(bubble('Ben')).toHaveFocus();
  await userEvent.keyboard('{End}');
  await expect.element(bubble('Cleo')).toHaveFocus();
  await userEvent.keyboard('{Home}{End}');
  expect(onChange).not.toHaveBeenCalled();
  await userEvent.keyboard('{Enter}');
  expect(onChange).toHaveBeenCalledExactlyOnceWith('p3');
});

test('a player’s own picker shows no role or team, the Storyteller’s does', async () => {
  await open();
  await bubble('Ava').hover();
  await expect
    .element(page.getByRole('radiogroup'))
    .not.toHaveTextContent(/Doctor|Good|Evil/);
  await open({ label: 'Seat', storyteller: true });
  await page
    .getByRole('radiogroup', { name: 'Seat' })
    .getByRole('radio', { name: 'Ava' })
    .hover();
  await expect
    .element(page.getByRole('note', { name: 'Ava card' }))
    .toHaveTextContent('Doctor');
});

test('a role pick opens from its button, closes on a pick, Escape or a tap outside, and gives the focus back', async () => {
  const onChange = await open({ label: 'Role', options: roles, kind: 'role' });
  const trigger = page.getByRole('button', { name: /^Role: / });
  const list = page.getByRole('radiogroup', { name: 'Role' });
  await expect.element(trigger).toHaveAccessibleName('Role: Choose…');
  await expect.element(list).not.toBeInTheDocument();

  await trigger.click();
  await expect.element(list).toBeVisible();
  await expect.element(bubble('None')).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await expect.element(list).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
  expect(onChange).not.toHaveBeenCalled();

  await trigger.click();
  await bubble('Doctor').click();
  await expect.element(list).not.toBeInTheDocument();
  await expect.element(trigger).toHaveAccessibleName('Role: Doctor');
  await expect.element(trigger).toHaveFocus();

  await trigger.click();
  await userEvent.click(document.body, { position: { x: 380, y: 800 } });
  await expect.element(list).not.toBeInTheDocument();
});

test('a multi-pick is a group of checkboxes that reports the one toggled', async () => {
  const onChange = vi.fn();
  await render(
    <BubblePicker
      label="Nights"
      kind="plain"
      options={['1', '2', '3'].map((n) => ({ value: n, label: `Night ${n}` }))}
      value=""
      values={['1', '3']}
      onChange={onChange}
    />,
  );
  await expect
    .element(page.getByRole('group', { name: 'Nights' }))
    .toBeVisible();
  for (const [night, checked] of [
    ['Night 1', true],
    ['Night 2', false],
    ['Night 3', true],
  ] as const)
    await expect
      .element(page.getByRole('checkbox', { name: night }))
      .toHaveAttribute('aria-checked', String(checked));
  await page.getByRole('checkbox', { name: 'Night 3' }).click();
  expect(onChange).toHaveBeenCalledExactlyOnceWith('3');
});

test('a disabled picker keeps its answer and ignores taps', async () => {
  const onChange = await open({ value: 'p1', disabled: true });
  await bubble('Cleo').click({ force: true });
  expect(onChange).not.toHaveBeenCalled();
  await expect.element(bubble('Ava')).toBeChecked();
});
