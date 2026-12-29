'use client';
// Moving around the rules reference: cards that open in full, the parts inside
// them, the filter over the roles and the popup of one, a search, a section
// index (a panel beside the content on wide screens, a "Sections" sheet on
// phones), and floating buttons to the top and bottom.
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
import { ArrowDown, ArrowUp, ChevronDown, List, Search, X } from 'lucide-react';
import { useLiveText } from '@/components/text-context';
import { Sheet } from '@/components/ui/sheet';
import {
  referenceSections,
  referenceTarget,
  scriptOf,
  scriptSections,
  sectionOf,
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
  includePlus: boolean;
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
  const isCard = (id: string) => sections.some((s) => s.id === id);
  /** Opening a card opens every part in it. */
  const openCard = (section: ReferenceSection) => {
    if (cards.has(section.id)) return;
    setCards(flip(section.id));
    setClosedParts(without(section.items.map((item) => item.id)));
  };
  return {
    isOpen: (id: string) =>
      searching
        ? !closedInSearch.has(id)
        : isCard(id)
          ? cards.has(id)
          : !closedParts.has(id),
    toggle: (id: string) => {
      const section = sections.find((s) => s.id === id);
      if (searching) setClosedInSearch(flip(id));
      else if (!section) setClosedParts(flip(id));
      else if (cards.has(id)) setCards(flip(id));
      else openCard(section);
    },
    /** Open the card, and the part in it that a link points at. */
    reach: (section: ReferenceSection, id: string, inSearch: boolean) => {
      if (inSearch) return setClosedInSearch(without([section.id, id]));
      openCard(section);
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
  includePlus,
  scripts,
  onScript,
  riteGuides,
  openOn,
  root,
  end,
  children,
}: {
  script: ReferenceScript;
  includePlus: boolean;
  /** Every script on offer, for matches in the ones that are not shown. */
  scripts: { id: string; name: string }[];
  onScript: (script: ReferenceScript) => void;
  riteGuides: string[];
  openOn?: string;
  root: RefObject<HTMLElement | null>;
  end: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const live = useLiveText();
  const [query, setQueryState] = useState('');
  // A jump waiting for its script, card or cleared search to render.
  const pending = useRef<(Jump & { tries: number }) | null>(null);
  const [, renderJump] = useReducer((jumps: number) => jumps + 1, 0);
  const sectionsOf = (id: ReferenceScript) =>
    referenceSections({ script: id, riteGuides, includePlus }, live);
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
          const found = searchReference(
            scriptSections(id, live, includePlus),
            query,
          );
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
    let shown = sections;
    if (!sectionOf(shown, id)) {
      const other = scriptOf(id, includePlus);
      if (!other) return;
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
    includePlus,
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
function OpenButton({ id, title }: { id: string; title: string }) {
  const nav = useReferenceNav();
  return (
    <button
      type="button"
      id={`${id}-title`}
      aria-expanded={nav.isOpen(id)}
      aria-controls={`${id}-body`}
      onClick={() => nav.toggle(id)}
    >
      <span>{title}</span>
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
        <OpenButton id={id} title={title} />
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
        <OpenButton id={id} title={title} />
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
