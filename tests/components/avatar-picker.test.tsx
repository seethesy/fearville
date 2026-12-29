import '../../app/styles/appearance.css';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AvatarChoices } from '@/components/avatar-picker';

function Picker() {
  const [value, choose] = useState('wizard:gold');
  return (
    <AvatarChoices
      value={value}
      saved="wizard:gold"
      previewId="test"
      preview={false}
      onChange={choose}
      takenBy={(pair) =>
        pair === 'witch:ember'
          ? 'Otto'
          : pair === 'witch:sea'
            ? 'Ivy'
            : undefined
      }
    />
  );
}

test('the artist belongs to Character alone and wrapped color notices keep their space', async () => {
  await page.viewport(320, 640);
  await render(<Picker />);
  await document.fonts.ready;
  const characters = page.getByRole('group', {
    name: 'Character @ash_leefong',
    exact: true,
  });
  await expect
    .element(page.getByRole('group', { name: 'Background', exact: true }))
    .toBeVisible();
  const notice = page.getByRole('status');
  await expect.element(notice).toBeEmptyDOMElement();
  const height = () =>
    document.querySelector('.avatar-choices')!.getBoundingClientRect().height;
  const before = height();
  await characters.getByRole('button', { name: 'Gwendolyn' }).click();
  await expect
    .element(notice)
    .toHaveTextContent('Taken with Gwendolyn: Ember (Otto), Teal (Ivy).');
  await expect
    .element(page.getByRole('button', { name: /Ember, embers, taken by Otto/ }))
    .toBeDisabled();
  expect(height()).toBe(before);
  await characters.getByRole('button', { name: 'Theo' }).click();
  await expect.element(notice).toBeEmptyDOMElement();
  expect(height()).toBe(before);
});
