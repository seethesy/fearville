import '../../app/styles/parts.css';
import '../../app/styles/role-art.css';
import '../../app/styles/signpost.css';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { roleTips } from '@/lib/game/role-tips';
import { RulesReference } from '@/components/rules-reference';

const popup = (name: string) => page.getByRole('dialog', { name });

test('a role opens with what it is, what it does and its tips, and nothing else', async () => {
  await page.viewport(375, 844);
  await render(<RulesReference start="horrors" />);
  for (const [id, tile, line] of [
    ['teacher', 'Teacher (Villager)', 'Villager · Good · Knowledge'],
    ['monster', 'Monster (Horror)', 'Horror · Evil · Killing'],
    ['sphinx', 'Nightstalker Plus (Haunt)', 'Haunt · Evil · Utility'],
    ['executioner', 'Executioner (Traveler)', 'Traveler · Neutral'],
    ['drunk', 'Drunk (Hidden curse)', 'Curse · Hidden'],
    ['vengeful', 'Vengeful (Known curse)', 'Curse · Known'],
  ]) {
    await page.getByRole('button', { name: tile, exact: true }).click();
    const shown = popup(tile.split(' ')[0]);
    const side = shown.element().querySelector('.role-entry-side')!;
    expect(side.textContent).toBe(line);
    // It wraps between words at most.
    expect(side.scrollWidth).toBeLessThanOrEqual(side.clientWidth);
    expect(
      [...shown.element().querySelectorAll('h3')].map((h) => h.textContent),
    ).toEqual(roleTips('horrors', id).length ? ['Tips'] : []);
    await shown.getByRole('button', { name: 'Close' }).click();
  }
  await page.viewport(390, 844);
});
