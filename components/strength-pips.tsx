// A role's or curse's strength as five pips in its team colour.
// Storyteller-only: render it only where `game.host` is true.
import {
  curseRating,
  hasStrength,
  mainCategory,
  roleRating,
  SUBCATEGORY_LABELS,
  type StrengthTeam,
} from '@/lib/game/hof/strength';
import { curseDef, role } from '@/lib/game/types';

export function StrengthPips({
  strength,
  team,
  label = 'Strength',
}: {
  /** 1–5 (a subcategory bar may pass 0). */
  strength: number;
  team: StrengthTeam;
  /** Screen-reader prefix, e.g. "Drunk curse strength". */
  label?: string;
}) {
  const filled = Math.max(0, Math.min(5, Math.round(strength)));
  return (
    <span className="strength-pips" data-team={team}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          aria-hidden="true"
          className={i <= filled ? 'pip on' : 'pip'}
        />
      ))}
      <span className="sr-only">
        {label} {filled} of 5
      </span>
    </span>
  );
}

/** A rating or total that may be a minus, which a screen reader says in words. */
export function SignedFigure({ value }: { value: number }) {
  if (value >= 0) return value;
  return (
    <>
      <span aria-hidden="true">−{-value}</span>
      <span className="sr-only">minus {-value}</span>
    </>
  );
}

/**
 * A role's (or curse's) pips and main category (a Traveler's lean), or nothing when it has no rating.
 * Storyteller-only.
 */
export function RoleStrength({
  id,
  script,
  curse = false,
}: {
  id: string;
  script?: string;
  /** Look `id` up as a curse. */
  curse?: boolean;
}) {
  const rating = !hasStrength(script)
    ? undefined
    : curse
      ? curseRating(id, script)
      : roleRating(id);
  if (!rating) return null;
  const main = curse ? undefined : mainCategory(id);
  const name = (curse ? curseDef(id)?.name : role(id)?.name) ?? id;
  return (
    <span className="role-strength">
      <StrengthPips
        strength={rating.strength}
        team={rating.team}
        label={`${name}${curse ? ' curse' : ''} strength`}
      />
      <span>
        {curse
          ? 'Lowers Good'
          : main
            ? SUBCATEGORY_LABELS[main]
            : rating.category}
      </span>
    </span>
  );
}
