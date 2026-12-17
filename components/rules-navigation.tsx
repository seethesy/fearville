'use client';
// Moving around the rules reference: collapsible sections, a floating
// section index with search (a panel beside the content on wide screens, a
// "Sections" sheet on phones), and floating buttons to the top and bottom.
// Collapse choices and the search last for the visit only.
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  List,
  Search,
  X,
} from 'lucide-react';
import { useLiveText } from '@/components/text-context';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  REFERENCE_TABS,
  referenceSections,
  sectionOf,
  tabOf,
  tabView,
  type ReferenceSection,
  type ReferenceTab,
  type ReferenceView,
} from '@/lib/game/rules-reference';
import {
  isShown,
  searchReference,
  type ReferenceSearch,
} from '@/lib/game/rules-search';

export type ReferenceTabs = {
  active: ReferenceTab;
  onSelect: (tab: ReferenceTab) => void;
};

type Jump = { id: string; section: string; focus: boolean };
type OtherTab = { id: ReferenceTab; label: string; count: number };

type ReferenceNav = {
  sections: ReferenceSection[];
  query: string;
  search: ReferenceSearch | null;
  otherTabs: OtherTab[];
  active?: string;
  setQuery: (query: string) => void;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  sectionShown: (id: string) => boolean;
  shows: (id: string) => boolean;
  jump: (id: string, focus?: boolean) => void;
  selectTab: (tab: ReferenceTab) => void;
  toTop: () => void;
  toBottom: () => void;
};

// Outside a reference (the home page's role list) everything shows.
const NavContext = createContext<ReferenceNav>({
  sections: [],
  query: '',
  search: null,
  otherTabs: [],
  setQuery: () => {},
  isOpen: () => true,
  toggle: () => {},
  sectionShown: () => true,
  shows: () => true,
  jump: () => {},
  selectTab: () => {},
  toTop: () => {},
  toBottom: () => {},
});
export const useReferenceNav = () => useContext(NavContext);

// The section nearest the top of the screen, ignoring hidden ones.
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string>();
  const key = ids.join(' ');
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current: string | undefined;
      for (const id of key.split(' ')) {
        const el = document.getElementById(id);
        if (!el || !el.getClientRects().length) continue;
        if (!current || el.getBoundingClientRect().top <= 120) current = id;
        else break;
      }
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [key]);
  return active;
}

const visible = (el: HTMLElement | null): el is HTMLElement =>
  !!el && el.getClientRects().length > 0;

// Scroll a jump's target to the top of the screen, if it shows.
function reveal(target: Jump) {
  const el = document.getElementById(target.id);
  if (!visible(el)) return false;
  el.scrollIntoView({ block: 'start' });
  if (target.focus)
    document
      .getElementById(`${target.section}-title`)
      ?.focus({ preventScroll: true });
  return true;
}

