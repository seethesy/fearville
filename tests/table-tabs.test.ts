import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BAR_ITEMS,
  barRow,
  phoneBar,
  tableTabs,
  type TableTab,
} from '../app/table/page/tabs.ts';

const players = Array.from({ length: 7 }, (_, seat) => ({ seat }));
const viewers = [
  { name: 'Storyteller in the lobby', phase: 'lobby', host: true },
  { name: 'Storyteller in a game', phase: 'night', host: true },
  { name: 'player in the lobby', phase: 'lobby', host: false },
  { name: 'player in a game', phase: 'discussion', host: false },
] as const;
const tabsFor = (viewer: (typeof viewers)[number]) =>
  tableTabs({ phase: viewer.phase, host: viewer.host, players });
const labels = (tabs: TableTab[]) => tabs.map((tab) => tab.label);

void test('the Storyteller and a player in a game have six tabs and a player in the lobby four, in sidebar order', () => {
  assert.deepEqual(labels(tabsFor(viewers[0])), [
    'Lobby',
    'Setup',
    'Messages',
    'Session Recap',
    'Rules',
    'Controls',
  ]);
  assert.deepEqual(labels(tabsFor(viewers[1])), [
    'Game',
    'Seats',
    'Messages',
    'Session Recap',
    'Rules',
    'Controls',
  ]);
  assert.deepEqual(labels(tabsFor(viewers[2])), [
    'Lobby',
    'Cosmetic',
    'Session Recap',
    'Rules',
  ]);
  assert.deepEqual(labels(tabsFor(viewers[3])), [
    'Game',
    'Notes',
    'Messages',
    'Cosmetic',
    'Session Recap',
    'Rules',
  ]);
});

void test('no two tabs of a viewer share an icon and each tab keeps its own', () => {
  for (const viewer of viewers) {
    const tabs = tabsFor(viewer);
    const icons = tabs.map((tab) => tab.icon);
    assert.equal(new Set(icons).size, icons.length, viewer.name);
    const icon = (value: string) =>
      tabs.find((tab) => tab.value === value)?.icon;
    assert.equal(icon('script'), 'rules', viewer.name);
    if (viewer.host) {
      assert.equal(icon('recap'), 'recap', viewer.name);
      assert.equal(icon('control'), 'controls', viewer.name);
    }
  }
});

void test('the Storyteller’s second tab is Setup in the lobby and Seats once the game starts', () => {
  const second = (viewer: (typeof viewers)[number]) => tabsFor(viewer)[1];
  assert.equal(second(viewers[0]).label, 'Setup');
  assert.equal(second(viewers[0]).value, 'seats');
  assert.equal(second(viewers[0]).icon, 'setup');
  assert.equal(second(viewers[1]).label, 'Seats');
  assert.equal(second(viewers[1]).value, 'seats');
  assert.equal(second(viewers[1]).icon, 'seats');
});

void test('the first tab is Lobby before the game and Game once it starts', () => {
  for (const viewer of viewers) {
    const [first] = tabsFor(viewer);
    assert.equal(first.value, 'flow');
    assert.equal(first.label, viewer.phase === 'lobby' ? 'Lobby' : 'Game');
    assert.equal(
      first.text,
      viewer.phase === 'lobby' ? 'lobby.tab' : 'flow.tab',
    );
  }
});

void test('a phone bar holds four tabs; with more, three stay and More lists the others', () => {
  for (const viewer of viewers) {
    const tabs = tabsFor(viewer);
    const { bar, more } = phoneBar(tabs);
    if (!viewer.host && viewer.phase === 'lobby') {
      assert.equal(bar.length, BAR_ITEMS, viewer.name);
      assert.deepEqual(bar, tabs, viewer.name);
      assert.deepEqual(more, [], viewer.name);
      continue;
    }
    assert.deepEqual(
      bar.map((tab) => tab.value),
      ['flow', 'seats', 'messages'],
      viewer.name,
    );
    assert.deepEqual(
      more.map((tab) => tab.short ?? tab.label),
      [viewer.host ? 'Controls' : 'Cosmetic', 'Recap', 'Rules'],
      viewer.name,
    );
    assert.equal(bar.length + more.length, tabs.length, viewer.name);
  }
});

void test('tabs that open from More keep a full name for their panel', () => {
  const { more } = phoneBar(tabsFor(viewers[1]));
  const name = (value: string) => {
    const tab = more.find((item) => item.value === value);
    return tab?.name ?? tab?.label;
  };
  assert.equal(name('recap'), 'Session Recap');
  assert.equal(name('script'), 'Rules & roles');
  assert.equal(name('control'), 'Controls');
});

void test('an Online Play lobby gives players Messages, in the bar on a phone', () => {
  const tabs = tableTabs({ phase: 'lobby', host: false, players, online: {} });
  assert.deepEqual(labels(tabs), [
    'Lobby',
    'Cosmetic',
    'Messages',
    'Session Recap',
    'Rules',
  ]);
  const { bar, more } = phoneBar(tabs);
  assert.deepEqual(labels(bar), ['Lobby', 'Cosmetic', 'Messages']);
  assert.deepEqual(labels(more), ['Session Recap', 'Rules']);
  // Every other viewer already has Messages: the setting changes nothing.
  for (const viewer of [viewers[0], viewers[1], viewers[3]])
    assert.deepEqual(
      labels(
        tableTabs({
          phase: viewer.phase,
          host: viewer.host,
          players,
          online: {},
        }),
      ),
      labels(tabsFor(viewer)),
    );
});

/** A phone's bar by its spoken names, from left to right. */
const spokenRow = (tabs: TableTab[], puzzle: boolean) =>
  barRow(tabs, puzzle).map((value) => {
    const tab = tabs.find((item) => item.value === value);
    return (
      tab?.short ?? tab?.label ?? { puzzle: 'Puzzle', more: 'More' }[value]
    );
  });

void test('the puzzle stands fourth in a phone bar, before the last of five items', () => {
  assert.deepEqual(
    viewers.map((viewer) => spokenRow(tabsFor(viewer), true)),
    [
      ['Lobby', 'Setup', 'Messages', 'Puzzle', 'More'],
      ['Game', 'Seats', 'Messages', 'Puzzle', 'More'],
      ['Lobby', 'Cosmetic', 'Recap', 'Puzzle', 'Rules'],
      ['Game', 'Notes', 'Messages', 'Puzzle', 'More'],
    ],
  );
  const online = tableTabs({
    phase: 'lobby',
    host: false,
    players,
    online: {},
  });
  assert.deepEqual(spokenRow(online, true), [
    'Lobby',
    'Cosmetic',
    'Messages',
    'Puzzle',
    'More',
  ]);
});

void test('without the puzzle a phone bar keeps its four items', () => {
  for (const viewer of viewers) {
    const row = spokenRow(tabsFor(viewer), false);
    assert.equal(row.length, BAR_ITEMS, viewer.name);
    assert.ok(!row.includes('Puzzle'), viewer.name);
  }
});
