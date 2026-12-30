// Every role's name on its tile, measured in a real browser: whole words
// inside the tile's inner edge, never smaller than 11px.
import '../../app/styles/table-marks.css';
import '../../app/styles/parts.css';
import '../../app/styles/role-art.css';
import '../../app/styles/signpost.css';
import '../../app/styles/night.css';
import '../../app/styles/notes.css';
import '../../app/styles/setup.css';
import { afterEach, expect, inject, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { FitName } from '@/components/fit-name';
import { NotesRoles } from '@/components/player-notes/roles';
import { NotesPlayers } from '@/components/player-notes/players';
import { PlaceChip } from '@/components/role-assignment-palette';
import { RolePicker } from '@/components/role-picker';
import { RoleTiles } from '@/components/role-sheet';
import { RulesReference } from '@/components/rules-reference';
import { CURSES, HMS_ROLES, HOF_ROLES, scriptRoles } from '@/lib/game/types';
import { longestWord } from '@/lib/name-width';

/** How far in the gold outline of a notched tile reaches. */
const EDGE = 4.5;
const SMALLEST = 11;
const SCRIPTS = ['horrorsPlus', 'celestialsPlus'] as const;
type Script = (typeof SCRIPTS)[number];
const nothing = () => {};

/** A page of this width, with the margins every page has. */
const Page = ({
  width,
  children,
}: React.PropsWithChildren<{ width: number }>) => (
  <div data-testid="page" style={{ width: width - 32 }}>
    {children}
  </div>
);
const walls = {
  notes: (script: Script) => (
    <NotesRoles
      game={{ ...inject('tables').secondNight, script }}
      notes={{ text: '', roles: {}, players: {} }}
      ready
      update={nothing}
    />
  ),
  setup: (script: Script) => (
    <RolePicker
      game={{ ...inject('tables').lobby, script }}
      refresh={async () => {}}
    />
  ),
  pickers: (script: Script) => (
    <RoleTiles
      label="Role"
      roles={scriptRoles(script)}
      value=""
      onPick={nothing}
    />
  ),
  rules: (script: Script) => (
    <RulesReference
      start={script === 'horrorsPlus' ? 'horrors' : 'holyMoonStars'}
    />
  ),
};

type Fitted = { name: string; size: number; problems: string[] };
/** What a line never breaks inside: a word, or its part up to a hyphen. */
const WORD = /[^\s-]+-?/g;
/** Each name on a tile or a button: its font size, and the words that do not fit. */
const fitted = (): Fitted[] =>
  [...document.querySelectorAll<HTMLElement>('button .fit-name')].map((el) => {
    const tile = el.closest('button')!.getBoundingClientRect();
    const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const problems: string[] = [];
    for (let text = words.nextNode(); text; text = words.nextNode())
      for (const { 0: word, index } of text.textContent!.matchAll(WORD)) {
        const range = document.createRange();
        range.setStart(text, index);
        range.setEnd(text, index + word.length);
        const lines = [...range.getClientRects()];
        if (
          lines.length !== 1 ||
          lines[0].left < tile.left + EDGE ||
          lines[0].right > tile.right - EDGE
        )
          problems.push(word);
      }
    return {
      name: el.textContent!,
      size: Number.parseFloat(getComputedStyle(el).fontSize),
      problems,
    };
  });
const inRow = () => {
  const tops = [...document.querySelectorAll('.fit-tiles')].map((wall) => {
    const tiles = [...wall.querySelectorAll('.notched')].map(
      (t) => t.getBoundingClientRect().top,
    );
    return tiles.filter((top) => top === tiles[0]).length;
  });
  return Math.max(...tops);
};

afterEach(() => {
  document.documentElement.style.fontSize = '';
});

test('the letters’ widths are those of the font', async () => {
  await document.fonts.load('700 100px Manrope');
  await render(
    <>
      {[...HOF_ROLES, ...HMS_ROLES, ...CURSES].map(({ id, name }) => (
        <FitName key={id} name={name} />
      ))}
    </>,
  );
  for (const el of document.querySelectorAll<HTMLElement>('.fit-name')) {
    const name = el.textContent!;
    const word = name
      .match(WORD)!
      .sort((a, b) => longestWord(b) - longestWord(a))[0];
    el.textContent = word;
    el.style.cssText =
      'display:inline-block;max-width:none;font-size:100px;font-weight:700';
    const width = el.getBoundingClientRect().width / 100;
    // Never too narrow, and hardly too wide: the font moves some pairs of
    // letters closer together, as in “Va”, which the sum leaves out.
    expect(longestWord(name), name).toBeGreaterThanOrEqual(width - 0.002);
    expect(longestWord(name), name).toBeLessThan(width * 1.04);
  }
});

for (const [where, wall] of Object.entries(walls))
  for (const script of SCRIPTS)
    test(`${where}, ${script}: every name stands whole inside its tile`, async () => {
      const screen = await render(<Page width={390}>{wall(script)}</Page>);
      for (const width of [390, 375, 320]) {
        await page.viewport(width, 844);
        // The same page made narrower or wider fits its names again.
        await screen.rerender(<Page width={width}>{wall(script)}</Page>);
        const names = fitted();
        expect(names.length).toBeGreaterThan(20);
        expect(names.filter((n) => n.problems.length)).toEqual([]);
        expect(names.filter((n) => n.size < SMALLEST - 0.01)).toEqual([]);
        // Only a name that is too long is smaller than the others.
        const most = Math.max(...names.map((n) => n.size));
        expect(
          names.find((n) => n.name === 'Judge' || n.name === 'Halo')!.size,
        ).toBe(most);
        const row = where === 'rules' ? 3 : width === 320 ? 3 : 4;
        if (script === 'horrorsPlus') expect(inRow()).toBe(row);
        else expect(inRow()).toBeGreaterThanOrEqual(3);
      }
      await page.viewport(390, 844);
    });

test('very large text has fewer tiles in a row, with every name whole', async () => {
  document.documentElement.style.fontSize = '32px';
  await render(<Page width={375}>{walls.notes('horrorsPlus')}</Page>);
  expect(inRow()).toBe(2);
  expect(fitted().filter((n) => n.problems.length)).toEqual([]);
  expect(Math.min(...fitted().map((n) => n.size))).toBeGreaterThanOrEqual(21.9);
});

test('a role on a player’s row in setup stands whole on its button', async () => {
  const chips = (
    <>
      {[...HOF_ROLES, ...HMS_ROLES].map(({ id }) => (
        <span key={id} className="place-slot">
          <PlaceChip
            item={{ kind: 'role', id, from: '' }}
            held={false}
            label={id}
            drag={{} as React.ComponentProps<typeof PlaceChip>['drag']}
            onClick={nothing}
          />
        </span>
      ))}
    </>
  );
  await render(chips);
  for (const width of [390, 320]) {
    await page.viewport(width, 844);
    expect(fitted().filter((n) => n.problems.length)).toEqual([]);
    expect(Math.min(...fitted().map((n) => n.size))).toBeGreaterThanOrEqual(11);
  }
  await page.viewport(390, 844);
});

test('a role guess in Notes stands whole beside Maybe and Confirmed', async () => {
  const longest = [...HOF_ROLES, ...HMS_ROLES]
    .toSorted((a, b) => longestWord(b.name) - longestWord(a.name))
    .slice(0, 6);
  const game = inject('tables').secondNight;
  const guessed = game.players[1];
  const wall = (width: number, id: string) => (
    <Page width={width}>
      <NotesPlayers
        game={game}
        notes={{
          text: '',
          roles: {},
          players: { [guessed.id]: { role: id, confidence: 'confirmed' } },
        }}
        ready
        update={nothing}
      />
    </Page>
  );
  const screen = await render(wall(390, 'doctor'));
  await page
    .getByRole('button', { name: new RegExp(`^\\d+ ?${guessed.name}`) })
    .click();
  for (const width of [390, 375, 320]) {
    await page.viewport(width, 844);
    for (const { id } of longest) {
      await screen.rerender(wall(width, id));
      expect(fitted().filter((n) => n.problems.length)).toEqual([]);
    }
  }
  await page.viewport(390, 844);
});
