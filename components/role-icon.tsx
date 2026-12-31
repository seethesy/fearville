// The icon of every role and curse. A role or a curse is a drawn object
// (./role-art.ts); a retired role is a line icon. app/styles/role-art.css
// sizes and colors both.
import type { ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { curseDef, role } from '@/lib/game/types';
import { toneOf } from './bubble-picker-model';
import { CURSE_ART, ROLE_ART, type Shape } from './role-art';

// Original geometric icons drawn for Fearville; dedicated to the public domain.
const paths: Record<string, string> = {
  // Retired Divine Celestials roles, still found in saved games
  mystic:
    'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18 M12 7v10 M7 12h10 M12 3q-5 9 0 18 M12 3q5 9 0 18',
  diviner: 'M12 3l3 6 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1z M12 10v4',
  medium: 'M6 20V10a6 6 0 0 1 12 0v10l-3-2-3 2-3-2z M10 11h.01 M14 11h.01',
  spirit: 'M12 3c4 0 6 3 6 7v11l-3-2-3 2-3-2-3 2V10c0-4 2-7 6-7 M9 10q3 3 6 0',
  fateweaver: 'M4 12q4-8 8 0t8 0 M4 18q4-8 8 0t8 0 M4 6q4-8 8 0t8 0',
  atheist: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18 M6 6l12 12',
  constellation: 'M4 18l6-12 6 9 4-7 M4 18h.01 M10 6h.01 M16 15h.01 M20 8h.01',
  lostsoul: 'M12 21a9 9 0 1 1 0-18 M9 9q0-3 3-3t3 3-3 3v2 M12 18v.01',
  zealot: 'M12 3l2 7h7l-6 4 2 7-5-4-5 4 2-7-6-4h7z',
  dazed:
    'M12 12m-2 0a2 2 0 1 0 4 0 4 4 0 1 0-8 0 6 6 0 1 0 12 0 8 8 0 1 0-16 0',
  moonshiner:
    'M7 3h10l-1 5a5 5 0 0 1-8 0z M12 13v8 M8 21h8 M19 4a3 3 0 0 0 0 5',
  nightmare: 'M3 12q9-12 18 0-9 12-18 0 M12 9v6 M9 12h6 M5 5l2 2m10 0 2-2',
  werewolf: 'M4 20l3-12 5 4 5-4 3 12z M9 15h.01 M15 15h.01 M18 4a3 3 0 1 0 3 3',
  miasma:
    'M12 21a5 5 0 0 1-5-5c0-4 5-9 5-13 0 4 5 9 5 13a5 5 0 0 1-5 5 M10 15h.01 M14 17h.01',
  guardianangel:
    'M12 4m-5 0a5 1.5 0 1 0 10 0 5 1.5 0 1 0-10 0 M12 8v13 M12 11q-7-1-9 5 5-1 9-2 M12 11q7-1 9 5-5-1-9-2',
  eclipse:
    'M12 12m-8 0a8 8 0 1 0 16 0 8 8 0 1 0-16 0 M14 4.3a8 8 0 0 1 0 15.4 6 6 0 0 0 0-15.4',
  sunspot:
    'M12 12m-6 0a6 6 0 1 0 12 0 6 6 0 1 0-12 0 M12 12m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M12 2v2m0 16v2M2 12h2m16 0h2',
  illomen: 'M4 20h16 M12 3l8 14H4z M12 9v4 M12 15.5v.01',
  nova: 'M12 2v5m0 10v5M2 12h5m10 0h5 M5 5l3.5 3.5m7 7L19 19M19 5l-3.5 3.5m-7 7L5 19 M12 12m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  redgiant:
    'M10 13m-7 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M19 5m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  supernova:
    'M12 2l2 6 6-2-3 5 5 3-6 1 1 6-5-4-5 4 1-6-6-1 5-3-3-5 6 2z M12 12h.01',
  // Retired Horrors of Fearville roles, still found in saved games
  bodyguard: 'M12 2l8 4v6q0 6-8 10-8-4-8-10V6z M9 12l2 2 4-4',
  psychic: 'M2 12q10-12 20 0-10 12-20 0 M12 9v6 M9 12h6 M12 2v3',
  sheriff: 'M12 2l2.5 5.5L20 8l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z',
  hag: 'M12 3l7 12H5z M3 15h18 M8 19a4 4 0 0 0 8 0',
  lostwanderer:
    'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11 M10 9q2-3 4 0t-2 3v1 M12 16h.01',
  researcher: 'M9 3h6 M10 3v6L5 19h14L14 9V3 M8 14h8',
  drifter: 'M12 2v20 M8 22h8 M6 4h10l3 2.5L16 9H6z M18 11H8l-3 2.5L8 16h10z',
  drunk: 'M6 3h12l-2 10-4 3-4-3z M12 16v5m-4 0h8 M7 8h10',
};
const NO_ICON = 'M12 3v12m0 4v2';

/**
 * How an icon is colored. `neutral`, the default, takes the color of the text
 * around it. `team` takes the color of the role's team: ask for it only where
 * the viewer already knows the team. That is the Storyteller's screens, the
 * viewer's own role card, and lists of every role in the script. A role shown
 * for another named player stays neutral on a player's screen.
 */
export type IconTone = 'neutral' | 'team';

/** A role's icon: its drawn object, or the line icon of a retired role. Hidden
 * from screen readers, because the role is named beside it. */
export function RoleIcon({
  role: id,
  tone = 'neutral',
}: {
  role: string;
  tone?: IconTone;
}) {
  const team = tone === 'team' ? toneOf(role(id)?.team) : 'neutral';
  const colored = team === 'neutral' ? undefined : team;
  if (Object.hasOwn(ROLE_ART, id))
    return <Drawing shapes={ROLE_ART[id]} tone={colored} />;
  return (
    <svg
      className="role-icon"
      data-tone={colored}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[id] ?? NO_ICON} />
    </svg>
  );
}

