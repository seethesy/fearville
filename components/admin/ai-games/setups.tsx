'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Plus } from 'lucide-react';
import { draftIssue, type Draft } from '@/lib/ai-games/draft';
import { plural } from '@/lib/ai-games/figures';
import { roughly, takes } from '@/lib/ai-games/pace';
import { MOST_SETS } from '@/lib/ai-games/settings';
import {
  changed,
  firstWrong,
  gamesIn,
  moved,
  openOf,
  setsOf,
  shown,
  summaryOf,
  withBlank,
  withCopy,
  without,
  type Setup as NewSet,
  type Setups,
} from '@/lib/ai-games/setups';
import { PageTitle } from './controls';
import { AskFirst, RowActs, useFollow, type Way } from './order';
import { ask, reason, Refused } from './request';
import { Setup } from './setup';

/** The place of the set a refusal is about, from 0. */
const wrongAt = (e: unknown) =>
  e instanceof Refused
    ? Number(/^AI_SET_(\d+)$/.exec(e.code ?? '')?.[1]) - 1
    : NaN;
const all = (setups: Setups) =>
  `${plural(setups.list.length, 'set')}, ${plural(gamesIn(setups), 'game')}`;

/** The sets in the order they are to be played. Shown when there are some. */
function SetList({
  setups,
  setSetups,
  onOpen,
  onRemove,
}: {
  setups: Setups;
  setSetups: (setups: Setups) => void;
  onOpen: (id: string | null) => void;
  onRemove: (set: NewSet) => void;
}) {
  const { list: sets } = setups;
  const { list, follow } = useFollow<HTMLOListElement>(sets);
  const open = openOf(setups);
  function move(id: string, way: Way) {
    follow(id, way);
    setSetups(moved(setups, id, way));
  }
  const time = sets.reduce((ms, s) => ms + takes(s.draft), 0);
  return (
    <section className="panel">
      <h3>Sets</h3>
      <output className="hint">
        {all(setups)}: {roughly(time)} one after another, an estimate.
      </output>
      <ol className="ai-queue ai-sets" ref={list}>
        {sets.map((set, i) => {
          const isOpen = set === open;
          return (
            <li key={set.id} data-set={set.id}>
              <button
                type="button"
                className="ai-live"
                aria-expanded={isOpen}
                onClick={() => onOpen(isOpen ? null : set.id)}
              >
                {isOpen ? <ChevronUp /> : <ChevronDown />}
                <strong>Set {i + 1}</strong>
                {draftIssue(set.draft) && (
                  <span className="chip is-evil">Needs a change</span>
                )}
                <span>{summaryOf(set.draft)}</span>
              </button>
              <RowActs
                name={`set ${i + 1}`}
                place={i + 1}
                of={sets.length}
                onMove={(way) => move(set.id, way)}
                onRemove={() => onRemove(set)}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** What is lost by leaving with several sets that were not added. */
export function LeaveSets({
  sets,
  onLeave,
  onClose,
}: {
  sets: number;
  onLeave: () => void;
  onClose: () => void;
}) {
  return (
    <AskFirst
      title="Leave these sets?"
      words={`${plural(sets, 'set')} were not added to the queue and will be lost.`}
      act="Leave"
      onClose={onClose}
      onDo={() => {
        onLeave();
        return '';
      }}
    />
  );
}

/**
 * New AI games: one set, or several that are added to the queue together. A
 * set that is alone shows its form and nothing around it.
 */
export function NewGames({
  setups,
  setSetups,
  onAdded,
  onCancel,
}: {
  setups: Setups;
  setSetups: (setups: Setups) => void;
  /** The first run they became, and whether other sets are played before it. */
  onAdded: (run: string, waiting: boolean) => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  /** Why nothing was added, and the set it is about. */
  const [wrong, setWrong] = useState<{ id?: string; says: string } | null>(
    null,
  );
  const [asked, setAsked] = useState<NewSet | 'leave' | null>(null);
  /** Names what is sent, so that sending it again adds nothing twice. */
  const job = useRef<{ body: string; id: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Whether the open set is to have the focus once it is shown. */
  const toSet = useRef(false);
  const { list } = setups;
  const several = list.length > 1;
  const open = openOf(setups);
  const place = open ? list.indexOf(open) + 1 : 0;
  const issue = open ? draftIssue(open.draft) : '';

  useEffect(() => {
    if (!toSet.current) return;
    toSet.current = false;
    const heading = root.current?.querySelector<HTMLElement>('[data-open-set]');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  });
  // The browser asks when the whole page is left.
  useEffect(() => {
    if (!several) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [several]);

  /** Shows another set, or the same ones in another way, from its top. */
  function show(now: Setups) {
    toSet.current = now.open !== null;
    setSetups(now);
  }
  function change(draft: Draft) {
    if (!open) return;
    setWrong(null);
    setSetups(changed(setups, open.id, draft));
  }
  function refuse(set: NewSet | undefined, says: string) {
    setWrong({ id: several ? set?.id : undefined, says });
    if (several && set) show(shown(setups, set.id));
  }
  async function add() {
    const first = firstWrong(setups);
    if (first) return refuse(first, draftIssue(first.draft));
    const sets = setsOf(setups);
    const body = JSON.stringify(sets);
    if (job.current?.body !== body)
      job.current = { body, id: crypto.randomUUID() };
    setBusy(true);
    setWrong(null);
    try {
      const { id, waiting } = await ask<{ id: string; waiting: boolean }>('', {
        sets,
        job: job.current.id,
      });
      onAdded(id, waiting);
    } catch (e) {
      refuse(list[wrongAt(e)], reason(e));
      setBusy(false);
    }
  }
  return (
    <div className="ai-new" ref={root}>
      <div className="ai-top">
        <PageTitle>{several ? 'New AI games' : 'New AI game'}</PageTitle>
        <button
          type="button"
          className="secondary"
          onClick={() => (several ? setAsked('leave') : onCancel())}
        >
          Cancel
        </button>
      </div>
      {several && (
        <SetList
          setups={setups}
          setSetups={setSetups}
          onOpen={(id) => show(shown(setups, id))}
          onRemove={setAsked}
        />
      )}
      {several && open && (
        <h3 className="ai-set" data-open-set tabIndex={-1}>
          Set {place}
        </h3>
      )}
      {several && wrong?.id && wrong.id === open?.id && (
        <p role="alert" className="error">
          {wrong.says}
        </p>
      )}
      {open && <Setup key={open.id} draft={open.draft} setDraft={change} />}
      <div className="ai-row ai-more">
        <button
          type="button"
          className="secondary"
          disabled={list.length >= MOST_SETS}
          onClick={() => show(withBlank(setups))}
        >
          <Plus />
          Add another
        </button>
        {open && (
          <button
            type="button"
            className="secondary"
            disabled={list.length >= MOST_SETS}
            onClick={() => show(withCopy(setups, open.id))}
          >
            <Copy />
            {several ? `Duplicate set ${place}` : 'Duplicate'}
          </button>
        )}
      </div>
      {wrong && !wrong.id && (
        <p role="alert" className="error">
          {wrong.says}
        </p>
      )}
      <div className="ai-start">
        <output>{several ? '' : issue}</output>
        <button
          type="button"
          className="primary"
          disabled={busy || (!several && !!issue)}
          onClick={() => void add()}
        >
          {several
            ? `Add ${all(setups)}`
            : list[0].draft.games === 1
              ? 'Start the game'
              : `Start ${plural(list[0].draft.games, 'game')}`}
        </button>
      </div>
      {asked === 'leave' && (
        <LeaveSets
          sets={list.length}
          onLeave={onCancel}
          onClose={() => setAsked(null)}
        />
      )}
      {asked && asked !== 'leave' && (
        <AskFirst
          title={`Remove set ${list.indexOf(asked) + 1}?`}
          words={`${summaryOf(asked.draft)}. What was set for it is lost.`}
          act="Remove the set"
          after={() => root.current?.querySelector('h2')}
          onClose={() => setAsked(null)}
          onDo={() => {
            setWrong(null);
            setAsked(null);
            setSetups(without(setups, asked.id));
            return '';
          }}
        />
      )}
    </div>
  );
}
