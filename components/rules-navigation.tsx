'use client';
// Moving around the pages of the rules reference (Rules and Advanced Rules):
// cards that open in full, the parts inside them, the filter over the roles and
// the popup of one, a search, a section index (a panel beside the content on
// wide screens, a "Sections" sheet on phones), and floating buttons to the top
// and bottom.
// What is open and the search last for the visit only.
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useReducer,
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
import { Sheet } from '@/components/ui/sheet';
import {
  ownSections,
  referenceTarget,
  scriptOf,
  sectionOf,
  SECTION_IDS,
  type ReferenceScript,
  type ReferenceSection,
} from '@/lib/game/rules-reference';
import {
  isShown,
  searchReference,
  type ReferenceSearch,
} from '@/lib/game/rules-search';

type Jump = { id: string; section: string; focus: boolean };
type OtherScript = { id: ReferenceScript; name: string; count: number };

type ReferenceNav = {
  sections: ReferenceSection[];
  query: string;
  search: ReferenceSearch | null;
  otherScripts: OtherScript[];
  active?: string;
  setQuery: (query: string) => void;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  sectionShown: (id: string) => boolean;
  shows: (id: string) => boolean;
  jump: (id: string, focus?: boolean) => void;
  selectScript: (script: ReferenceScript) => void;
  /** The side of the roles on show, `all` for every one. */
  side: string;
  setSide: (side: string) => void;
  /** The roles and curses on show, in order, by anchor id. */
  entries: string[];
  /** The role or curse in the popup; it stays while the popup closes. */
  entry?: string;
  entryOpen: boolean;
  openEntry: (anchor: string) => void;
  closeEntry: () => void;
  toTop: () => void;
  toBottom: () => void;
};

const NavContext = createContext<ReferenceNav | null>(null);
export function useReferenceNav() {
  const nav = useContext(NavContext);
  if (!nav) throw Error('This part belongs inside a ReferenceNavProvider.');
  return nav;
}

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

/** The card an anchor stands in: a section that is one card, or the item
 * itself under a heading over many. */
const cardOf = (section: ReferenceSection, id: string) =>
  section.cards ? (id === section.id ? undefined : id) : section.id;

/** What is open: the cards, and the parts someone closed inside them. While a
 * search runs everything it finds is open, whatever was open before, except
 * what is closed during that search; clearing it brings the rest back. */
function useOpenParts(sections: ReferenceSection[], searching: boolean) {
  const [cards, setCards] = useState<ReadonlySet<string>>(new Set());
  const [closedParts, setClosedParts] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [closedInSearch, setClosedInSearch] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const without = (ids: string[]) => (set: ReadonlySet<string>) =>
    new Set([...set].filter((id) => !ids.includes(id)));
  const flip = (id: string) => (set: ReadonlySet<string>) =>
    set.has(id) ? without([id])(set) : new Set([...set, id]);
  const isCard = (id: string) => {
    const section = sectionOf(sections, id);
    return !!section && cardOf(section, id) === id;
  };
  /** Opening a card opens every part in it. */
  const openCard = (id: string) => {
    if (cards.has(id)) return;
    setCards(flip(id));
    const parts = sections.find((s) => s.id === id)?.items ?? [];
    setClosedParts(without(parts.map((item) => item.id)));
  };
  return {
    isOpen: (id: string) =>
      searching
        ? !closedInSearch.has(id)
        : isCard(id)
          ? cards.has(id)
          : !closedParts.has(id),
    toggle: (id: string) => {
      if (searching) setClosedInSearch(flip(id));
      else if (!isCard(id)) setClosedParts(flip(id));
      else if (cards.has(id)) setCards(flip(id));
      else openCard(id);
    },
    /** Open the card, and the part in it that a link points at. */
    reach: (section: ReferenceSection, id: string, inSearch: boolean) => {
      if (inSearch) return setClosedInSearch(without([section.id, id]));
      const card = cardOf(section, id);
      if (card) openCard(card);
      setClosedParts(without([id]));
    },
    newSearch: () => setClosedInSearch(new Set()),
  };
}

/** The filter by side over the roles. A search starts on every side, and once
 * it is cleared the side chosen before it is back. */
