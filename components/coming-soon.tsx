// What the Rules page shows of a script that is on its way: its sign, a dimmed
// tile for each of its roles, and its curse at the end of every script's
// curses. The tiles only stand there: they open nothing and are not controls.
import { CurseName } from './curse-mark';
import { FitName, tileRoom } from './fit-name';
import { HARBOURED_ART } from './harboured-art';
import { Drawing, ToldMark } from './role-icon';
import { useReferenceNav } from './rules-navigation';
import type { ShopSign } from './shop-signs';
import { COMING_SOON, HARBOURED_SECRETS } from '@/lib/game/coming-soon';

const { id, name, teams, curse } = HARBOURED_SECRETS;
export const SOON_SIGN: ShopSign = { id, name, art: 'anchor', soon: true };

/** The words under the signs while this one is chosen. */
export const SoonTitle = () => <p className="rules-soon">{COMING_SOON}</p>;

/** Its roles by team. A search never finds them, so they are not in its way. */
export function SoonRoles() {
  const nav = useReferenceNav();
  if (nav.search) return null;
  const names = teams.flatMap(({ roles }) => roles.map((role) => role.name));
  return (
    <div className="role-wall" style={tileRoom(names)}>
      {teams.map(({ name: team, tone, roles }) => (
        <section
          key={team}
          className="role-wall-side"
          data-team={tone}
          aria-label={team}
        >
          <h2>{team}</h2>
          <ul className="role-tiles fit-tiles">
            {roles.map((role) => (
              <li
                key={role.id}
                className="role-tile fit-box notched is-soon"
                data-team={tone}
              >
                <Drawing shapes={HARBOURED_ART[role.id]} tone={tone} />
                <FitName name={role.name} className="role-tile-name" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The curse that is on its way, after the curses that can be placed. */
export function SoonCurse() {
  return (
    <div className="role-tile fit-box notched is-soon" data-team="curse">
      <Drawing shapes={HARBOURED_ART[curse.id]} tone="curse">
        <ToldMark hidden={curse.hidden} />
      </Drawing>
      <FitName name={curse.name} className="role-tile-name">
        <CurseName curse={curse} />
      </FitName>
      <small>{COMING_SOON}</small>
    </div>
  );
}
