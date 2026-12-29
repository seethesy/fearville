import '../../app/styles/appearance.css';
import { useState } from 'react';
import { afterEach, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AvatarChoices } from '@/components/avatar-picker';
import type { Picture } from '@/lib/game/avatars';

const TAKEN: Record<string, string> = { 'horned:rose': 'Juniper' };

function Picker({ start }: { start: Picture }) {
  const [picture, setPicture] = useState(start);
  return (
    <div
      data-picture={`${picture.avatar} ${picture.backdrop}`}
      style={{ padding: '0 16px' }}
    >
      <AvatarChoices
        value={picture}
        saved={start}
        previewId="me"
        takenBy={(pair) => TAKEN[pair]}
        onChange={setPicture}
      />
    </div>
  );
}
const row = () => page.getByRole('group', { name: 'Background' });
const scenes = () => row().getByRole('button');
const scene = (n: number) =>
  row().getByRole('button', { name: `Background ${n} of 10`, exact: true });
const drawings = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(`${selector} .avatar-jewel`)].map(
    (el) => /backdrops\/(\w+-\w+)\.svg/.exec(el.style.backgroundImage)?.[1],
  );

afterEach(async () => {
  await page.viewport(390, 844);
});

test('every scene shows the character and color, by its place in the row', async () => {
  await render(<Picker start={{ avatar: 'horned:periwinkle' }} />);
  await expect.element(scenes()).toHaveLength(10);
  // An avatar with no scene saved stands before the first.
  await expect.element(scene(1)).toHaveAttribute('aria-pressed', 'true');
  expect(new Set(drawings('.avatar-backdrops')).size).toBe(10);
  for (const drawing of drawings('.avatar-backdrops'))
    expect(drawing).toMatch(/-periwinkle$/);
  for (const art of document.querySelectorAll('.avatar-backdrops img'))
    expect(art.getAttribute('src')).toBe('/avatars/horned.webp');

  await scene(4).click();
  await expect.element(scene(4)).toHaveAttribute('aria-pressed', 'true');
  await expect.element(scene(1)).toHaveAttribute('aria-pressed', 'false');
  expect(drawings('.avatar-preview')).toEqual(['lake-periwinkle']);
  expect(drawings('.avatar-options')).toEqual(Array(4).fill('lake-periwinkle'));
  await expect.element(page.getByText('not saved yet')).toBeVisible();

  // The scene stays with another color and another character.
  await page.getByRole('button', { name: 'Teal', exact: true }).click();
  await page.getByRole('button', { name: 'Silia', exact: true }).click();
  expect(
    document.querySelector('[data-picture="scarf:sea lake"]'),
  ).toBeTruthy();
  // No name of a scene is on the page or read out.
  const words = [
    document.body.innerText,
    ...[...document.querySelectorAll('[aria-label], [title]')].map(
      (el) => el.ariaLabel + ' ' + el.getAttribute('title'),
    ),
  ];
  expect(words.join(' ')).not.toMatch(/moonrise|lake|damask/i);
});

test('a pair is taken whatever the scene', async () => {
  await render(<Picker start={{ avatar: 'horned:sea', backdrop: 'pines' }} />);
  await expect
    .element(page.getByRole('button', { name: 'Garnet, taken by Juniper' }))
    .toBeDisabled();
  await scene(2).click();
  await expect
    .element(page.getByRole('button', { name: 'Garnet, taken by Juniper' }))
    .toBeDisabled();
  await expect
    .element(page.getByText('Taken with Edward: Garnet (Juniper).'))
    .toBeVisible();
});

test('at 320px the row scrolls sideways by keyboard and the page does not', async () => {
  await page.viewport(320, 720);
  await render(<Picker start={{ avatar: 'witch:moss', backdrop: 'pines' }} />);
  const box = row().element() as HTMLElement;
  // The chosen scene, the last of the row, is in view from the start.
  expect(box.scrollLeft).toBeGreaterThan(0);
  const last = scene(10).element().getBoundingClientRect();
  expect(last.right).toBeLessThanOrEqual(320);

  (scene(1).element() as HTMLElement).focus();
  for (let n = 2; n <= 10; n++) await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(scene(10).element());
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}{Enter}');
  await expect.element(scene(9)).toHaveAttribute('aria-pressed', 'true');
  const at = scene(9).element().getBoundingClientRect();
  expect(at.left).toBeGreaterThanOrEqual(0);
  expect(at.right).toBeLessThanOrEqual(320);
  expect(document.documentElement.scrollWidth).toBe(320);
  for (const button of document.querySelectorAll('.avatar-choices button')) {
    const { width, height } = button.getBoundingClientRect();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
});

test('a photo has no scene to choose', async () => {
  await render(
    <Picker start={{ avatar: 'data:image/jpeg;base64,/9j/AA==' }} />,
  );
  await expect.element(scene(1)).toBeDisabled();
  await expect.element(scene(1)).toHaveAttribute('aria-pressed', 'false');
  await expect
    .element(
      page.getByText('Choose a character to pick a background and a color.'),
    )
    .toBeVisible();
});

test('the artist belongs to Portrait alone and wrapped color notices keep their space', async () => {
  const holders: Record<string, string> = {
    'witch:ember': 'Otto',
    'witch:sea': 'Ivy',
  };
  function Taken() {
    const [picture, setPicture] = useState<Picture>({ avatar: 'wizard:gold' });
    return (
      <AvatarChoices
        value={picture}
        saved={{ avatar: 'wizard:gold' }}
        previewId="me"
        preview={false}
        takenBy={(pair) => holders[pair]}
        onChange={setPicture}
      />
    );
  }
  await page.viewport(320, 640);
  await render(<Taken />);
  await document.fonts.ready;
  const portraits = page.getByRole('group', {
    name: 'Portrait @ash_leefong',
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
  await portraits.getByRole('button', { name: 'Gwendolyn' }).click();
  await expect
    .element(notice)
    .toHaveTextContent('Taken with Gwendolyn: Ember (Otto), Teal (Ivy).');
  await expect
    .element(page.getByRole('button', { name: 'Ember, taken by Otto' }))
    .toBeDisabled();
  expect(height()).toBe(before);
  await portraits.getByRole('button', { name: 'Theo' }).click();
  await expect.element(notice).toBeEmptyDOMElement();
  expect(height()).toBe(before);
});