function useSide(sections: ReferenceSection[], searching: boolean) {
  const [chosen, setChosen] = useState('all');
  const [inSearch, setInSearch] = useState('all');
  const picked = searching ? inSearch : chosen;
  const side = sections.some((s) => s.side === picked) ? picked : 'all';
  return {
    side,
    setSide: searching ? setInSearch : setChosen,
    newSearch: () => setInSearch('all'),
    shows: (section: ReferenceSection) =>
      !section.side || side === 'all' || section.side === side,
    /** Show a section that the filter leaves out. */
    reach: (section: ReferenceSection, inSearchToo: boolean) => {
      if (!section.side) return;
      const show = (now: string) => (now === section.side ? now : 'all');
      (inSearchToo ? setInSearch : setChosen)(show);
    },
  };
}

export function ReferenceNavProvider({
  script,
  scripts,
  onScript,
  sectionsOf,
  onElsewhere,
  openOn,
  root,
  end,
  children,
}: {
  /** The script in view; none under the sign of one that is still to come. */
  script?: ReferenceScript;
  /** Every script on offer, for matches in the ones that are not shown. */
  scripts: { id: string; name: string }[];
  onScript: (script: ReferenceScript) => void;
  /** What the page shows of each script, and without one. */
  sectionsOf: (script?: ReferenceScript) => ReferenceSection[];
  /** Called with an anchor that is not on this page, or leads off it. */
  onElsewhere?: (anchor: string) => void;
  openOn?: string;
  root: RefObject<HTMLElement | null>;
  end: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const [query, setQueryState] = useState('');
  // A jump waiting for its script, card or cleared search to render.
  const pending = useRef<(Jump & { tries: number }) | null>(null);
  const [, renderJump] = useReducer((jumps: number) => jumps + 1, 0);
  const sections = sectionsOf(script);
  const search = searchReference(sections, query);
  const parts = useOpenParts(sections, !!search);
  const sides = useSide(sections, !!search);
  // The popup of one role or curse.
  const [entry, setEntry] = useState<string>();
  const [entryOpen, setEntryOpen] = useState(false);
  const openEntry = (anchor: string) => {
    setEntry(anchor);
    setEntryOpen(true);
  };
  const sectionShown = (section: ReferenceSection) =>
    sides.shows(section) && (!search || search.sections.has(section.id));

  const otherScripts: OtherScript[] = search
    ? scripts
        .filter(({ id }) => id !== script)
        .map((other) => {
          const id = other.id as ReferenceScript;
          const found = searchReference(ownSections(sectionsOf(id)), query);
          return { id, name: other.name, count: found?.total ?? 0 };
        })
        .filter(({ count }) => count > 0)
    : [];

  const setQuery = (next: string) => {
    setQueryState(next);
    parts.newSearch();
    // More letters in the same search keep the side chosen in it.
    if (!search) sides.newSearch();
  };

  // Bring an anchor onto the page: show its script, clear a search that
  // hides it, open its card or its popup, and scroll to it once it shows.
  const jump = (anchor: string, focus = false) => {
    const id = referenceTarget(anchor);
    if (id === SECTION_IDS.advanced) return onElsewhere?.(id);
    let shown = sections;
    if (!sectionOf(shown, id)) {
      const other = scriptOf(id, sectionsOf);
      if (!other) return onElsewhere?.(id);
      shown = sectionsOf(other);
      onScript(other);
    }
    const section = sectionOf(shown, id);
    if (!section) return;
    const found = searchReference(shown, query);
    const stays = !!found && isShown(shown, found, id);
    if (found && !stays) setQuery('');
    parts.reach(section, id, stays);
    sides.reach(section, stays);
    if (section.side && id !== section.id) openEntry(id);
    // Go there now, and once more when the opened card has its full height.
    const target = { id, section: section.id, focus };
    reveal(target);
    pending.current = { ...target, tries: 3 };
    renderJump();
  };
  useEffect(() => {
    const target = pending.current;
    if (!target) return;
    if (reveal(target) || --target.tries <= 0) pending.current = null;
  });

  // Following a link to an anchor in the reference opens its card and part;
  // so does the entry it starts on.
  const latestJump = useRef(jump);
  useEffect(() => {
    latestJump.current = jump;
  });
  const start = useRef(openOn);
  useEffect(() => {
    if (start.current) latestJump.current(start.current);
  }, []);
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
    sections.filter(sectionShown).map((s) => s.id),
  );

  const value: ReferenceNav = {
    sections,
    query,
    search,
    otherScripts,
    active,
    setQuery,
    isOpen: parts.isOpen,
    toggle: parts.toggle,
    sectionShown: (id) => sections.some((s) => s.id === id && sectionShown(s)),
    shows: (id) => isShown(sections, search, id),
    jump,
    selectScript: (id) => {
      onScript(id);
      root.current?.scrollIntoView({ block: 'start' });
    },
    side: sides.side,
    setSide: sides.setSide,
    entries: sections
      .filter((s) => s.side && sectionShown(s))
      .flatMap((s) => s.items.map((item) => item.id))
      .filter((id) => isShown(sections, search, id)),
    entry,
    entryOpen,
    openEntry,
    closeEntry: () => setEntryOpen(false),
    toTop: () => root.current?.scrollIntoView({ block: 'start' }),
    toBottom: () => end.current?.scrollIntoView({ block: 'end' }),
  };
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

/** The button that opens and closes what is under it. */
export function OpenButton({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  const nav = useReferenceNav();
  return (
    <button
      type="button"
      id={`${id}-title`}
      aria-expanded={nav.isOpen(id)}
      aria-controls={`${id}-body`}
      onClick={() => nav.toggle(id)}
    >
      {children}
      <ChevronDown aria-hidden />
    </button>
  );
}

/** A top-level card of the reference. Closed at first; opening it opens every
 * part inside. */
export function RulesCard({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const nav = useReferenceNav();
  return (
    <section
      id={id}
      className="rules-card frame-quiet"
      aria-labelledby={`${id}-title`}
      hidden={!nav.sectionShown(id)}
    >
      <h2>
        <OpenButton id={id}>
          <span>{title}</span>
        </OpenButton>
      </h2>
      <div
        id={`${id}-body`}
        className="rules-card-body"
        hidden={!nav.isOpen(id)}
      >
        {children}
      </div>
    </section>
  );
}

/** One part of a card, closed and opened alone. */
export function RulesPart({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const nav = useReferenceNav();
  return (
    <article id={id} className="rules-part" hidden={!nav.shows(id)}>
      <h3>
        <OpenButton id={id}>
          <span>{title}</span>
        </OpenButton>
      </h3>
      <div
        id={`${id}-body`}
        className="rules-part-body"
        hidden={!nav.isOpen(id)}
      >
        {children}
      </div>
    </article>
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
        placeholder="Search the rules"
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

// The number of matches, or that there are none, and which other script has
// some.
function SearchStatus() {
  const nav = useReferenceNav();
  return (
    <div className="rules-search-status" aria-live="polite">
      {nav.search &&
        (nav.search.total ? (
          <p>{matchText(nav.search.total)}</p>
        ) : (
          <p>No matches for “{nav.query.trim()}”.</p>
        ))}
      {nav.otherScripts.length > 0 && (
        <div className="rules-search-elsewhere">
          <span>Also in</span>
          {nav.otherScripts.map((t) => (
            <button
              key={t.id}
              type="button"
              className="secondary"
              onClick={() => nav.selectScript(t.id)}
            >
              {t.name} · {t.count}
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
          {s.id === SECTION_IDS.advanced && <ChevronRight aria-hidden />}
          {nav.search && s.items.length > 0 && (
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
    <aside
      className="rules-index-panel frame-quiet"
      aria-label="Find in the rules"
    >
      <SearchField />
      <SearchStatus />
      <p className="rules-index-label">On this page</p>
      <SectionLinks onPick={(id) => nav.jump(id, true)} />
    </aside>
  );
}

/** The search over the content, where no panel stands beside it. */
export function RulesFind() {
  return (
    <div className="rules-find">
      <SearchField />
      <SearchStatus />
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
      <Sheet
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(isOpen) => {
          // Jump once the sheet has closed and the page scrolls again.
          if (isOpen || !picked.current) return;
          nav.jump(picked.current, true);
          picked.current = null;
        }}
        title="Sections"
        tools={
          <>
            <SearchField />
            <SearchStatus />
          </>
        }
      >
        <SectionLinks
          onPick={(id) => {
            picked.current = id;
            setOpen(false);
          }}
        />
      </Sheet>
    </div>
  );
}
