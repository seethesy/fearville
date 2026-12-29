'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { UiText } from '@/components/ui-text';
import AppLink from '@/components/app-link';
import { MessageBadge } from '@/components/message-badge';
import {
  Armchair,
  Ellipsis,
  History,
  Home,
  ListChecks,
  MessageSquare,
  NotebookPen,
  Play,
  Puzzle,
  Radio,
  ScrollText,
  Settings,
  SlidersHorizontal,
  VenetianMask,
} from 'lucide-react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HelpMenu } from '@/components/tutorials/help-menu';
import type { ShellIcon } from '@/components/nav-shell';
import { type TableContext } from './display.tsx';
import { OwnCardButton } from './own-card.tsx';
import {
  barRow,
  phoneBar,
  tableTabs,
  type TabIcon,
  type TableTab,
} from './tabs.ts';
import { distributionText, setupKind } from './phase.ts';

// One drawing per tab; none is the Settings gear.
const ICONS: Record<TabIcon, ShellIcon> = {
  game: Play,
  cosmetic: VenetianMask,
  seats: Armchair,
  setup: ListChecks,
  notes: NotebookPen,
  messages: MessageSquare,
  recap: History,
  rules: ScrollText,
  controls: SlidersHorizontal,
};

function TabLabel({ tab, phone }: { tab: TableTab; phone: boolean }) {
  return (
    <span className="shell-label">
      {tab.text ? (
        <UiText id={tab.text} />
      ) : phone && tab.short ? (
        tab.short
      ) : (
        tab.label
      )}
    </span>
  );
}

/**
 * The table's tabs in the navigation shell: a sidebar list on a PC, the bar
 * of icons on a phone, where a label is only the tab's spoken name. A phone
 * bar holds four items, so the Storyteller's six become three tabs and More.
 * The puzzle's button (`openPuzzle`) is a fifth, before the last of them.
 */
