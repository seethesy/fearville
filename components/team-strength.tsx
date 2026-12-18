// Good, Evil and Traveler strength bars with subcategory bars and a
// balance verdict, for the Storyteller only. Self-contained (it takes ids,
// not a game) so the lobby redesign can move it. Computed on the
// client from static ratings, so it follows picks before they are submitted.
import { curseDef, isCelestialsScript, role } from '@/lib/game/types';
import {
  teamStrength,
  type SubcategoryBar,
  type StrengthTeam,
} from '@/lib/game/hof/strength';
import { StrengthPips } from './strength-pips';

const one = (n: number) => n.toFixed(1);
const signed = (n: number) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2);
const nameOf = (id: string) => role(id)?.name ?? curseDef(id)?.name ?? id;

function Meter({
  label,
  value,
  typical,
  team,
}: {
  label: string;
  value: number | null;
  typical: number | null;
  team: StrengthTeam;
}) {
  const shown = Math.max(0, value ?? 0);
  const text =
    value === null
      ? 'none in play'
      : `${one(value)} of 5` +
        (typical === null ? '' : `, typical ${one(typical)}`);
  return (
    <div className="team-strength-overall">
      <div className="team-strength-row-head">
        <span>Overall</span>
        <span>{value === null ? 'None in play' : text}</span>
      </div>
      <meter
        className="sr-only"
        aria-label={`${label} strength`}
        min={0}
        max={5}
        value={Number(shown.toFixed(2))}
        aria-valuetext={text}
      />
      <div className="team-strength-meter" data-team={team} aria-hidden="true">
        <span
          className="fill"
          style={{ width: `${(Math.min(5, shown) / 5) * 100}%` }}
        />
        {typical !== null && (
          <span
            className="typical"
            style={{ left: `${(typical / 5) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}

function Subcategory({
  bar,
  team,
  value,
}: {
  bar: SubcategoryBar;
  team: StrengthTeam;
  value?: string;
}) {
  return (
    <li className="team-strength-sub">
      <span className="name">{bar.category}</span>
      <StrengthPips
        strength={bar.value}
        team={team}
        label={`${bar.category} strength`}
      />
      <span className="value" aria-hidden="true">
        {value ?? bar.value}
      </span>
      <small className="who">
        {bar.ids.length ? bar.ids.map(nameOf).join(', ') : 'None'}
      </small>
    </li>
  );
}

export function TeamStrength({
  script,
  players,
  roles,
  curses,
}: {
  script: string | undefined;
  /** Table size, for the typical values. */
  players: number;
  /** Role ids in play or picked. */
  roles: string[];
  /** Curse ids placed or chosen. */
  curses: string[];
}) {
  const r = teamStrength({ roles, curses, script, players });
  if (!r) return null;
  // Divine Celestials has no Travelers.
  const travelers = !isCelestialsScript(script);
  const goodGap =
    r.good.value !== null && r.good.typical !== null
      ? r.good.value - r.good.typical
      : null;
  const evilGap =
    r.evil.value !== null && r.evil.typical !== null
      ? r.evil.value - r.evil.typical
      : null;
  return (
    <section
      className="team-strength"
      aria-label="Team strength (Storyteller only)"
    >
      <output
        className="team-strength-verdict"
        data-verdict={r.verdict ?? 'none'}
      >
        <strong>{r.verdict ?? 'No verdict yet'}</strong>
        <span>
          {r.lean !== null && goodGap !== null && evilGap !== null
            ? `Good ${one(Math.abs(goodGap))} ${goodGap >= 0 ? 'above' : 'below'} typical, Evil ${one(Math.abs(evilGap))} ${evilGap >= 0 ? 'above' : 'below'} (lean ${signed(r.lean)}; balanced within ±0.3).`
            : 'Choose Villagers and Evil roles to compare the teams.'}
        </span>
      </output>
      <div className="team-strength-teams">
        <section className="team-strength-team" aria-label="Good">
          <h4>
            Good <small>Villagers</small>
          </h4>
          <Meter
            label="Good"
            value={r.good.value}
            typical={r.good.typical}
            team="good"
          />
          <ul>
            {r.good.categories.map((bar) => (
              <Subcategory key={bar.category} bar={bar} team="good" />
            ))}
            <Subcategory
              bar={r.good.curses}
              team="curse"
              value={r.good.curses.total ? `−${r.good.curses.total}` : '0'}
            />
          </ul>
          {r.good.curses.total > 0 && (
            <p className="muted">
              Curses lower Good’s average by {r.good.curseLoss.toFixed(2)}.
            </p>
          )}
        </section>
        <section className="team-strength-team" aria-label="Evil">
          <h4>
            Evil <small>Haunts and Horror</small>
          </h4>
          <Meter
            label="Evil"
            value={r.evil.value}
            typical={r.evil.typical}
            team="evil"
          />
          <ul>
            {r.evil.categories.map((bar) => (
              <Subcategory key={bar.category} bar={bar} team="evil" />
            ))}
          </ul>
        </section>
        {travelers && (
          <section className="team-strength-team" aria-label="Travelers">
            <h4>
              Travelers <small>{r.travelers.lean ?? 'None in play'}</small>
            </h4>
            <Meter
              label="Travelers"
              value={r.travelers.value}
              typical={null}
              team="traveler"
            />
            <ul>
              {r.travelers.roles.map((t) => (
                <li key={t.id} className="team-strength-sub">
                  <span className="name">{nameOf(t.id)}</span>
                  <StrengthPips
                    strength={t.strength}
                    team="traveler"
                    label={`${nameOf(t.id)} strength`}
                  />
                  <span className="value" aria-hidden="true">
                    {t.strength}
                  </span>
                  <small className="who">{t.lean}</small>
                </li>
              ))}
            </ul>
            <p className="muted">Travelers stay out of the verdict.</p>
          </section>
        )}
      </div>
      {r.unrated.length > 0 && (
        <p className="muted">
          Not rated: {[...new Set(r.unrated)].map(nameOf).join(', ')}.
        </p>
      )}
    </section>
  );
}
