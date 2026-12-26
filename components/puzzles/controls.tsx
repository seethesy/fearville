'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { Altar, Triple, Vial } from '@/lib/rite/types';
import type { OpenPuzzle } from '@/lib/puzzles/run';
import type { Pour } from '@/lib/rite/lab';
import { CHARACTERS, LOCATIONS, ACTIVITIES } from '@/lib/rite/grid/vocabulary';
import {
  CONTROL_COUNTS,
  controlLabel,
  ritualRuleText,
} from '@/lib/rite/ritual';
import { PlaceArt, CharacterArt, ActivityArt } from '@/components/rite/art';
import { OmensTablet } from '@/components/rite/art/surfaces';
import { LaboratoryShelves } from '@/components/rite/art/laboratory/shelves';
import { Grimoire } from '@/components/rite/night-rite/grimoire';
import { RitualControl } from '@/components/rite/night-rite/divination';
import { StreetViewport } from '@/components/rite/street-viewport';
import { SectionTabs } from '@/components/rite/section-tabs';
import { useGlide } from '@/hooks/use-glide';
import { useVialTaps } from '@/hooks/use-vials';
import { lockNotice, sameShelves } from '@/lib/rite/vials';

export function LaboratoryPuzzle({
  vials,
  disabled,
  onPour,
  onPicked,
  onRefused,
  onRest,
}: {
  vials: Vial[];
  disabled: boolean;
  /** A pour the shelves allow; `after` is the shelves after it. */
  onPour: (pour: Pour, after: Vial[]) => void;
  /** A vial was picked or put back: an earlier refusal is past. */
  onPicked: () => void;
  /** Says why a vial cannot be picked or poured. */
  onRefused: (reason: string) => void;
  /** Called with the vials once every pour into them has played. */
  onRest: (vials: Vial[]) => void;
}) {
  // The last pour in words, shown only while the shelves are as it left them,
  // so an undone pour is not still announced.
  const [poured, setPoured] = useState<{ text: string; after: Vial[] }>();
  const number = (id: string) => vials.findIndex((vial) => vial.id === id) + 1;
  const shelves = useRef<HTMLDivElement>(null);
  const { from, takePour, tap } = useVialTaps({
    vials,
    shelves,
    onPicked,
    onRefused,
    onPour: (pour, after) => {
      const { from: source, to: target } = pour;
      onPour(pour, after);
      setPoured({
        text: `Poured vial ${number(source)} into vial ${number(target)}. ${lockNotice(vials, after)}`.trim(),
        after,
      });
    },
  });
  return (
    <div className="lab-puzzle" ref={shelves}>
      <LaboratoryShelves
        vials={vials}
        selected={from}
        disabled={disabled}
        takePour={takePour}
        onRest={onRest}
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
  marked,
  onMark,
  disabled,
  onChange,
  onCheck,
  reset,
}: {
  puzzle: NonNullable<OpenPuzzle['grid']>;
  placements: Triple[];
  /** The clues the player has crossed out, by id. */
  marked: readonly string[];
  onMark: (marked: string[]) => void;
  disabled: boolean;
  onChange: (next: Triple[]) => void;
  onCheck: () => void;
  /** The Reset button, beside Check solution. */
  reset: ReactNode;
}) {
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
            {reset}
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
                  onMark(
                    marked.includes(clue.id)
                      ? marked.filter((id) => id !== clue.id)
                      : [...marked, clue.id],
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
  reset,
}: {
  puzzle: NonNullable<OpenPuzzle['ritual']>;
  altar: Altar;
  disabled: boolean;
  onChange: (next: Altar) => void;
  onCheck: () => void;
  /** The Reset button, beside Perform the ritual. */
  reset: ReactNode;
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
          <section data-panel="grimoire" aria-label="Grimoire">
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
          <div className="puzzle-perform">
            <button className="primary" disabled={disabled} onClick={onCheck}>
              Perform the ritual
            </button>
            {reset}
          </div>
        </section>
      </div>
    </div>
  );
}
