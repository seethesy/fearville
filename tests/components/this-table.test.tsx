// How a table plays: the choices of the Host a Table popup and of the
// Storyteller's own table, by tap and by keyboard, what a refused change shows,
// where there is nothing to change, what a player's lobby says of where they
// play and whether the game is rated, and what the admin's rule that rated
// games need the AI Storyteller changes in all of them.
import '../../app/styles/this-table.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { TableActions, TableOnline } from '@/hooks/use-table-actions';
import { AiTableFacts } from '@/components/ai-table-facts';
import { ShortNotice } from '@/components/short-notice';
import {
  OrganizerRated,
  TableFacts,
  ThisTable,
  WhereSwitch,
} from '@/components/this-table';
import { WhereNotice } from '@/app/table/page/where-notice';
import type { GameView } from '@/lib/game/view';

const choice = (name: string) => page.getByRole('button', { name });
const where = () => page.getByRole('group', { name: 'Where you play' });
const rated = () => page.getByRole('checkbox', { name: 'Rated' });

/** The admin's switches that are off, as the app reads them. */
let off: string[] = [];
beforeEach(() => {
  off = ['ai.rated'];
  vi.spyOn(window, 'fetch').mockImplementation(async () =>
    Response.json({ maintenance: null, off, builds: {} }),
  );
});
afterEach(() => vi.restoreAllMocks());

const lobby = (over: Partial<GameView> = {}) =>
  ({
    code: '123456',
    me: 'host',
    host: true,
    sandbox: false,
    online: null,
    phase: 'lobby',
    ranked: true,
    version: 3,
    ...over,
  }) as GameView;
const online = { transcript: 't' } as GameView['online'];

/** The Storyteller's panel at a table that answers `answer`. */
function panel(
  game: GameView,
  answer: () => Response | Promise<Response> = () =>
    Response.json({ version: 4 }),
  connected = true,
) {
  const sent: unknown[] = [];
  const refresh = vi.fn(async () => {});
  const send = vi.fn(async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(init?.body as string));
    return answer();
  });
  const ui = (view: GameView) => (
    <TableActions.Provider value={send as never}>
      <TableOnline.Provider value={connected}>
        <ThisTable game={view} refresh={refresh} heading />
        <OrganizerRated game={view} refresh={refresh} />
      </TableOnline.Provider>
    </TableActions.Provider>
  );
  return { ui: ui(game), again: ui, sent, refresh };
}