/** A curse's icon, by curse id, colored as `RoleIcon` is, with an eye in its
 * corner: open for a known curse, crossed out for a hidden one. */
export function CurseIcon({
  curse,
  tone = 'neutral',
}: {
  curse: string;
  tone?: IconTone;
}) {
  if (!Object.hasOwn(CURSE_ART, curse)) return null;
  return (
    <Drawing
      shapes={CURSE_ART[curse]}
      tone={tone === 'team' ? 'curse' : undefined}
    >
      <ToldMark hidden={curseDef(curse)?.hidden} />
    </Drawing>
  );
}

/** Whether the player who has a curse is told about it. */
export function ToldMark({ hidden }: { hidden?: boolean }) {
  const Mark = hidden ? EyeOff : Eye;
  return (
    <>
      <circle
        cx="52"
        cy="52"
        r="14.5"
        fill="var(--d)"
        stroke="var(--m)"
        strokeWidth="2"
      />
      {/* The size is a style too: a rule for the icons of a page would reach
          the eye inside this one. */}
      <Mark
        x="41.2"
        y="41.2"
        width="21.6"
        height="21.6"
        style={{ width: '21.6px', height: '21.6px' }}
        color="var(--a)"
        strokeWidth="2.5"
      />
    </>
  );
}

/** One drawn object. Its four color steps come from app/styles/role-art.css. */
export function Drawing({
  shapes,
  tone,
  children,
}: {
  shapes: readonly Shape[];
  tone?: string;
  children?: ReactNode;
}) {
  return (
    <svg
      className="role-icon role-art"
      data-tone={tone}
      viewBox="0 0 64 64"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes.map(([paint, d, width = 2.8, transform, dash]) => (
        <path
          key={paint + d}
          d={d}
          fill={step(paint[0])}
          stroke={step(paint[1])}
          strokeWidth={width}
          transform={transform || undefined}
          strokeDasharray={dash}
        />
      ))}
      {children}
    </svg>
  );
}

const step = (letter: string) => (letter === '-' ? 'none' : `var(--${letter})`);
