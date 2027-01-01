import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { UiText } from '@/components/ui-text';

/** A key the registry does not have, whose format is markdown. */
const TIP = 'tips.none.none.0';

test('long text shows its formatting, and a glossary term opens its definition', async () => {
  const { container } = await render(
    <UiText
      id={TIP}
      fallback={
        'A **bold** word, an *aside*, [the rules](/rules) and [[Fear]].\n\n- one\n- two'
      }
    />,
  );
  expect(container.querySelector('strong')?.textContent).toBe('bold');
  expect(container.querySelector('em')?.textContent).toBe('aside');
  expect(container.querySelector('a')?.getAttribute('href')).toBe('/rules');
  expect(
    [...container.querySelectorAll('li')].map((li) => li.textContent),
  ).toEqual(['one', 'two']);
  await page.getByRole('button', { name: 'Fear' }).click();
  await expect
    .element(page.getByText('ability fails to work correctly'))
    .toBeVisible();
});

test('inline text opens no paragraph of its own', async () => {
  const { container } = await render(
    <p>
      <UiText id={TIP} fallback="One *line*." inline />
    </p>,
  );
  expect(container.innerHTML).toBe('<p>One <em>line</em>.</p>');
});

test('a label fills its placeholders and keeps marks as they are', async () => {
  const { container } = await render(
    <>
      <UiText id="lobby.players" values={{ count: 8 }} />
      {' · '}
      <UiText id="role.none.name" fallback="**Plain**" />
    </>,
  );
  expect(container.textContent).toBe('8 players · **Plain**');
});
