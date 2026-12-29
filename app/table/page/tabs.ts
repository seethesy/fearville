import type { GameView } from '@/lib/game/view';

// The table's tabs for one viewer, in sidebar order, and how a phone's
// bar splits them. Icons are named here so that no two tabs of a
// viewer share one; header.tsx maps the names to drawings.

export type TabIcon =
  | 'game'
  | 'cosmetic'
  | 'seats'
  | 'setup'
  | 'notes'
  | 'messages'
  | 'recap'
  | 'rules'
  | 'controls';

export type TableTab = {
  value: string;
  /** The label in the sidebar, and the spoken name in a phone's bar. */
  label: string;
  /** A shorter label for a phone, under More. */
  short?: string;
  /** Official text id that supplies the label. */
  text?: 'lobby.tab' | 'flow.tab';
  /** The tab's accessible name, when it says more than the label. */
  name?: string;
  icon: TabIcon;
  /** A number shown beside the label in the sidebar. */
  count?: number;
  /** The tab shows the unread-message badge. */
  unread?: boolean;
  tutorial?: string;
};

type Viewer = Pick<GameView, 'phase' | 'host'> & {
  players: readonly unknown[];
  /** Online Play is on at the table. */
  online?: unknown;
};

const messages: TableTab = {
  value: 'messages',
  label: 'Messages',
  icon: 'messages',
  unread: true,
  tutorial: 'tab-messages',
};

const appearance: TableTab = {
  value: 'cosmetic',
  label: 'Cosmetic',
  icon: 'cosmetic',
  tutorial: 'tab-cosmetic',
};

const recap: TableTab = {
  value: 'recap',
  label: 'Session Recap',
  short: 'Recap',
  name: 'Session Recap',
  icon: 'recap',
};

export function tableTabs(game: Viewer): TableTab[] {
  const lobby = game.phase === 'lobby';
  const tabs: TableTab[] = [
    lobby
      ? { value: 'flow', label: 'Lobby', text: 'lobby.tab', icon: 'game' }
      : { value: 'flow', label: 'Game', text: 'flow.tab', icon: 'game' },
  ];
  if (lobby && !game.host)
    tabs.push(
      appearance,
      // An Online Play table talks in the Village Square before the game.
      ...(game.online ? [messages] : []),
      recap,
    );
  else
    tabs.push(
      // The Storyteller's Seats tab runs the setup steps until the game
      // starts.
      lobby && game.host
        ? {
            value: 'seats',
            label: 'Setup',
            icon: 'setup',
            tutorial: 'tab-notes',
          }
        : {
            value: 'seats',
            label: game.host ? 'Seats' : 'Notes',
            icon: game.host ? 'seats' : 'notes',
            count: game.players.length,
            tutorial: 'tab-notes',
          },
      messages,
    );
  if (game.host) tabs.push(recap);
  else if (!lobby) tabs.push(appearance, recap);
  tabs.push({
    value: 'script',
    label: 'Rules',
    name: 'Rules & roles',
    icon: 'rules',
    tutorial: 'tab-rules',
  });
  if (game.host)
    tabs.push({
      value: 'control',
      label: 'Controls',
      icon: 'controls',
      tutorial: 'tab-control',
    });
  return tabs;
}

/** The title of a table page other than the game itself. */
export function pageTitle(game: Viewer, tab: string) {
  return tableTabs(game).find((item) => item.value === tab)?.label ?? 'Game';
}

/** The most items a phone's bar holds in one row, besides the puzzle. */
export const BAR_ITEMS = 4;
/** The order of the tabs a phone lists under More. */
const MORE_ORDER = ['control', 'cosmetic', 'recap', 'script'];

/**
 * A phone's bar. Up to four tabs sit in it. With more, the first
 * three stay and the rest open from a fourth item, More.
 */
export function phoneBar(tabs: TableTab[]): {
  bar: TableTab[];
  more: TableTab[];
} {
  if (tabs.length <= BAR_ITEMS) return { bar: tabs, more: [] };
  const rank = (tab: TableTab) => {
    const at = MORE_ORDER.indexOf(tab.value);
    return at < 0 ? MORE_ORDER.length : at;
  };
  return {
    bar: tabs.slice(0, BAR_ITEMS - 1),
    more: tabs.slice(BAR_ITEMS - 1).sort((a, b) => rank(a) - rank(b)),
  };
}

/**
 * A phone's bar from left to right, by tab value. The puzzle is not a tab: it
 * opens over the page. Its icon stands fourth, before the last item, so the
 * bar then holds five.
 */
export function barRow(tabs: TableTab[], puzzle: boolean): string[] {
  const { bar, more } = phoneBar(tabs);
  const row = bar.map((tab) => tab.value);
  if (more.length) row.push('more');
  if (puzzle) row.splice(BAR_ITEMS - 1, 0, 'puzzle');
  return row;
}
