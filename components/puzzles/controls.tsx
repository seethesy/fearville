'use client';

import { useEffect, useRef, useState } from 'react';
import type { Altar, Block, Triple, Vial } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import { slide } from '@/lib/rite/board';
import type { Pour } from '@/lib/rite/lab';
import { CHARACTERS, LOCATIONS, ACTIVITIES } from '@/lib/rite/grid/vocabulary';
import {
  CONTROL_COUNTS,
  controlLabel,
  ritualRuleText,
} from '@/lib/rite/ritual';
import {
  Wreckage,
  PlaceArt,
  CharacterArt,
  ActivityArt,
} from '@/components/rite/art';
import { EscapeFrame, OmensTablet } from '@/components/rite/art/surfaces';
import { LaboratoryShelves } from '@/components/rite/art/laboratory/shelves';
import { Grimoire } from '@/components/rite/night-rite/grimoire';
import { RitualControl } from '@/components/rite/night-rite/divination';
import { StreetViewport } from '@/components/rite/street-viewport';
import { SectionTabs } from '@/components/rite/section-tabs';
import { refuse, useGlide } from '@/hooks/use-glide';
import { useVialTaps } from '@/hooks/use-vials';
import { lockNotice, sameShelves } from '@/lib/rite/vials';
import { slideBlocker } from '@/lib/rite/motion';

type Drag = {
  id: string;
  pointer: number;
  /** Pointer position along the piece's axis when the drag began. */
  origin: number;
  /** Reachable offsets in cells, from `slide` (lib/rite/board.ts). */
  min: number;
  max: number;
  cell: number;
};

/** How far a piece can slide each way before a piece or the edge stops it. */
export function reachable(blocks: Block[], block: Block) {
  const at = block.horiz ? block.x : block.y;
  const target = (cell: number) =>
    block.horiz ? { x: cell, y: block.y } : { x: block.x, y: cell };
  let min = 0,
    max = 0;
  while (
    at + min - 1 >= 0 &&
    slide(blocks, { block: block.id, ...target(at + min - 1) })
  )
    min--;
  while (
    at + max + 1 + block.len <= 6 &&
    slide(blocks, { block: block.id, ...target(at + max + 1) })
  )
    max++;
  return { min, max };
}

const pieceName = (block: Block) => (block.key ? 'Red carriage' : block.kind);