test('both choices are named and spoken as chosen or not, and the keyboard changes them', async () => {
  const onChange = vi.fn();
  const view = await render(<WhereSwitch online={false} onChange={onChange} />);
  await expect.element(where()).toBeVisible();
  await expect
    .element(choice('In person'))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(choice('Online'))
    .toHaveAttribute('aria-pressed', 'false');
  for (const name of ['In person', 'Online']) {
    const box = choice(name).element().getBoundingClientRect();
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  await userEvent.keyboard('{Tab}{Tab}{Enter}');
  expect(onChange.mock.calls).toEqual([[true]]);
  await view.rerender(<WhereSwitch online onChange={onChange} />);
  await expect
    .element(choice('Online'))
    .toHaveAttribute('aria-pressed', 'true');
  // The chosen half again asks for nothing.
  await userEvent.keyboard('{Enter}');
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('the Storyteller’s tap shows at once and is sent once', async () => {
  let answer = () => {};
  const { ui, again, sent, refresh } = panel(
    lobby(),
    () =>
      new Promise((resolve) => {
        answer = () => resolve(Response.json({ version: 4 }));
      }),
  );
  const view = await render(ui);
  await expect
    .element(page.getByRole('heading', { name: 'This table' }))
    .toBeVisible();
  await choice('Online').click();
  await expect
    .element(choice('Online'))
    .toHaveAttribute('aria-pressed', 'true');
  expect(sent).toEqual([{ action: 'setOnline', online: true, version: 3 }]);
  await view.rerender(again(lobby({ online })));
  answer();
  await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  await expect
    .element(choice('Online'))
    .toHaveAttribute('aria-pressed', 'true');
});

test('a refused change goes back and says why beside it', async () => {
  const { ui } = panel(lobby(), () =>
    Response.json({ error: 'The table stays in person.' }, { status: 400 }),
  );
  await render(ui);
  await choice('Online').click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('The table stays in person.');
  await expect
    .element(choice('In person'))
    .toHaveAttribute('aria-pressed', 'true');
});

test('nothing can be changed while the connection is down', async () => {
  await render(panel(lobby(), undefined, false).ui);
  await expect.element(choice('Online')).toBeDisabled();
  await expect.element(rated()).toBeDisabled();
});

test('Rated is turned off and on in the lobby, and a refused change goes back', async () => {
  let refuse = false;
  const { ui, again, sent } = panel(lobby(), () =>
    refuse
      ? Response.json({ error: 'Not this time.' }, { status: 400 })
      : Response.json({ version: 4 }),
  );
  const view = await render(ui);
  await expect.element(rated()).toBeChecked();
  await rated().click();
  expect(sent).toEqual([{ action: 'setRanked', ranked: false, version: 3 }]);
  await view.rerender(again(lobby({ ranked: false })));
  await expect.element(rated()).not.toBeChecked();
  refuse = true;
  await rated().click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('Not this time.');
  await expect.element(rated()).not.toBeChecked();
});

test('once the game has started Rated is locked and shows its value', async () => {
  const view = await render(panel(lobby({ phase: 'night' })).ui);
  await expect.element(rated()).toBeDisabled();
  await expect.element(rated()).toBeChecked();
  await expect.element(choice('Online')).toBeEnabled();
  await view.rerender(panel(lobby({ phase: 'night', ranked: false })).ui);
  await expect.element(rated()).toBeDisabled();
  await expect.element(rated()).not.toBeChecked();
});

test('with Online Play off an online table can still meet in person, and one in person is not offered it', async () => {
  off = ['online', 'ai.rated'];
  const view = await render(panel(lobby()).ui);
  await expect.poll(() => where().elements().length).toBe(0);
  await expect.element(rated()).toBeEnabled();
  await view.rerender(panel(lobby({ online })).ui);
  await expect.element(choice('In person')).toBeEnabled();
});

for (const [what, over] of [
  ['a player', { host: false }],
  ['an admin looking on', { observer: true }],
  ['the Sandbox', { sandbox: true }],
  ['a table the AI Storyteller runs', { storyteller: {} }],
] as [string, Partial<GameView>][])
  test(`${what} has no choice to change`, async () => {
    await render(panel(lobby(over)).ui);
    expect(where().elements()).toHaveLength(0);
    expect(rated().elements()).toHaveLength(0);
  });

test('a player’s lobby says how the table plays, and a switch is told to everyone', async () => {
  const seen = (game: GameView) => (
    <>
      <TableFacts game={game} />
      <WhereNotice game={game} />
      <ShortNotice />
    </>
  );
  const facts = page.getByRole('list', { name: 'This table' });
  const view = await render(seen(lobby({ host: false })));
  await expect.element(facts).toHaveTextContent('In personRated');
  expect(document.querySelector('.short-notice')?.textContent).toBe('');

  await view.rerender(seen(lobby({ host: false, online })));
  await expect.element(facts).toHaveTextContent('OnlineRated');
  await expect
    .element(page.getByText('This table is online. Talk in Messages.'))
    .toBeVisible();
  await view.rerender(seen(lobby({ host: false })));
  await expect
    .element(page.getByText('This table is in person. Talk face to face.'))
    .toBeVisible();
  await view.rerender(seen(lobby({ host: false, ranked: false })));
  await expect.element(facts).toHaveTextContent('In personNot rated');
});

const ai = (over: object = {}) =>
  lobby({
    host: false,
    storyteller: { ai: true, organizer: true, ...over },
  } as Partial<GameView>);

test('the organizer of a table the AI Storyteller runs has the Rated switch, and nobody else there', async () => {
  const { ui, sent } = panel(ai());
  const view = await render(ui);
  await expect.element(rated()).toBeChecked();
  await rated().click();
  expect(sent).toEqual([{ action: 'setRanked', ranked: false, version: 3 }]);
  await view.rerender(panel(ai({ organizer: false })).ui);
  await expect.poll(() => rated().elements().length).toBe(0);
});

test('what a table the AI Storyteller runs is says whether its next game is rated', async () => {
  const facts = (casual: boolean) => (
    <AiTableFacts
      notice={{
        storyteller: 'ai',
        casual,
        seats: 10,
        minSeats: 5,
        online: false,
      }}
    />
  );
  const view = await render(facts(false));
  await expect
    .element(page.getByText('It changes the Elo of everyone who plays'))
    .toBeVisible();
  await view.rerender(facts(true));
  await expect
    .element(page.getByText('Not rated. It changes nobody’s Elo.'))
    .toBeVisible();
});

test('while rated games need the AI Storyteller, a person’s next game is not rated and says why', async () => {
  off = [];
  const why = page.getByText('Rated games need the AI Storyteller.');
  const facts = page.getByRole('list', { name: 'This table' });
  // The lobby's own choice is on: the rule outweighs it.
  const view = await render(panel(lobby()).ui);
  await expect.element(why).toBeVisible();
  await expect.element(rated()).not.toBeChecked();
  await expect.element(rated()).toBeDisabled();
  await expect
    .element(rated())
    .toHaveAccessibleDescription('Rated games need the AI Storyteller.');

  // A game that started rated stays so.
  await view.rerender(panel(lobby({ phase: 'night' })).ui);
  await expect.element(rated()).toBeChecked();
  expect(why.elements()).toHaveLength(0);

  // A table the AI Storyteller runs is not touched by it.
  await view.rerender(panel(ai()).ui);
  await expect.element(rated()).toBeChecked();
  await expect.element(rated()).toBeEnabled();
  expect(why.elements()).toHaveLength(0);

  await view.rerender(<TableFacts game={lobby({ host: false })} />);
  await expect.element(facts).toHaveTextContent('In personNot rated');
  await view.rerender(<TableFacts game={ai({ organizer: false })} />);
  await expect.element(facts).toHaveTextContent('In personRated');
});
