import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { CurseIcon, RoleIcon } from '@/components/role-icon';
import { ALL_ROLES, CURSES } from '@/lib/game/types';

/** The icon drawn for `node`, inside text of a color no team has. */
async function icon(node: ReactNode, className = '') {
  const { container } = await render(
    <p className={className} style={{ color: 'rgb(1, 2, 3)' }}>
      {node}
    </p>,
  );
  return container.querySelector('svg')!;
}
const neutral = (id: string) => <RoleIcon role={id} />;
const team = (id: string) => <RoleIcon role={id} tone="team" />;
const color = (svg: Element) => getComputedStyle(svg).color;
const shape = (svg: Element) => svg.innerHTML;
/** The colors a drawing uses, as the browser paints them. */
const painted = (svg: Element) =>
  new Set(
    [...svg.querySelectorAll('path')].flatMap((path) => {
      const { fill, stroke } = getComputedStyle(path);
      return [fill, stroke].filter((paint) => paint !== 'none');
    }),
  );

test('an icon takes the color of the text around it unless it is asked for the team', async () => {
  for (const id of ['doctor', 'monster', 'juror', 'oracle', 'miasma']) {
    const svg = await icon(<RoleIcon role={id} />);
    expect(color(svg)).toBe('rgb(1, 2, 3)');
    expect(svg).not.toHaveAttribute('data-tone');
  }
  // The four color steps of a neutral drawing are the same for every team.
  const doctor = painted(await icon(neutral('watchman')));
  const wraith = painted(await icon(neutral('wraith')));
  expect([...wraith].filter((paint) => !doctor.has(paint))).toEqual([]);
});

test('asked for the team, a drawing and a line icon take its color', async () => {
  const good = color(await icon(team('doctor')));
  const evil = color(await icon(team('monster')));
  const traveler = color(await icon(team('juror')));
  const curse = color(await icon(<CurseIcon curse="sinful" tone="team" />));
  expect(new Set([good, evil, traveler, curse, 'rgb(1, 2, 3)']).size).toBe(5);
  // Divine Celestials keeps its line icons, in the same colors.
  const oracle = await icon(team('oracle'));
  expect(oracle).not.toHaveClass('role-art');
  expect(color(oracle)).toBe(good);
  // The Nightstalker is a Haunt, whatever its id says.
  expect(color(await icon(team('sphinx')))).toBe(evil);
});

test('on a filled tile a team drawing turns dark', async () => {
  const lit = await icon(team('doctor'));
  const dark = await icon(team('doctor'), 'art-on-fill');
  expect(color(dark)).not.toBe(color(lit));
  expect(painted(dark)).not.toEqual(painted(lit));
});

test('the Drunk curse and the retired Drunk role keep separate icons', async () => {
  const role = await icon(neutral('drunk'));
  const curse = await icon(<CurseIcon curse="drunk" />);
  expect(role).not.toHaveClass('role-art');
  expect(curse).toHaveClass('role-art');
});

test('every role and curse has an icon of its own, hidden and at least 24px', async () => {
  const none = shape(await icon(neutral('no-such-role')));
  const seen = new Set([none]);
  const icons = [
    ...ALL_ROLES.map((r) => <RoleIcon key={r.id} role={r.id} />),
    ...CURSES.map((c) => <CurseIcon key={c.id} curse={c.id} />),
  ];
  for (const node of icons) {
    const svg = await icon(node);
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);
    seen.add(shape(svg));
  }
  expect(seen.size).toBe(icons.length + 1);
});