export function EscapePuzzle({
  blocks,
  disabled,
  onMove,
}: {
  blocks: Block[];
  disabled: boolean;
  /** `nudge` marks a one-space arrow tap, which the player may merge. */
  onMove: (block: string, x: number, y: number, nudge?: boolean) => void;
}) {
  const [selected, setSelected] = useState('key');
  // The dragged piece follows the pointer along its axis, clamped
  // to the cells it can reach, and snaps to the nearest cell on release.
  const [offset, setOffset] = useState<{ id: string; px: number } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const piece = disabled
    ? undefined
    : blocks.find((block) => block.id === selected);
  /** `from` is the pressed element, inside the board. */
  const move = (
    block: Block,
    delta: number,
    from: Element,
    nudge?: boolean,
  ) => {
    const x = block.x + (block.horiz ? delta : 0),
      y = block.y + (block.horiz ? 0 : delta);
    // A blocked slide nudges toward what stops it and outlines that piece.
    const blocked = slideBlocker(blocks, { block: block.id, x, y });
    if (blocked.dx || blocked.dy) {
      const at = (id: string) =>
        from
          .closest('.escape-board')
          ?.querySelector(`[data-glide="${CSS.escape(id)}"]`);
      refuse({
        piece: at(block.id),
        blocker: blocked.blocker ? at(blocked.blocker) : null,
        direction: blocked,
      });
    }
    onMove(block.id, x, y, nudge);
  };
  const range = piece && !offset ? reachable(blocks, piece) : null;
  useGlide(board);
  return (
    <div className="escape-puzzle">
      <EscapeFrame>
        <div className="escape-board" ref={board}>
          {blocks.map((block) => {
            const px = offset?.id === block.id ? offset.px : 0;
            return (
              <button
                key={block.id}
                className={`escape-piece ${selected === block.id ? 'selected' : ''} ${px ? 'dragging' : ''}`}
                disabled={disabled}
                aria-label={`${pieceName(block)}, ${block.id}, ${block.horiz ? 'horizontal' : 'vertical'}, column ${block.x + 1}, row ${block.y + 1}`}
                aria-pressed={selected === block.id}
                data-glide={block.id}
                data-glide-at={`${block.x},${block.y}`}
                style={{
                  left: `${(block.x / 6) * 100}%`,
                  top: `${(block.y / 6) * 100}%`,
                  width: `${((block.horiz ? block.len : 1) / 6) * 100}%`,
                  height: `${((block.horiz ? 1 : block.len) / 6) * 100}%`,
                  transform: px
                    ? `translate${block.horiz ? 'X' : 'Y'}(${px}px)`
                    : undefined,
                }}
                onClick={() => setSelected(block.id)}
                onPointerDown={(event) => {
                  // Primary button or touch only; a stale drag gives way.
                  if (!board.current || event.button !== 0) return;
                  setSelected(block.id);
                  drag.current = {
                    id: block.id,
                    pointer: event.pointerId,
                    origin: block.horiz ? event.clientX : event.clientY,
                    cell: board.current.clientWidth / 6,
                    ...reachable(blocks, block),
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  const current = drag.current;
                  if (!current || current.pointer !== event.pointerId) return;
                  const travel =
                    (block.horiz ? event.clientX : event.clientY) -
                    current.origin;
                  setOffset({
                    id: block.id,
                    px: Math.max(
                      current.min * current.cell,
                      Math.min(current.max * current.cell, travel),
                    ),
                  });
                }}
                onPointerCancel={(event) => {
                  if (drag.current?.pointer !== event.pointerId) return;
                  drag.current = null;
                  setOffset(null);
                }}
                onLostPointerCapture={(event) => {
                  if (drag.current?.pointer !== event.pointerId) return;
                  drag.current = null;
                  setOffset(null);
                }}
                onPointerUp={(event) => {
                  const current = drag.current;
                  if (!current || current.pointer !== event.pointerId) return;
                  drag.current = null;
                  setOffset(null);
                  if (current.id !== block.id) return;
                  const travel =
                    (block.horiz ? event.clientX : event.clientY) -
                    current.origin;
                  const cells = Math.round(
                    Math.max(
                      current.min,
                      Math.min(current.max, travel / current.cell),
                    ),
                  );
                  if (cells) move(block, cells, event.currentTarget);
                }}
                onKeyDown={(event) => {
                  const arrows = block.horiz
                    ? ['ArrowLeft', 'ArrowRight']
                    : ['ArrowUp', 'ArrowDown'];
                  const direction = arrows.indexOf(event.key);
                  if (direction < 0) return;
                  event.preventDefault();
                  move(block, direction ? 1 : -1, event.currentTarget);
                }}
              >
                <Wreckage block={block} />
              </button>
            );
          })}
          {piece &&
            range &&
            ([-1, 1] as const).map((step) => {
              if (step < 0 ? !range.min : !range.max) return null;
              const at =
                (piece.horiz ? piece.x : piece.y) + (step < 0 ? -1 : piece.len);
              const direction = piece.horiz
                ? step < 0
                  ? 'left'
                  : 'right'
                : step < 0
                  ? 'up'
                  : 'down';
              return (
                <button
                  key={direction}
                  type="button"
                  className={`escape-arrow escape-arrow-${direction}`}
                  aria-label={`Move ${pieceName(piece)} ${direction}`}
                  style={{
                    left: `${(((piece.horiz ? at : piece.x) + 0.5) / 6) * 100}%`,
                    top: `${(((piece.horiz ? piece.y : at) + 0.5) / 6) * 100}%`,
                  }}
                  onClick={(event) => {
                    const arrow = event.currentTarget;
                    const boardElement = arrow.parentElement;
                    move(piece, step, arrow, true);
                    // At a blocker this arrow disappears; keep keyboard focus
                    // on the piece rather than dropping it to the page. Leave
                    // focus alone if something else took it in the meantime.
                    requestAnimationFrame(() => {
                      const active = document.activeElement;
                      if (arrow.isConnected) return;
                      if (active && active !== document.body) return;
                      boardElement
                        ?.querySelector<HTMLElement>(
                          `.escape-piece[aria-label*=", ${piece.id}, "]`,
                        )
                        ?.focus();
                    });
                  }}
                >
                  <span aria-hidden="true">
                    {{ left: '←', right: '→', up: '↑', down: '↓' }[direction]}
                  </span>
                </button>
              );
            })}
        </div>
      </EscapeFrame>
    </div>
  );
}

export function LaboratoryPuzzle({
  vials,
  disabled,
  hinted,
  onPour,
  onRefused,
}: {
  vials: Vial[];
  disabled: boolean;
  /** The pour a hint proposes, marked on the shelves. */
  hinted?: Pour;
  /** Returns whether the pour was legal (and counted as a move). */
  onPour: (from: string, to: string) => boolean;
  /** Says why a vial cannot be picked. */
  onRefused: (reason: string) => void;
}) {
  // The vial that just received a pour stays marked for 900ms.
  const [received, setReceived] = useState<{ id: string; key: number }>();
  // The last pour in words, shown only while the shelves are as it left them,
  // so an undone pour is not still announced.
  const [poured, setPoured] = useState<{ text: string; after: Vial[] }>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const number = (id: string) => vials.findIndex((vial) => vial.id === id) + 1;
  const shelves = useRef<HTMLDivElement>(null);
  const { from, tap } = useVialTaps({
    vials,
    shelves,
    onLocked: onRefused,
    onPour: (source, target, after) => {
      if (!onPour(source, target) || !after) return;
      setReceived({ id: target, key: (received?.key ?? 0) + 1 });
      setPoured({
        text: `Poured vial ${number(source)} into vial ${number(target)}. ${lockNotice(vials, after)}`.trim(),
        after,
      });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setReceived(undefined), 900);
    },
  });
  return (
    <div className="lab-puzzle" ref={shelves}>
      <LaboratoryShelves
        vials={vials}
        selected={from}
        disabled={disabled}
        hinted={hinted}
        received={received}
        onSelect={(vial) => {
          setPoured(undefined);
          tap(vial);
        }}
      />
      <output className="puzzle-selection">
        {from
          ? `Vial ${number(from)} selected. Choose where to pour.`
          : poured && sameShelves(poured.after, vials)
            ? poured.text
            : 'Choose a vial to begin a pour.'}
      </output>
    </div>
  );
}

