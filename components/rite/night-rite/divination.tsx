'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import type { RitePuzzleView } from '@/lib/rite/view';
import { type ControlName, type RitualRule } from '@/lib/rite/types';
import {
  CONTROL_COUNTS,
  OFFERINGS,
  controlLabel,
  ritualRuleText,
} from '@/lib/rite/ritual';
import { AltarArt } from '../art';
import { OmensTablet } from '../art/surfaces';
import { Grimoire } from './grimoire';
import { BubblePicker } from '@/components/bubble-picker';
import { type Send } from './shell.tsx';
import { refuse, useGlide } from '@/hooks/use-glide';
import { EASE, MOTION, catchingUp, prefersReducedMotion } from '@/lib/motion';

/**
 * A changed altar setting: its painting lifts and settles in
 * `MOTION.glide`, and on a row of single choices the chosen fill glides from
 * the old choice to the new one (`useGlide`). Nothing moves on the first
 * render, under Reduce motion or while the page catches up.
 */
function useSettingMotion(value: number) {
  const picker = useRef<HTMLDivElement & HTMLButtonElement>(null);
  const last = useRef(value);
  useGlide(picker);
  useLayoutEffect(() => {
    if (last.current === value) return;
    last.current = value;
    const art = picker.current
      ?.closest('.altar-control')
      ?.querySelector<HTMLElement>('.rite-altar-art');
    if (
      !art ||
      typeof art.animate !== 'function' ||
      prefersReducedMotion() ||
      catchingUp()
    )
      return;
    art.animate(
      [
        { transform: 'translateY(0px) scale(1)' },
        {
          transform: 'translateY(-6px) scale(1.04)',
          offset: 0.3,
          easing: EASE.out,
        },
        { transform: 'translateY(-6px) scale(1.04)', offset: 0.7 },
        { transform: 'translateY(0px) scale(1)' },
      ],
      { duration: MOTION.glide, easing: EASE.inOut, composite: 'add' },
    );
  }, [value]);
  return picker;
}
export function RitualRules({ rules = [] }: { rules?: RitualRule[] }) {
  if (!rules.length) return null;
  const controls = [
    ...new Set(
      rules.flatMap((rule) =>
        rule.source ? [rule.control, rule.source] : [rule.control],
      ),
    ),
  ];
  return (
    <section className="rite-rules" aria-label="Ritual instructions">
      <h3>After reading the omens</h3>
      <p>
        Decode all three starting settings from the book, then apply these
        instructions in order. Use each setting’s current value after any
        earlier instruction.
      </p>
      <ol>
        {rules.map((rule, index) => (
          <li key={index}>{ritualRuleText(rule)}</li>
        ))}
      </ol>
      <details>
        <summary>Numbered setting order</summary>
        {controls.map((control) => (
          <div key={control}>
            <h4>{control}</h4>
            <ol>
              {Array.from({ length: CONTROL_COUNTS[control] }, (_, value) => (
                <li key={value}>{controlLabel(control, value)}</li>
              ))}
            </ol>
          </div>
        ))}
      </details>
    </section>
  );
}
export function RitualControl({
  control,
  value,
  disabled,
  onChange,
}: {
  control: ControlName;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const picker = useSettingMotion(value);
  if (control === 'candles')
    return (
      <>
        <AltarArt control={control} value={value} />
        <div className="rite-control-buttons" ref={picker}>
          {['Red', 'White', 'Purple'].map((color, i) => (
            <button
              key={color}
              disabled={disabled}
              aria-pressed={!!(value & (1 << i))}
              onClick={() => onChange(value ^ (1 << i))}
            >
              {color} · {value & (1 << i) ? 'Lit' : 'Unlit'}
            </button>
          ))}
        </div>
      </>
    );
  if (control === 'offerings')
    return (
      <>
        <AltarArt control={control} value={value} />
        <div className="rite-offering-slots" ref={picker}>
          {OFFERINGS[value].map((offering, slot) => (
            // A bubble picker per slot; picking swaps two offerings.
            <BubblePicker
              key={slot}
              label={`Offering slot ${slot + 1}`}
              kind="plain"
              options={['bone', 'feather', 'herb'].map((x) => ({
                value: x,
                label: x[0].toUpperCase() + x.slice(1),
              }))}
              value={offering}
              disabled={disabled}
              onChange={(pick) => {
                if (pick === offering) return;
                const next = [...OFFERINGS[value]],
                  other = next.indexOf(pick);
                [next[slot], next[other]] = [next[other], next[slot]];
                onChange(
                  OFFERINGS.findIndex((p) => p.every((x, i) => x === next[i])),
                );
              }}
            />
          ))}
        </div>
      </>
    );
  if (control === 'chalice')
    return (
      <button
        className="rite-art-control"
        ref={picker}
        disabled={disabled}
        aria-label={`Chalice ${controlLabel(control, value)}. Tap to change level.`}
        onClick={() => onChange((value + 1) % 3)}
      >
        <AltarArt control={control} value={value} />
        <span>{controlLabel(control, value)} · Tap to change</span>
      </button>
    );
  return (
    <>
      <AltarArt control={control} value={value} />
      <div
        className={
          'rite-control-buttons ' + (control === 'dial' ? 'dial-marks' : '')
        }
        ref={picker}
      >
        {Array.from({ length: CONTROL_COUNTS[control] }, (_, v) => (
          <button
            key={v}
            disabled={disabled}
            aria-pressed={v === value}
            onClick={() => onChange(v)}
          >
            {v === value && (
              <span
                className="altar-fill"
                aria-hidden="true"
                data-glide={control}
                data-glide-at={v}
              />
            )}
            {controlLabel(control, v)}
          </button>
        ))}
      </div>
    </>
  );
}
export function Divination({
  puzzle,
  send,
  busy,
  name,
}: {
  puzzle: RitePuzzleView;
  send: Send;
  busy: boolean;
  name: (id: string) => string;
}) {
  const [tab, setTab] = useState('altar');
  const pressed = useRef<Element | null>(null);
  const altar = puzzle.altar ?? [];
  return (
    <div
      className={
        'divination-puzzle ' + (puzzle.performed ? 'ritual-performed' : '')
      }
    >
      <div className="ritual-tabs" role="tablist" aria-label="Ritual pages">
        {['altar', 'omens', 'grimoire'].map((t) => (
          <button
            role="tab"
            aria-selected={tab === t}
            key={t}
            onClick={() => setTab(t)}
          >
            {t === 'altar'
              ? 'Your altar'
              : t === 'omens'
                ? `Omens · ${name(puzzle.omensFor ?? '')}`
                : `Grimoire · ${name(puzzle.keeperFor ?? '')}`}
          </button>
        ))}
      </div>
      {tab === 'altar' && (
        <>
          <p className="hint">
            Your omens: {name(puzzle.myOmensHolder ?? '')} · Your grimoire:{' '}
            {name(puzzle.myKeeper ?? '')}
          </p>
          <RitualRules rules={puzzle.rules} />
          <div
            className="altar-scene"
            onClickCapture={(event) => {
              pressed.current = (event.target as Element).closest('button');
            }}
          >
            {altar.map((a) => (
              <div className="altar-control" key={a.control}>
                <h3>{a.control === 'dial' ? 'Moon dial' : a.control}</h3>
                <RitualControl
                  control={a.control}
                  value={a.value}
                  disabled={busy || puzzle.phase !== 'turn' || puzzle.performed}
                  onChange={(value) => {
                    // A refused change nudges the pressed choice in place.
                    const choice = pressed.current;
                    void send('riteRitualPick', {
                      altar: altar.map((x) =>
                        x.control === a.control ? { ...x, value } : x,
                      ),
                    }).then((ok) => {
                      if (!ok) refuse({ piece: choice });
                    });
                  }}
                />
              </div>
            ))}
          </div>
          <button
            className="primary full"
            disabled={busy || puzzle.phase !== 'turn' || puzzle.performed}
            onClick={(event) => {
              // A faltering ritual nudges Perform in place; the alert says why.
              const button = event.currentTarget;
              void send('riteRitualPerform', { altar }).then((ok) => {
                if (!ok) refuse({ piece: button });
              });
            }}
          >
            {puzzle.performed
              ? 'The ritual is performed'
              : puzzle.usedTonight
                ? 'Sealed until the next night'
                : 'Perform the ritual'}
          </button>
          <p className="hint">
            One attempt per night, from night {puzzle.firstAttemptNight}.{' '}
            {puzzle.result === false
              ? 'The ritual falters. Nothing more is revealed.'
              : ''}
          </p>
        </>
      )}
      {tab === 'omens' && (
        <>
          <h3>For {name(puzzle.omensFor ?? '')}’s ritual</h3>
          <OmensTablet omens={puzzle.omens ?? []} />
          <p className="hint">
            Read the symbols aloud. Order inside a set does not matter. Sets are
            not labeled.
          </p>
        </>
      )}
      {tab === 'grimoire' && (
        <>
          <h3>You keep this book for {name(puzzle.keeperFor ?? '')}</h3>
          <RitualRules rules={puzzle.keeperRules} />
          <Grimoire book={puzzle.book ?? []} />
        </>
      )}
    </div>
  );
}