export function TableNavigation({
  game,
  compact,
  tab,
  setActiveTab,
  setSettingsOpen,
  openPuzzle,
}: Pick<
  TableContext,
  'game' | 'compact' | 'tab' | 'setActiveTab' | 'setSettingsOpen'
> & {
  /** Opens the table's puzzle; none while the Night Rite is on. */
  openPuzzle?: () => void;
}) {
  const tabs = tableTabs(game);
  const { bar, more } = compact ? phoneBar(tabs) : { bar: tabs, more: [] };
  const unread = <MessageBadge key={game.code + game.me} game={game} />;
  // The bar's columns, which put the puzzle between the tabs.
  const row = barRow(tabs, !!openPuzzle);
  const at = (value: string) =>
    ({ '--at': row.indexOf(value) + 1 }) as CSSProperties;
  return (
    <div
      className="shell-nav table-nav"
      data-puzzle={openPuzzle ? '' : undefined}
    >
      <TabsList className="shell-tabs" aria-label="Game navigation">
        {bar.map((item) => {
          const Icon = ICONS[item.icon];
          return (
            <TabsTrigger
              key={item.value}
              value={item.value}
              className="shell-item"
              style={at(item.value)}
              aria-label={item.name}
              data-tutorial={item.tutorial}
            >
              <Icon aria-hidden="true" />
              <TabLabel tab={item} phone={compact} />
              {item.count !== undefined && (
                <span className="count">{item.count}</span>
              )}
              {item.unread && unread}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {openPuzzle && (
        <button
          type="button"
          className="shell-item table-puzzle-open"
          style={at('puzzle')}
          aria-haspopup="dialog"
          onClick={openPuzzle}
        >
          <Puzzle aria-hidden="true" />
          <span className="shell-label">Puzzle</span>
        </button>
      )}
      {more.length > 0 && (
        <MoreTabs
          items={more}
          tab={tab}
          setActiveTab={setActiveTab}
          badge={more.some((item) => item.unread) ? unread : null}
          onSettings={game.host ? () => setSettingsOpen(true) : undefined}
        />
      )}
    </div>
  );
}

/** The bar's fourth item on a phone: the remaining tabs in a list above it. */
export function MoreTabs({
  items,
  tab,
  setActiveTab,
  badge,
  onSettings,
}: {
  items: TableTab[];
  tab: string;
  setActiveTab: (value: string) => void;
  badge: React.ReactNode;
  /** Adds Settings under the tabs. */
  onSettings?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector('button')?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  // Arrow keys walk the list, top to bottom.
  const step = (event: React.KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const buttons = [...(list.current?.querySelectorAll('button') ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + move + buttons.length) % buttons.length]?.focus();
  };
  return (
    <div className="shell-more" ref={root}>
      <button
        ref={toggle}
        type="button"
        className="shell-item"
        aria-haspopup="menu"
        aria-expanded={open}
        data-current={items.some((item) => item.value === tab) || undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <Ellipsis aria-hidden="true" />
        <span className="shell-label">More</span>
        {badge}
      </button>
      {open && (
        <div
          ref={list}
          className="shell-more-list"
          role="menu"
          tabIndex={-1}
          aria-label="More sections"
          onKeyDown={step}
        >
          {items.map((item) => {
            const Icon = ICONS[item.icon];
            return (
              <button
                key={item.value}
                type="button"
                role="menuitemradio"
                aria-checked={item.value === tab}
                className="shell-item"
                data-tutorial={item.tutorial}
                onClick={() => {
                  setActiveTab(item.value);
                  setOpen(false);
                  toggle.current?.focus();
                }}
              >
                <Icon aria-hidden="true" />
                <TabLabel tab={item} phone />
                {item.unread && badge}
              </button>
            );
          })}
          {onSettings && (
            <button
              type="button"
              role="menuitem"
              className="shell-item"
              onClick={() => {
                setOpen(false);
                toggle.current?.focus();
                onSettings();
              }}
            >
              <Settings aria-hidden="true" />
              <span className="shell-label">Settings</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Who is looking, the script and the setup: under the mark. */
export function TableSeatLines({
  game,
  name,
}: Pick<TableContext, 'game' | 'name'>) {
  const distribution = distributionText(game);
  return (
    <>
      <span className="table-identity">
        {game.host ? 'STORYTELLER' : name(game.me)}
      </span>
      <span className="table-script">{game.scriptName}</span>
      {distribution && (
        <span className="table-setup">
          <strong>
            {setupKind(game)} setup ·{' '}
            <UiText
              id="lobby.players"
              values={{ count: game.players.length }}
            />
          </strong>
          <small>{distribution}</small>
        </span>
      )}
    </>
  );
}

/** The head count, and a line while the live connection is down. */
export function TableStatus({
  game,
  online,
}: Pick<TableContext, 'game' | 'online'>) {
  return (
    <>
      {!online && (
        <output className="connection">
          <Radio size={14} aria-hidden="true" /> Reconnecting…
        </output>
      )}
      <span className="table-population">
        <UiText id="lobby.players" values={{ count: game.players.length }} /> ·{' '}
        {game.players.filter((p) => p.alive).length} alive
      </span>
    </>
  );
}

/** The player's own card, then Home above Settings and Help. */
export function TableButtons({
  game,
  setSettingsOpen,
  ownGuide,
  revealed,
  setRevealed,
}: Pick<
  TableContext,
  'game' | 'setSettingsOpen' | 'ownGuide' | 'revealed' | 'setRevealed'
>) {
  return (
    <>
      <OwnCardButton {...{ game, revealed, setRevealed }} />
      <AppLink className="shell-button table-home" href="/">
        <Home size={20} aria-hidden="true" />
        <span className="shell-label">Home</span>
      </AppLink>
      <button
        type="button"
        className="shell-button table-settings"
        data-tutorial="table-settings"
        aria-label="Settings"
        title="Settings"
        onClick={() => setSettingsOpen(true)}
      >
        <Settings size={20} aria-hidden="true" />
      </button>
      <HelpMenu
        host={game.host}
        seated={!game.host && !game.sandboxHost}
        tipSession={`${game.code}:${game.me}`}
        code={game.code}
        ownGuides={ownGuide ? [ownGuide] : []}
        className="shell-button help-button"
        iconOnly
      />
    </>
  );
}
