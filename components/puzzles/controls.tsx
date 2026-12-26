'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { Altar, Vial } from '@/lib/rite/types';
import type { OpenPuzzle } from '@/lib/puzzles/run';
import type { Pour } from '@/lib/rite/lab';
import {
  CONTROL_COUNTS,
  controlLabel,
  ritualRuleText,
} from '@/lib/rite/ritual';
import { OmensTablet } from '@/components/rite/art/surfaces';
import { LaboratoryShelves } from '@/components/rite/art/laboratory/shelves';
import { Grimoire } from '@/components/rite/night-rite/grimoire';
import { RitualControl } from '@/components/rite/night-rite/divination';
import { SectionTabs } from '@/components/rite/section-tabs';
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