export function ReferenceNavProvider({
  view,
  tabs,
  root,
  end,
  children,
}: {
  view: ReferenceView;
  tabs?: ReferenceTabs;
  root: RefObject<HTMLElement | null>;
  end: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const live = useLiveText();
  const [query, setQueryState] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  // A jump waiting for its tab, section or cleared search to render.
  const pending = useRef<(Jump & { tries: number }) | null>(null);
  const sections = referenceSections(view, live);
  const search = searchReference(sections, query);
  const guides = view.riteGuides ?? [];

  const otherTabs: OtherTab[] =
    tabs && search
      ? REFERENCE_TABS.filter((t) => t.id !== tabs.active)
          .map((t) => ({
            ...t,
            count:
              searchReference(
                referenceSections(tabView(t.id, guides), live),
                query,
              )?.total ?? 0,
          }))
          .filter((t) => t.count > 0)
      : [];

  const expand = (ids: Iterable<string>) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next.size === prev.size ? prev : next;
    });

  // Typing a query expands every section with a match.
  const setQuery = (next: string) => {
    setQueryState(next);
    const found = searchReference(sections, next);
    if (found) expand(found.sections.keys());
  };

  // Bring an anchor onto the page: switch to its tab, clear a search that
  // hides it and open its section, then scroll to it once it shows.
  const jump = (id: string, focus = false) => {
    let shown = sections;
    if (!sectionOf(shown, id)) {
      const tab = tabs && tabOf(id, guides);
      if (!tab || tab === tabs.active) return;
      shown = referenceSections(tabView(tab, guides), live);
      tabs.onSelect(tab);
    }
    const section = sectionOf(shown, id);
    if (!section) return;
    if (!isShown(shown, searchReference(shown, query), id)) setQueryState('');
    expand([section.id]);
    const target = { id, section: section.id, focus };
    pending.current = reveal(target) ? null : { ...target, tries: 2 };
  };
  useEffect(() => {
    const target = pending.current;
    if (!target) return;
    if (reveal(target) || --target.tries <= 0) pending.current = null;
  });

  // Following a link to an anchor in the reference opens its tab and section.
  const latestJump = useRef(jump);
  useEffect(() => {
    latestJump.current = jump;
  });
  useEffect(() => {
    const follow = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id) latestJump.current(id);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  const active = useActiveSection(
    sections
      .filter((s) => !search || search.sections.has(s.id))
      .map((s) => s.id),
  );

  const value: ReferenceNav = {
    sections,
    query,
    search,
    otherTabs,
    active,
    setQuery,
    isOpen: (id) => !collapsed.has(id),
    toggle: (id) =>
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    sectionShown: (id) => !search || search.sections.has(id),
    shows: (id) => isShown(sections, search, id),
    jump,
    selectTab: (tab) => {
      tabs?.onSelect(tab);
      root.current?.scrollIntoView({ block: 'start' });
    },
    toTop: () => root.current?.scrollIntoView({ block: 'start' }),
    toBottom: () => end.current?.scrollIntoView({ block: 'end' }),
  };
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

/** A top-level part of the reference, collapsed and expanded by its heading. */
export function CollapsibleSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const nav = useReferenceNav();
  const open = nav.isOpen(id);
  return (
    <section
      id={id}
      className="reference-section"
      aria-labelledby={`${id}-title`}
      hidden={!nav.sectionShown(id)}
    >
      <h2 className="reference-section-heading">
        <button
          type="button"
          id={`${id}-title`}
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => nav.toggle(id)}
        >
          <span>{title}</span>
          {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
        </button>
      </h2>
      <div id={`${id}-body`} className="reference-section-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

const matchText = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`;

function SearchField() {
  const nav = useReferenceNav();
  const id = useId();
  return (
    <div className="rules-search">
      <label htmlFor={id} className="sr-only">
        Search the rules
      </label>
      <Search aria-hidden size={18} />
      <input
        id={id}
        type="search"
        placeholder="Search roles and rules"
        autoComplete="off"
        value={nav.query}
        onChange={(e) => nav.setQuery(e.target.value)}
      />
      {nav.query && (
        <button
          type="button"
          className="rules-search-clear"
          aria-label="Clear search"
          onClick={() => nav.setQuery('')}
        >
          <X aria-hidden size={18} />
        </button>
      )}
    </div>
  );
}

// The number of matches, or that there are none, and where else the query
// is found on the public page.
function SearchStatus({ live = false }: { live?: boolean }) {
  const nav = useReferenceNav();
  return (
    <div className="rules-search-status" aria-live={live ? 'polite' : 'off'}>
      {nav.search &&
        (nav.search.total ? (
          <p>{matchText(nav.search.total)}</p>
        ) : (
          <p>No matches for “{nav.query.trim()}”.</p>
        ))}
      {nav.otherTabs.length > 0 && (
        <div className="rules-search-elsewhere">
          <span>Also in</span>
          {nav.otherTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className="secondary"
              onClick={() => nav.selectTab(t.id)}
            >
              {t.label} · {t.count}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SectionLinks({ onPick }: { onPick: (id: string) => void }) {
  const nav = useReferenceNav();
  const shown = nav.sections.filter((s) => nav.sectionShown(s.id));
  return (
    <nav className="rules-index-links" aria-label="Sections">
      {shown.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          aria-current={nav.active === s.id ? 'true' : undefined}
          onClick={(e) => {
            e.preventDefault();
            onPick(s.id);
          }}
        >
          <span>{s.title}</span>
          {nav.search && (
            <span className="rules-index-count">
              {nav.search.sections.get(s.id)?.count}
            </span>
          )}
        </a>
      ))}
    </nav>
  );
}

/** The index beside the content on wide screens; it stays in view. */
export function RulesIndexPanel() {
  const nav = useReferenceNav();
  return (
    <aside className="rules-index-panel" aria-label="Find in the rules">
      <SearchField />
      <SearchStatus live />
      <p className="rules-index-label">On this page</p>
      <SectionLinks onPick={(id) => nav.jump(id, true)} />
    </aside>
  );
}

/** On phones, a reminder above the content that a search is filtering it. */
export function SearchSummary() {
  const nav = useReferenceNav();
  if (!nav.search) return null;
  return (
    <div className="rules-search-summary">
      <p>
        {nav.search.total
          ? `${matchText(nav.search.total)} for “${nav.query.trim()}”.`
          : `No matches for “${nav.query.trim()}”.`}
      </p>
      <button
        type="button"
        className="secondary"
        onClick={() => nav.setQuery('')}
      >
        Clear search
      </button>
    </div>
  );
}

/**
 * Floating buttons that stay in view above any bottom navigation: on phones
 * "Sections" (opens the index and search in a sheet), then back to the top
 * and down to the bottom of the reference.
 */
export function RulesFloatingButtons() {
  const nav = useReferenceNav();
  const [open, setOpen] = useState(false);
  const picked = useRef<string | null>(null);
  return (
    <div className="rules-float">
      <div className="rules-float-buttons">
        <button
          type="button"
          className="primary rules-sections-button"
          onClick={() => setOpen(true)}
        >
          <List aria-hidden size={18} />
          Sections
        </button>
        <button
          type="button"
          className="rules-float-button"
          aria-label="Back to top"
          onClick={nav.toTop}
        >
          <ArrowUp aria-hidden size={20} />
        </button>
        <button
          type="button"
          className="rules-float-button"
          aria-label="Jump to bottom"
          onClick={nav.toBottom}
        >
          <ArrowDown aria-hidden size={20} />
        </button>
      </div>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(isOpen) => {
          // Jump once the sheet has closed and the page scrolls again.
          if (isOpen || !picked.current) return;
          nav.jump(picked.current, true);
          picked.current = null;
        }}
      >
        <DialogContent className="rules-sheet">
          <DialogHeader>
            <DialogTitle>Sections</DialogTitle>
          </DialogHeader>
          <SearchField />
          <SearchStatus live />
          <SectionLinks
            onPick={(id) => {
              picked.current = id;
              setOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
