'use client';
// A role's or a curse's card for the Storyteller: its name and team, its
// overall strength (a Traveler's lean instead), its description and, for a
// Villager, Haunt or Horror, its rating in each of its team's four
// subcategories. Storyteller-only: render it only where `game.host` is true.
import {
  curseRating,
  hasStrength,
  roleRating,
  subcategoryRatings,
} from '@/lib/game/hof/strength';
import { roleCategory } from '@/lib/game/role-order';
import { curseDef, role } from '@/lib/game/types';
import { teamName, toneOf } from './bubble-picker-model';
import { CurseMark, curseTold } from './curse-mark';
import { CurseIcon, RoleIcon } from './role-icon';
import { SignedFigure, StrengthPips } from './strength-pips';
import { useLiveText } from './text-context';

export type RoleCardProps = {
  /** A role id, or a curse id with `curse`. */
  id: string;
  curse?: boolean;
  /** The table's script: ratings show only where it has them. */
  script?: string;
  /** Element id, for the button that the card describes. */
  cardId?: string;
  /** Why this role or curse can't be chosen here, shown under the text. */
  reason?: string;
};

export function RoleCard({
  id,
  curse = false,
  script,
  cardId,
  reason,
}: RoleCardProps) {
  const live = useLiveText();
  const rated = hasStrength(script);
  if (curse) {
    const k = curseDef(id);
    if (!k) return null;
    const rating = rated ? curseRating(id, script) : undefined;
    return (
      <div
        id={cardId}
        className="role-card"
        data-team="curse"
        role="note"
        aria-label={`${k.name} card`}
      >
        <div className="role-card-head">
          <CurseIcon curse={id} tone="team" />
          <strong>{k.name}</strong>
          <span className="role-card-team">Curse</span>
          <CurseMark curse={k} />
          {rating && (
            <span className="role-card-strength">
              <StrengthPips
                strength={rating.strength}
                team="curse"
                label={`${k.name} curse strength`}
              />
              <b aria-hidden="true">−{rating.strength}</b>
            </span>
          )}
        </div>
        <p className="role-card-text">{k.description}</p>
        <p className="role-card-note">{curseTold(k)}</p>
        {reason && <p className="role-card-reason">{reason}</p>}
      </div>
    );
  }
  const r = role(id);
  if (!r) return null;
  const name = live(`role.${id}.name`, r.name);
  const rating = rated ? roleRating(id) : undefined;
  const subs = rated ? subcategoryRatings(id) : [];
  return (
    <div
      id={cardId}
      className="role-card"
      data-team={toneOf(r.team)}
      role="note"
      aria-label={`${name} card`}
    >
      <div className="role-card-head">
        <RoleIcon role={id} tone="team" />
        <strong>{name}</strong>
        <span className="role-card-team">
          {[teamName(r.team), roleCategory(id)].filter(Boolean).join(' · ')}
        </span>
        {rating?.lean ? (
          <span className="role-card-strength">
            <b>{rating.lean}</b>
          </span>
        ) : (
          rating && (
            <span className="role-card-strength">
              <StrengthPips
                strength={rating.strength}
                team={rating.team}
                label={`${name} strength`}
              />
              <b aria-hidden="true">{rating.strength}</b>
            </span>
          )
        )}
      </div>
      <p className="role-card-text">
        {live(`role.${id}.ability`, r.description)}
      </p>
      {subs.length > 0 && (
        <ul className="role-card-ratings" aria-label="Ratings">
          {subs.map((s) => (
            <li key={s.key} data-zero={s.rating === 0 || undefined}>
              <span>{s.label}</span>{' '}
              <b>
                <SignedFigure value={s.rating} />
              </b>
            </li>
          ))}
        </ul>
      )}
      {reason && <p className="role-card-reason">{reason}</p>}
    </div>
  );
}
