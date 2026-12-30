import '../../app/styles/parts.css';
import '../../app/styles/role-art.css';
import '../../app/styles/signpost.css';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { RulesReference } from '@/components/rules-reference';

const sign = (name: string) => page.getByRole('radio', { name, exact: true });
const SOON = 'Harboured Secrets, coming soon';
const TEAMS = {
  Villagers: [
    'Mermaid',
    'Marine',
    'Deepsea Diver',
    'Captain',
    'First Mate',
    'Engineer',
    'Surfer',
    'Harbormaster',
    'Fisherman',
  ],
  Travelers: ['Nessy', 'Fluffy'],
  Haunts: ['Siren', 'Bakunawa', 'Corsair', 'Colossal Squid'],
  Horrors: ['Blackbeard', 'Scylla', 'Kraken'],
};
const soonTiles = (under: Pick<Element, 'querySelectorAll'> = document) => [
  ...under.querySelectorAll<HTMLElement>('.role-tile.is-soon'),
];
const nameOf = (tile: Element) =>
  tile.querySelector('.role-tile-name')!.textContent;

test('the roles of the script on its way stand in their teams with their icons', async () => {
  await render(<RulesReference start="horrors" />);
  await sign(SOON).click();
  await expect.element(page.getByText('Coming soon').first()).toBeVisible();
  for (const [team, names] of Object.entries(TEAMS)) {
    const side = page.getByRole('region', { name: team, exact: true });
    const tiles = soonTiles(side.element());
    expect(tiles.map(nameOf)).toEqual(names);
    for (const tile of tiles)
      expect(tile.querySelector('svg path'), nameOf(tile)!).not.toBeNull();
  }
  // No role of a script that can be played stands among them.
  expect(document.querySelectorAll('button.role-tile')).toHaveLength(5);
});

test('its tiles are not controls: they open nothing and Tab passes them', async () => {
  await render(<RulesReference start="horrors" />);
  await sign(SOON).click();
  const tiles = soonTiles();
  expect(tiles).toHaveLength(19);
  for (const tile of tiles) {
    expect(tile.matches('button, a, [tabindex], [role]')).toBe(false);
    expect(tile.querySelector('button, a, [tabindex]')).toBeNull();
    tile.click();
  }
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  (sign(SOON).element() as HTMLElement).focus();
  const stops = new Set<Element>();
  for (let i = 0; i < 40 && !stops.has(document.activeElement!); i++) {
    stops.add(document.activeElement!);
    await userEvent.tab();
  }
  expect(stops.size).toBeGreaterThan(8);
  for (const tile of tiles)
    for (const stop of stops) expect(tile.contains(stop)).toBe(false);
});

test('its curse is the last one under every sign, marked hidden', async () => {
  await render(<RulesReference start="horrors" />);
  for (const name of ['Horrors of Fearville', 'Divine Celestials', SOON]) {
    await sign(name).click();
    await expect.element(sign(name)).toBeChecked();
    const curses = document.querySelectorAll('.role-tile[data-team="curse"]');
    expect(curses).toHaveLength(6);
    const lost = curses[5];
    expect(lost.textContent).toBe('Lost, hidden curseComing soon');
    expect(lost.querySelector('.lucide-eye-off')).not.toBeNull();
    expect(lost.matches('button')).toBe(false);
  }
});

test('the search and the side filter pass over it, and the page still starts on its own script', async () => {
  const view = await render(<RulesReference start="holyMoonStars" />);
  await expect.element(sign('Divine Celestials')).toBeChecked();
  await sign(SOON).click();
  // Nothing to filter among roles that open nothing.
  expect(page.getByRole('radiogroup', { name: 'Side' }).elements()).toEqual([]);
  for (const word of ['Kraken', 'Lost', 'Harboured']) {
    await page.getByRole('searchbox').fill(word);
    await expect.poll(() => soonTiles().length).toBe(0);
    expect(document.body.textContent).not.toContain('Harbormaster');
  }
  await page.getByRole('searchbox').fill('');
  await expect.poll(() => soonTiles().length).toBe(19);
  await view.unmount();
  await render(<RulesReference start="holyMoonStars" />);
  await expect.element(sign('Divine Celestials')).toBeChecked();
});
