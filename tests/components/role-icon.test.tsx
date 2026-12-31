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
  expect(await icon(team('oracle'))).toHaveClass('role-art');
  // A retired role keeps its line icon, in the same colors.
  const medium = await icon(team('medium'));
  expect(medium).not.toHaveClass('role-art');
  expect(color(medium)).toBe(good);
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

/** A painted color as red, green and blue, however the browser writes it. */
function rgb(paint: string) {
  const brush = document.createElement('canvas').getContext('2d')!;
  brush.fillStyle = paint;
  brush.fillRect(0, 0, 1, 1);
  return [...brush.getImageData(0, 0, 1, 1).data].slice(0, 3);
}
function contrast(one: string, two: string) {
  const [light, dark] = [one, two]
    .map((paint) => {
      const [r, g, b] = rgb(paint).map((byte) => {
        const part = byte / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    })
    .sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

test('a curse carries a readable eye in its corner, crossed out when it is hidden', async () => {
  for (const { id, hidden } of CURSES)
    for (const tone of ['team', 'neutral'] as const)
      for (const tile of ['', 'art-on-fill']) {
        // Text on the app's pages is light.
        const drawn = await icon(
          <span style={{ color: 'var(--bright)' }}>
            <CurseIcon curse={id} tone={tone} />
          </span>,
          tile,
        );
        const eye = drawn.querySelector('svg')!;
        const what = `${id} ${tone} ${tile}`;
        expect(eye, what).toHaveClass(hidden ? 'lucide-eye-off' : 'lucide-eye');
        const disc = drawn.querySelector('circle')!;
        expect(
          contrast(getComputedStyle(eye).stroke, getComputedStyle(disc).fill),
          what,
        ).toBeGreaterThan(4.5);
        // It covers a corner: at most a quarter of the drawing.
        const [mark, whole] = [disc, drawn].map((part) =>
          part.getBoundingClientRect(),
        );
        expect(mark.width, what).toBeLessThanOrEqual(whole.width / 2);
        expect(mark.left, what).toBeGreaterThan(whole.left + whole.width / 2);
        expect(mark.top, what).toBeGreaterThan(whole.top + whole.height / 2);
        // The whole icon is hidden from screen readers, the eye with it.
        expect(drawn.getAttribute('aria-hidden')).toBe('true');
      }
  // A role has no eye.
  expect((await icon(team('doctor'))).querySelector('svg')).toBeNull();
});