type TokenKind = 'character' | 'activity';
const TOKEN_NAMES: Record<TokenKind, string[]> = {
  character: CHARACTERS,
  activity: ACTIVITIES,
};
function TokenArt({ kind, value }: { kind: TokenKind; value: number }) {
  return kind === 'character' ? (
    <CharacterArt character={value} />
  ) : (
    <ActivityArt activity={value} />
  );
}

export function SphinxPuzzle({
  puzzle,
  placements,
  disabled,
  onChange,
  onCheck,
}: {
  puzzle: NonNullable<StandalonePuzzle['grid']>;
  placements: Triple[];
  disabled: boolean;
  onChange: (next: Triple[]) => void;
  onCheck: () => void;
}) {
  const [marked, setMarked] = useState<string[]>([]);
  // Tap a token, then a place. A picked token is only local state.
  const [pick, setPick] = useState<{ kind: TokenKind; value: number } | null>(
    null,
  );
  const place = (location: number, kind: TokenKind, value: number) => {
    const row = placements.find((entry) => entry.location === location);
    if (row?.[kind] === value) return;
    onChange(
      placements.map((row) =>
        row.location === location
          ? { ...row, [kind]: value }
          : value >= 0 && row[kind] === value
            ? { ...row, [kind]: -1 }
            : row,
      ),
    );
  };
  const placedAt = (kind: TokenKind, value: number) =>
    placements.find((row) => row[kind] === value)?.location ?? -1;
  const pickName = pick ? TOKEN_NAMES[pick.kind][pick.value] : '';
  // Below 1000px the street and the clues are tabs under the tokens, with
  // Check solution always below them; from 1000px the clues are a column
  // beside the street and the tabs hide.
  const [view, setView] = useState<SphinxView>('street');
  // A placed token flies to its slot from the tray, or from its old place.
  const board = useRef<HTMLDivElement>(null);
  useGlide(board);
  return (
    <div className="sphinx-puzzle" ref={board}>
      <div className="sphinx-layout" data-view={view}>
        <div className="sphinx-main">
          {(['character', 'activity'] as const).map((kind) => (
            <fieldset className="sphinx-tokens" key={kind}>
              <legend className="sr-only">
                {kind === 'character' ? 'Characters' : 'Activities'}
              </legend>
              {TOKEN_NAMES[kind].map((name, value) => {
                const at = placedAt(kind, value);
                const picked = pick?.kind === kind && pick.value === value;
                return (
                  <button
                    type="button"
                    key={name}
                    className={`sphinx-token ${at >= 0 ? 'sphinx-token-placed' : ''}`}
                    disabled={disabled}
                    aria-pressed={picked}
                    aria-label={`${name}${at >= 0 ? `, at the ${LOCATIONS[at]}` : ''}`}
                    data-glide-from={`${kind}-${value}`}
                    onClick={() => setPick(picked ? null : { kind, value })}
                  >
                    <TokenArt kind={kind} value={value} />
                    <span>{name}</span>
                  </button>
                );
              })}
            </fieldset>
          ))}
          <output className="puzzle-selection">
            {pick
              ? `${pickName} picked. Tap a place to put it there.`
              : 'Tap a character or activity, then a place.'}
          </output>
          <SectionTabs
            label="Sphinx sections"
            className="sphinx-tabs"
            views={SPHINX_VIEWS}
            view={view}
            onChange={setView}
          />
          <div className="sphinx-street-panel" data-panel="street">
            <StreetViewport label="Street, scroll from west to east">
              <div
                className="puzzle-street"
                aria-label="Places ordered from west to east"
              >
                {LOCATIONS.map((name, location) => {
                  const row = placements.find(
                    (placement) => placement.location === location,
                  )!;
                  return (
                    <div className="puzzle-place" key={name}>
                      <button
                        type="button"
                        className="sphinx-place-target"
                        disabled={disabled}
                        aria-label={
                          pick
                            ? `Put ${pickName} at the ${name}`
                            : `${name}: ${row.character >= 0 ? CHARACTERS[row.character] : 'no character'}, ${row.activity >= 0 ? ACTIVITIES[row.activity] : 'no activity'}`
                        }
                        onClick={() => {
                          if (!pick) return;
                          place(location, pick.kind, pick.value);
                          setPick(null);
                        }}
                      >
                        <PlaceArt place={location} />
                        <h3>
                          <span>{location + 1}</span> {name}
                        </h3>
                      </button>
                      <div className="puzzle-slots">
                        {(['character', 'activity'] as const).map((kind) =>
                          row[kind] >= 0 ? (
                            <button
                              type="button"
                              key={kind}
                              className="sphinx-slot"
                              disabled={disabled}
                              aria-label={`Clear ${TOKEN_NAMES[kind][row[kind]]} from the ${name}`}
                              data-glide={`${kind}-${row[kind]}`}
                              data-glide-at={location}
                              data-glide-ring
                              onClick={() => place(location, kind, -1)}
                            >
                              <TokenArt kind={kind} value={row[kind]} />
                              <span>{TOKEN_NAMES[kind][row[kind]]}</span>
                            </button>
                          ) : (
                            <span
                              key={kind}
                              className="sphinx-slot sphinx-slot-empty"
                            >
                              {kind === 'character' ? 'Character' : 'Activity'}
                            </span>
                          ),
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </StreetViewport>
            <p className="hint">
              ← West / East → · Moving an assigned character or activity clears
              its previous place.
            </p>
          </div>
          <div className="sphinx-check">
            <button
              className="primary"
              disabled={
                disabled ||
                placements.some((row) => row.character < 0 || row.activity < 0)
              }
              onClick={onCheck}
            >
              Check solution
            </button>
          </div>
        </div>
        <section className="rite-clues" data-panel="clues" aria-label="Clues">
          <h3>The Sphinx’s clues</h3>
          {puzzle.clues.map((clue, index) => (
            <label
              className={`puzzle-clue ${marked.includes(clue.id) ? 'puzzle-clue-marked' : ''}`}
              key={clue.id}
            >
              <input
                type="checkbox"
                checked={marked.includes(clue.id)}
                onChange={() =>
                  setMarked((current) =>
                    current.includes(clue.id)
                      ? current.filter((id) => id !== clue.id)
                      : [...current, clue.id],
                  )
                }
              />
              <span>
                <b>{index + 1}.</b> {clue.text}
              </span>
            </label>
          ))}
        </section>
      </div>
    </div>
  );
}

type SphinxView = 'street' | 'clues';
const SPHINX_VIEWS: { view: SphinxView; label: string }[] = [
  { view: 'street', label: 'Street' },
  { view: 'clues', label: 'Clues' },
];

type RitualView = 'omens' | 'grimoire' | 'altar';
const RITUAL_VIEWS: { view: RitualView; label: string }[] = [
  { view: 'omens', label: 'Omens' },
  { view: 'grimoire', label: 'Grimoire' },
  { view: 'altar', label: 'Your altar' },
];
const controlName = (control: Altar[number]['control']) =>
  control === 'dial' ? 'Moon dial' : control;
/** A short reading of one altar setting for the always-visible strip. */
function stripSetting({ control, value }: Altar[number]) {
  if (control !== 'candles') return controlLabel(control, value);
  const lit = ['Red', 'White', 'Purple'].filter((_, i) => value & (1 << i));
  return lit.length ? `${lit.join(', ')} lit` : 'none lit';
}

export function DivinationPuzzle({
  puzzle,
  altar,
  disabled,
  onChange,
  onCheck,
}: {
  puzzle: NonNullable<StandalonePuzzle['ritual']>;
  altar: Altar;
  disabled: boolean;
  onChange: (next: Altar) => void;
  onCheck: () => void;
}) {
  // Below 1000px the omens, grimoire and altar are tabs under a
  // sticky bar that always shows the altar's settings; from 1000px the
  // reference material and the altar sit side by side and the bar hides.
  const [view, setView] = useState<RitualView>('omens');
  const layout = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const show = (next: RitualView) => {
    setView(next);
    // Bring the section's top just below the sticky bar if it is above it.
    const top = layout.current?.getBoundingClientRect().top ?? 0;
    const cover = bar.current?.offsetHeight ?? 0;
    if (top < cover) window.scrollBy(0, top - cover - 8);
  };
  return (
    <div className="divination-puzzle puzzle-divination" data-view={view}>
      <div className="puzzle-ritual-bar" ref={bar}>
        <SectionTabs
          label="Ritual sections"
          className="puzzle-ritual-tabs"
          views={RITUAL_VIEWS}
          view={view}
          onChange={show}
        />
        <button
          type="button"
          className="puzzle-altar-strip"
          aria-label={`Your altar: ${altar.map((entry) => `${controlName(entry.control)} ${stripSetting(entry)}`).join(', ')}. Show the altar.`}
          onClick={() => show('altar')}
        >
          {altar.map((entry) => (
            <span key={entry.control}>
              <b>{controlName(entry.control)}</b> {stripSetting(entry)}
            </span>
          ))}
        </button>
      </div>
      <div className="puzzle-ritual-layout" ref={layout}>
        <div className="puzzle-ritual-reference">
          <section data-panel="omens" aria-label="Omens">
            <h3>The omens</h3>
            <OmensTablet omens={puzzle.omens} />
            {!!puzzle.rules?.length && (
              <div className="puzzle-inscription">
                <h3>The inscription</h3>
                <ol>
                  {puzzle.rules.map((rule, index) => (
                    <li key={index}>{ritualRuleText(rule)}</li>
                  ))}
                </ol>
                <details>
                  <summary>Setting order for the inscription</summary>
                  {altar.map(({ control }) => (
                    <p key={control}>
                      <strong>{control}:</strong>{' '}
                      {Array.from(
                        { length: CONTROL_COUNTS[control] },
                        (_, value) =>
                          `${value + 1}. ${controlLabel(control, value)}`,
                      ).join(' → ')}
                    </p>
                  ))}
                </details>
              </div>
            )}
          </section>
          <section
            className="puzzle-grimoire"
            data-panel="grimoire"
            aria-label="Grimoire"
          >
            <Grimoire book={puzzle.book} />
          </section>
        </div>
        <section data-panel="altar" aria-label="Your altar">
          <h3>Your altar</h3>
          <div className="puzzle-altar altar-scene">
            {altar.map((entry) => (
              <div className="altar-control" key={entry.control}>
                <h4>{controlName(entry.control)}</h4>
                <RitualControl
                  control={entry.control}
                  value={entry.value}
                  disabled={disabled}
                  onChange={(value) =>
                    onChange(
                      altar.map((item) =>
                        item.control === entry.control
                          ? { ...item, value }
                          : item,
                      ),
                    )
                  }
                />
              </div>
            ))}
          </div>
          <button className="primary" disabled={disabled} onClick={onCheck}>
            Perform the ritual
          </button>
        </section>
      </div>
    </div>
  );
}
