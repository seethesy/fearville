'use client';
// The balance card of the Storyteller's Roles step: the verdict, then one
// row for Good and one for Evil with the team's strength bar. Under each
// bar, the team's four subcategory totals (Good adds the curses as a minus,
// on their own line). On a PC the totals always show, in small type; on a
// phone the Good and Evil rows are buttons that open their totals, and a tap
// anywhere else closes them. Storyteller-only; computed in the browser from
// the live picks, so it follows every tap before anything is saved.
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  teamStrength,
  type SubcategoryTotal,
  type TeamStrengthResult,
} from '@/lib/game/hof/strength';

const one = (n: number) => n.toFixed(1);
const signed = (n: number) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2);

type Side = 'good' | 'evil';
type Line = { key: string; label: string; total: number; text: string };

function linesOf(r: TeamStrengthResult, side: Side): Line[] {
  const subs: SubcategoryTotal[] = r.subtotals[side];
  return [
    ...subs.map((s) => ({
      key: s.key,
      label: s.label,
      total: s.total,
      text: String(s.total),
    })),
    ...(side === 'good'
      ? [
          {
            key: 'curses',
            label: 'Curses',
            total: r.subtotals.curses,
            text: r.subtotals.curses ? `−${r.subtotals.curses}` : '0',
          },
        ]
      : []),
  ];
}

/** The verdict's reason, as the setup picks' team strength words it. */
function leanText(r: TeamStrengthResult) {
  const gap = (side: Side) =>
    r[side].value !== null && r[side].typical !== null
      ? r[side].value! - r[side].typical!
      : null;
  const good = gap('good');
  const evil = gap('evil');
  if (r.lean === null || good === null || evil === null)
    return 'Choose Villagers and Evil roles to compare the teams.';
  return `Good ${one(Math.abs(good))} ${good >= 0 ? 'above' : 'below'} typical, Evil ${one(Math.abs(evil))} ${evil >= 0 ? 'above' : 'below'} (lean ${signed(r.lean)}; balanced within ±0.3).`;
}

export function BalanceCard({
  script,
  players,
  roles,
  curses,
}: {
  script: string | undefined;
  /** Table size, for the typical values. */
  players: number;
  /** Role ids picked. */
  roles: string[];
  /** Curse ids picked. */
  curses: string[];
}) {
  const phone = useIsMobile();
  const id = useId();
  const card = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<Side | null>(null);
  // A tap anywhere but the open row closes its totals.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      const row = card.current?.querySelector(`[data-side="${open}"]`);
      if (!row?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const r = teamStrength({ roles, curses, script, players });
  if (!r) return null;
  const travelers = r.travelers.lean;
  const row = (side: Side, name: string) => {
    const value = r[side].value;
    const typical = r[side].typical;
    const text =
      value === null
        ? 'none in play'
        : `${one(value)} of 5` +
          (typical === null ? '' : `, typical ${one(typical)}`);
    const shown = Math.max(0, Math.min(5, value ?? 0));
    const lines = linesOf(r, side);
    const subsId = `${id}-${side}`;
    const bar = (
      <>
        <span className="balance-name">{name}</span>
        <span
          className="team-strength-meter balance-meter"
          data-team={side}
          aria-hidden="true"
        >
          <span className="fill" style={{ width: `${(shown / 5) * 100}%` }} />
          {typical !== null && (
            <span
              className="typical"
              style={{ left: `${(typical / 5) * 100}%` }}
            />
          )}
        </span>
        <span className="balance-value" aria-hidden="true">
          {value === null ? '–' : one(value)}
        </span>
      </>
    );
    const max = Math.max(1, ...lines.map((l) => l.total));
    const subs = (
      <ul id={subsId} className="balance-subs" aria-label={`${name} totals`}>
        {lines.map((l) => (
          <li key={l.key} data-curse={l.key === 'curses' || undefined}>
            <span className="balance-sub-name">{l.label}</span>
            {phone && (
              <span className="balance-sub-meter" aria-hidden="true">
                <span style={{ width: `${(l.total / max) * 100}%` }} />
              </span>
            )}
            <b>{l.text}</b>
          </li>
        ))}
      </ul>
    );
    return (
      <div className="balance-team" data-side={side} data-team={side}>
        {phone ? (
          <button
            type="button"
            className="balance-row"
            aria-label={`${name} strength ${text}`}
            aria-expanded={open === side}
            aria-controls={open === side ? subsId : undefined}
            onClick={() => setOpen((o) => (o === side ? null : side))}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && open) {
                event.stopPropagation();
                setOpen(null);
              }
            }}
          >
            {bar}
            <ChevronDown aria-hidden="true" className="balance-chevron" />
          </button>
        ) : (
          <div className="balance-row">
            <meter
              className="sr-only"
              aria-label={`${name} strength`}
              min={0}
              max={5}
              value={Number(shown.toFixed(2))}
              aria-valuetext={text}
            />
            {bar}
          </div>
        )}
        {(!phone || open === side) && subs}
      </div>
    );
  };
  return (
    <section
      ref={card}
      className="balance-card"
      aria-label="Balance (Storyteller only)"
    >
      <div className="balance-head">
        <h3>Balance</h3>
        <output className="balance-verdict" data-verdict={r.verdict ?? 'none'}>
          {r.verdict ?? 'No verdict yet'}
        </output>
      </div>
      <p className="balance-lean">{leanText(r)}</p>
      {row('good', 'Good')}
      {row('evil', 'Evil')}
      {travelers && (
        <p className="balance-travelers">
          Travelers: <b>{travelers}</b>, outside the verdict.
        </p>
      )}
    </section>
  );
}
