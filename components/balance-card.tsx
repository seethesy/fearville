'use client';
// The balance card of the Storyteller's Roles step: a pair of scales with
// Good on the left pan and Evil on the right, the verdict between them, and
// each team's four subcategory totals (Good adds the curses as a minus, on
// their own line). On a PC the totals always show; on a phone Good and Evil
// are buttons that open their totals, and a tap anywhere else closes them.
// Storyteller-only; computed in the browser from the live picks, so it
// follows every tap before anything is saved.
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  teamStrength,
  type SubcategoryTotal,
  type TeamStrengthResult,
} from '@/lib/game/hof/strength';
import { SignedFigure } from './strength-pips';

const one = (n: number) => n.toFixed(1);
const signed = (n: number) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2);

type Side = 'good' | 'evil';
/** A total; the curses' is a minus. */
type Line = { key: string; label: string; total: number };

function linesOf(r: TeamStrengthResult, side: Side): Line[] {
  const subs: SubcategoryTotal[] = r.subtotals[side];
  return [
    ...subs.map(({ key, label, total }) => ({ key, label, total })),
    ...(side === 'good'
      ? [{ key: 'curses', label: 'Curses', total: 0 - r.subtotals.curses }]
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
  // A tap anywhere else closes the open totals.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!card.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const r = teamStrength({ roles, curses, script, players });
  if (!r) return null;
  const travelers = r.travelers.lean;
  const names = { good: 'Good', evil: 'Evil' };
  const totals = (side: Side) => {
    const lines = linesOf(r, side);
    const max = Math.max(1, ...lines.map((l) => Math.abs(l.total)));
    return (
      <ul
        id={`${id}-${side}`}
        className="balance-subs"
        data-team={side}
        aria-label={`${names[side]} totals`}
      >
        {lines.map((l) => (
          <li
            key={l.key}
            data-curse={l.key === 'curses' || undefined}
            data-minus={l.total < 0 || undefined}
          >
            <span>{l.label}</span>
            <span className="balance-sub-meter" aria-hidden="true">
              <span style={{ width: `${(Math.abs(l.total) / max) * 100}%` }} />
            </span>
            <b className="figure">
              <SignedFigure value={l.total} />
            </b>
          </li>
        ))}
      </ul>
    );
  };
  const strength = (side: Side) => {
    const { value, typical } = r[side];
    const text =
      value === null
        ? 'none in play'
        : `${one(value)} of 5` +
          (typical === null ? '' : `, typical ${one(typical)}`);
    if (phone)
      return (
        <button
          key={side}
          type="button"
          className="balance-side"
          data-side={side}
          aria-label={`${names[side]} strength ${text}`}
          aria-expanded={open === side}
          aria-controls={open === side ? `${id}-${side}` : undefined}
          onClick={() => setOpen((o) => (o === side ? null : side))}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              event.stopPropagation();
              setOpen(null);
            }
          }}
        >
          {names[side]}
          <ChevronDown aria-hidden="true" />
        </button>
      );
    return (
      <span key={side} className="balance-side" data-side={side}>
        <span aria-hidden="true">{names[side]}</span>
        <meter
          className="sr-only"
          aria-label={`${names[side]} strength`}
          min={0}
          max={5}
          value={Number(Math.max(0, Math.min(5, value ?? 0)).toFixed(2))}
          aria-valuetext={text}
        />
      </span>
    );
  };
  return (
    <section
      ref={card}
      className="panel balance-card"
      aria-label="Balance (Storyteller only)"
    >
      <div className="balance-weigh">
        <Scales
          lean={r.lean}
          good={r.good.value === null ? '–' : one(r.good.value)}
          evil={r.evil.value === null ? '–' : one(r.evil.value)}
        />
        {strength('good')}
        <output className="balance-verdict" data-verdict={r.verdict ?? 'none'}>
          {r.verdict ?? 'No verdict yet'}
        </output>
        {strength('evil')}
      </div>
      {phone ? (
        open && totals(open)
      ) : (
        <div className="balance-totals">
          {totals('good')}
          {totals('evil')}
        </div>
      )}
      <p className="balance-lean">{leanText(r)}</p>
      {travelers && (
        <p className="balance-travelers">
          Travelers: <b>{travelers}</b>, outside the verdict.
        </p>
      )}
    </section>
  );
}

/** How far the beam tips for a lean, in degrees, and at most. */
const TIP = 11;
const TIP_MAX = 13;
/** Half the beam, in the drawing's units. */
const ARM = 112;

/** A pair of scales: the heavier team's pan hangs lower. */
function Scales({
  lean,
  good,
  evil,
}: {
  lean: number | null;
  good: string;
  evil: string;
}) {
  const fill = useId();
  const tip = Math.max(-TIP_MAX, Math.min(TIP_MAX, -(lean ?? 0) * TIP));
  const dx = Math.cos((tip * Math.PI) / 180) * ARM;
  const dy = Math.sin((tip * Math.PI) / 180) * ARM;
  const pan = (side: Side, x: number, y: number, value: string) => (
    <g
      className="balance-team"
      data-side={side}
      style={{ translate: `${x.toFixed(1)}px ${y.toFixed(1)}px` }}
    >
      <path className="scale-chain" d="M0 0-31 44M0 0 31 44" />
      <path
        className="scale-pan"
        d="M-41 44H41C37 62 20 68 0 68S-37 62-41 44Z"
        fill={`url(#${fill})`}
      />
      <circle className="scale-pin" r="4.5" />
      <text className="balance-value" y="37" textAnchor="middle">
        {value}
      </text>
    </g>
  );
  return (
    <svg viewBox="0 0 330 118" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={fill} x2="0" y2="1">
          <stop className="scale-wood" />
          <stop className="scale-wood-end" offset="1" />
        </linearGradient>
      </defs>
      <path
        className="scale-ink"
        d="M165 34V104M128 112H202L190 100H140Z"
        strokeWidth="11"
      />
      <path className="scale-post" d="M165 34V104" />
      <path
        className="scale-pan"
        d="M130 112H200L189 101H141Z"
        fill={`url(#${fill})`}
      />
      <g className="scale-beam" style={{ rotate: `${tip.toFixed(1)}deg` }}>
        <path className="scale-ink" d="M53 34H277" strokeWidth="12" />
        <path className="scale-bar" d="M53 34H277" />
      </g>
      <circle className="scale-pin" cx="165" cy="34" r="9" />
      {pan('good', 165 - dx, 34 - dy, good)}
      {pan('evil', 165 + dx, 34 + dy, evil)}
    </svg>
  );
}
