import { UiText } from '@/components/ui-text';
import { RoleAbility, RoleName } from '@/components/role-text';
import { GlossaryText } from '@/components/glossary-text';
import { RoleIcon } from './role-icon';
import { RoleStrength } from './strength-pips';
import { RiteGuides } from './tutorials/rite-diagram';
import {
  HMS_ROLES,
  HMS_FIRST,
  HMS_OTHER,
  HOF_ROLES,
  HOF_RETIRED_ROLES,
  HOF_FIRST,
  HOF_OTHER,
  playerRange,
  isHorrorsScript,
  isCelestialsScript,
  plusScript,
  catalogScript,
  CURSES,
  DC_COUNTS,
  scriptRoles,
  role,
  type RoleScript,
} from '@/lib/game/types';
import { GLOSSARY } from '@/lib/game/glossary';
import { roleTips } from '@/lib/game/role-tips';

const teams = [
  {
    id: 'townsfolk',
    name: 'Villagers',
    alignment: 'Good',
    description: 'Abilities that help the town find evil.',
  },
  {
    id: 'outsider',
    name: 'Fools',
    alignment: 'Good',
    description: 'Good players whose abilities complicate the town’s work.',
  },
  {
    id: 'traveler',
    name: 'Travelers',
    alignment: 'Neutral',
    description:
      'Neither good nor evil. Each has a personal win condition, won alongside the team result.',
  },
  {
    id: 'minion',
    name: 'Haunts',
    alignment: 'Evil',
    description: 'Support the Horror and mislead the town.',
  },
  {
    id: 'demon',
    name: 'Horrors',
    alignment: 'Evil',
    description: 'The town’s hidden enemy.',
  },
];

const STEP_NAMES: Record<string, string> = {
  fractured: 'Fractured players learn which of their two roles they have',
  minioninfo: 'Haunts learn the Horror (7+ players)',
  demoninfo: 'Horror learns Haunts and Horror masks (7+ players)',
  plague:
    'Last night’s plague: the victim’s Good neighbors are feared and the victim faces death',
  nightmare: 'An executed Nightmare redirects a haunted player’s visit',
  nightmarediscovery: 'An executed Nightmare looks for a player to haunt',
  deaths: 'Queued deaths resolve',
  fear: 'Banshee and Monster fear takes effect',
  sphinx: 'Gargoyle (automatic glimpse during the choice timer)',
};
// Horrors of Fearville lists every role of both versions, with Plus-only roles
// marked (FEAR-35).
const referenceRoles = (script: RoleScript) => scriptRoles(plusScript(script));
const teamsFor = (script: RoleScript) =>
  teams.filter((team) =>
    referenceRoles(script).some((r) => r.team === team.id),
  );
export function RoleTeams({
  script,
  strength = false,
}: {
  script: RoleScript;
  // FEAR-63: strength pips, only for a Storyteller inside a Horrors game.
  strength?: boolean;
}) {
  const list = referenceRoles(script);
  const anchor = catalogScript(script);
  return (
    <>
      {teamsFor(script).map((team) => (
        <section
          id={`roles-${anchor}-${team.id}`}
          key={team.id}
          className="reference-section"
        >
          <h3>
            {team.name} · {team.alignment}
          </h3>
          <p className="muted">{team.description}</p>
          <div className="reference-role-grid">
            {list
              .filter((r) => r.team === team.id)
              .map((r) => (
                <article key={r.id} id={`role-${r.id}`}>
                  <h4>
                    <RoleIcon role={r.id} />{' '}
                    <RoleName id={r.id} fallback={r.name} />
                    {r.plus && (
                      <span className="role-version"> · Plus only</span>
                    )}
                  </h4>
                  {strength && <RoleStrength id={r.id} script={script} />}
                  <p>
                    <RoleAbility id={r.id} fallback={r.description} />
                  </p>
                </article>
              ))}
          </div>
        </section>
      ))}
    </>
  );
}
// Divine Celestials (FEAR-94): replaces Holy Moon and Stars under the same
// script id.
function DivineCelestials() {
  const step = (id: string) => STEP_NAMES[id] ?? role(id)?.name ?? id;
  const count = (t: string) => HMS_ROLES.filter((r) => r.team === t).length;
  // FEAR-101: roles held back at smaller tables, from the role list.
  const minimums = HMS_ROLES.filter((r) => r.minPlayers)
    .map((r) => `${r.name} ${r.minPlayers}+`)
    .join(', ');
  return (
    <section className="reference-section" aria-labelledby="hms-roles">
      <p className="eyebrow">
        DIVINE CELESTIALS · STANDARD {playerRange('holyMoonStars')} · PLUS{' '}
        {playerRange('celestialsPlus')} PLAYERS
      </p>
      <h2 id="hms-roles">All {HMS_ROLES.length} roles</h2>
      <p className="muted">
        {count('townsfolk')} Villagers, {count('minion')} Haunts and{' '}
        {count('demon')} Horrors. Standard uses{' '}
        {scriptRoles('holyMoonStars').length} roles; Plus adds the{' '}
        {HMS_ROLES.filter((r) => r.plus).length} roles marked Plus only, so
        moving up never changes a role you know. There are no Fools and no
        Travelers: curses take the Fools’ place.
      </p>
      <div className="rules-grid">
        <article>
          <h3>Fear, visits and curses</h3>
          <p>
            <GlossaryText text="Choosing a player at night visits them. A feared or Drunk player’s ability fails or gives false information without them knowing. The Storyteller places curses on some Villagers at setup, and the Ill Omen can place one during play." />
          </p>
        </article>
        <article>
          <h3>Five Horrors</h3>
          <p>
            Standard always uses the Grim Reaper, who marks and reaps by day, or
            the Miasma, who spreads a plague. Plus adds the Werewolf (up to two
            kills on Nights 3, 6, 9…, three at 11 or more players), the
            Dreameater, who guesses roles, and the Supernova. There is no Horror
            succession.
          </p>
        </article>
        <article>
          <h3>How a death resolves</h3>
          <p>
            Redirects first (the Nightmare), then prevention (the Eclipse, the
            Nova and protection at night, an Extra Life, the Celestial’s
            once-per-game day shield), and only then do death triggers happen
            (the Guardian Angel, an executed Celestial, Nightmare or Red Giant,
            the Vengeful curse).
          </p>
        </article>
        <article>
          <h3>Dawn</h3>
          <p>
            Revivals from the Priest, the Necromancer and the Guardian Angel,
            the Gravedigger’s adopted ability, Grim Reaper marks and Ill Omen
            curses take effect at dawn. The Comet’s reading is announced to
            everyone, and the Medium’s chat closes.
          </p>
        </article>
      </div>
      <div className="rules-grid">
        <article>
          <h3>First night</h3>
          <ol>
            {HMS_FIRST.map((id) => (
              <li key={id}>{step(id)}</li>
            ))}
          </ol>
        </article>
        <article>
          <h3>Other nights</h3>
          <ol>
            {HMS_OTHER.map((id) => (
              <li key={id}>{step(id)}</li>
            ))}
          </ol>
          <p className="muted">
            A Fractured player learns tonight’s role before every step. A dead
            player reached by the Medium acts in their own slot.
          </p>
        </article>
      </div>
      <RoleTeams script="holyMoonStars" />
      <section
        id="dc-curses"
        className="reference-section"
        aria-labelledby="dc-curses-title"
      >
        <h3 id="dc-curses-title">Curses</h3>
        <p className="muted">
          <GlossaryText text="The Storyteller places curses on some Villagers at setup: the number is in the table below. Each Villager carries at most one curse and keeps their role, team and win condition. Only the Storyteller ever sees a hidden curse; a player is told when they carry a shown curse." />
        </p>
        <div className="reference-role-grid">
          {CURSES.map((c) => (
            <article key={c.id} id={`dc-curse-${c.id}`}>
              <h4>
                {c.name} · {c.hidden ? 'hidden' : 'shown'}
              </h4>
              <p>{c.description}</p>
            </article>
          ))}
        </div>
      </section>
      <section
        id="dc-counts"
        className="reference-section"
        aria-labelledby="dc-counts-title"
      >
        <h3 id="dc-counts-title">Role counts</h3>
        <p className="muted">
          Cursed Villagers are counted among the Villagers. Rows above 10 are
          Plus only. Some roles are only dealt at larger tables: {minimums}.
        </p>
        <table className="statistics-table">
          <thead>
            <tr>
              <th scope="col">Players</th>
              <th scope="col">Villagers</th>
              <th scope="col">Cursed</th>
              <th scope="col">Haunts</th>
              <th scope="col">Horror</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(DC_COUNTS).map(
              ([players, [villagers, cursed, haunts, horrors]]) => (
                <tr key={players}>
                  <th scope="row">{players}</th>
                  <td>{villagers}</td>
                  <td>{cursed}</td>
                  <td>{haunts}</td>
                  <td>{horrors}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </section>
    </section>
  );
}

// Retired roles stay in the night order only for tables saved mid-game.
const retired = (id: string) => HOF_RETIRED_ROLES.some((r) => r.id === id);
function HorrorsOfFearville({ strength = false }: { strength?: boolean }) {
  const step = (id: string) => STEP_NAMES[id] ?? role(id)?.name ?? id;
  return (
    <section className="reference-section" aria-labelledby="hof-roles">
      <p className="eyebrow">
        HORRORS OF FEARVILLE · STANDARD {playerRange('horrors')} · PLUS{' '}
        {playerRange('horrorsPlus')} PLAYERS
      </p>
      <h2 id="hof-roles">All {HOF_ROLES.length} roles</h2>
      <p className="muted">
        Standard uses {scriptRoles('horrors').length} roles. Plus adds the{' '}
        {HOF_ROLES.filter((r) => r.plus).length} roles marked Plus only, so
        moving up never changes a role you know.
      </p>
      <div className="rules-grid">
        <article>
          <h3>Fear, visits and saves</h3>
          <p>
            <GlossaryText text="Choosing a player at night visits them. A feared player’s ability malfunctions without them knowing. A saved player cannot die that night." />
          </p>
        </article>
        <article>
          <h3>Declarations</h3>
          <p>
            <GlossaryText text="The Vigilante, the Magistrate and a dead Vengeful player act by declaring publicly during the day, from their Controls. The Storyteller rules on the outcome." />
          </p>
        </article>
        <article>
          <h3>Travelers</h3>
          <p>
            Executioner, Drifter, Guardian and Juror are neutral. They register
            as neither good nor evil and win in addition to whichever team wins.
          </p>
        </article>
        <article>
          <h3>How a death resolves</h3>
          <p>
            A save or an impaired killer prevents a night death. The Guardian
            may die for their ward. Death triggers then apply to whoever dies.
          </p>
        </article>
      </div>
      <div className="rules-grid">
        <article>
          <h3>First night</h3>
          <ol>
            {HOF_FIRST.filter((id) => id !== 'deaths' && !retired(id)).map(
              (id) => (
                <li key={id}>{step(id)}</li>
              ),
            )}
          </ol>
        </article>
        <article>
          <h3>Other nights</h3>
          <ol>
            {HOF_OTHER.filter((id) => !retired(id)).map((id) => (
              <li key={id}>{step(id)}</li>
            ))}
          </ol>
        </article>
      </div>
      <RoleTeams script="horrors" strength={strength} />
      <section
        id="hof-curses"
        className="reference-section"
        aria-labelledby="hof-curses-title"
      >
        <h3 id="hof-curses-title">Curses</h3>
        <p className="muted">
          <GlossaryText text="There is no Fools team. Instead, the Storyteller places a curse on some Villagers at setup: the number is in the setup counts. Each Villager carries at most one curse and keeps their role, team and win condition. Only the Storyteller ever sees a hidden curse; a player is told when they carry a shown curse. In Plus, the Hexer can place a curse on an uncursed Villager during play and the Exorcist can lift one." />
        </p>
        <div className="reference-role-grid">
          {CURSES.map((c) => (
            <article key={c.id} id={`curse-${c.id}`}>
              <h4>
                {c.name} · {c.hidden ? 'hidden' : 'shown'}
              </h4>
              {strength && <RoleStrength id={c.id} script="horrors" curse />}
              <p>{c.description}</p>
            </article>
          ))}
        </div>
      </section>
      <section
        id="role-tips"
        className="reference-section"
        aria-labelledby="role-tips-title"
      >
        <p className="eyebrow">HORRORS OF FEARVILLE</p>
        <h2 id="role-tips-title">Role tips</h2>
        <p className="muted">
          Ideas for playing each character. Your private Game flow shows only
          the tips for the character you believe you are.
        </p>
        {teamsFor('horrors').map((team) => (
          <div key={team.id} className="role-tips-group">
            <h3>{team.name}</h3>
            <div className="reference-role-grid">
              {HOF_ROLES.filter((r) => r.team === team.id).map((r) => (
                <article key={r.id}>
                  <h4>
                    {r.name}
                    {r.plus && (
                      <span className="role-version"> · Plus only</span>
                    )}
                  </h4>
                  <ul>
                    {roleTips('horrors', r.id).map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        ))}
        <div className="role-tips-group">
          <h3>Curses</h3>
          <div className="reference-role-grid">
            {CURSES.filter((c) => !c.hidden).map((c) => (
              <article key={c.id}>
                <h4>{c.name}</h4>
                <ul>
                  {roleTips('horrors', c.id).map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>
    </section>
  );
}

// Shared public reference: never accepts a game state or exposes assigned roles.
// Inside a game, only that game's script is shown; the public page shows both.
export function RulesReference({
  script,
  riteGuides = [],
  strength = false,
}: {
  script?: RoleScript;
  // FEAR-63: show role and curse strength. Pass only for the Storyteller of
  // a game; the public reference and players never get it.
  strength?: boolean;
  // Night Rite patterns whose guides to include (see RiteGuides).
  riteGuides?: string[];
}) {
  return (
    <div className="rules-reference">
      <nav className="reference-nav" aria-label="Rules and role sections">
        <a href="#how-to-play">How to play</a>
        <a href="#glossary">Glossary</a>
        <a href="#using-fearville">Using Fearville</a>
        {(!script || isHorrorsScript(script)) && (
          <a href="#role-tips">Role tips</a>
        )}
        {riteGuides.length > 0 && <a href="#night-rite">Night Rite</a>}
        {teamsFor(script ?? 'horrors').map((team) => (
          <a key={team.id} href={`#roles-${catalogScript(script)}-${team.id}`}>
            {team.name}
          </a>
        ))}
      </nav>
      <section id="how-to-play" className="reference-section">
        <p className="eyebrow">THE BASICS</p>
        <h2>How to play</h2>
        <div className="rules-grid">
          <article>
            <h3>Two teams, one hidden Horror</h3>
            <p>
              Good aims to kill the Horror. Evil usually wins when only two
              players remain alive. Character abilities can change these
              outcomes; the Storyteller resolves them.
            </p>
          </article>
          <article>
            <h3>Day and night</h3>
            <p>
              By day, talk, share information, and deceive. At night, follow the
              Storyteller’s private instructions. Some characters act only on
              the first night or when a condition is met.
            </p>
          </article>
          <article>
            <h3>Nominations and execution</h3>
            <p>
              Living players may nominate once each day; each player may be
              nominated once. Votes need at least half the living players,
              rounded up. The highest qualifying tally leads to execution; a tie
              means no execution.
            </p>
          </article>
          <article>
            <h3>Death is not the end</h3>
            <p>
              Dead players still talk and win with their team. They cannot
              nominate and have one remaining vote. Abilities usually stop on
              death unless they say otherwise.
            </p>
          </article>
          <article>
            <h3>Information can be wrong</h3>
            <p>
              Drunkenness and fear disable abilities without telling their
              owners. Information may be false. Ask the Storyteller privately
              when unsure.
            </p>
          </article>
          <article>
            <h3>Keep the game fair</h3>
            <p>
              Lying about your role is welcome; peeking at private screens is
              not. Respect the other players and ask the neutral Storyteller for
              help.
            </p>
          </article>
        </div>
        <p className="hint">
          Quick reference. Character-specific rulings take precedence.
        </p>
      </section>
      <section
        id="glossary"
        className="reference-section"
        aria-labelledby="glossary-title"
      >
        <p className="eyebrow">KEY TERMS</p>
        <h2 id="glossary-title">Glossary</h2>
        <p className="muted">
          Role descriptions use these words with a precise meaning.
        </p>
        <dl className="glossary">
          {GLOSSARY.map((t) => (
            <div key={t.id} id={`glossary-${t.id}`} className="glossary-term">
              <dt>
                <UiText id={`glossary.${t.id}.term`} />
              </dt>
              <dd>
                <UiText id={`glossary.${t.id}.definition`} inline />
                {t.example && (
                  <>
                    {' '}
                    <span className="glossary-example">
                      Example: <UiText id={`glossary.${t.id}.example`} inline />
                    </span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section id="using-fearville" className="reference-section">
        <p className="eyebrow">AT THIS TABLE</p>
        <h2>Using Fearville</h2>
        <ol className="reference-steps">
          <li>
            <strong>Join and prepare.</strong> One Storyteller creates a room
            for {script ? playerRange(script) : '5–20'} players (Horrors of
            Fearville and Divine Celestials: Standard 5–10, Plus 8–20). They
            deal roles at random or assign them by hand, then choose every setup
            pick themselves (such as curses, targets, wards and masks): a random
            deal leaves those empty. They review setup and start the game. Your
            character stays hidden until you reveal it on your own screen.
          </li>
          <li>
            <strong>Follow Game flow.</strong> Discovery, discussion,
            nominations, defense, and voting use shared timers. At night, a
            private prompt opens on your screen when you have a choice to make;
            it goes only to the Storyteller, who resolves abilities. In the
            iPhone app, the Storyteller asks in Messages and you reply there.
          </li>
          <li>
            <strong>Vote openly.</strong> Choose Yes, No or Abstain in Game flow
            (the vote dialog starts on Abstain); everyone can see your answer.
            At this table, the nominee does not vote. Voting closes when all
            eligible players answer or the timer ends, whichever comes first.
            You can change your ballot until then. A counted Yes spends a dead
            player’s remaining vote; No does not. The Storyteller confirms the
            day’s outcome.
          </li>
          <li>
            <strong>Keep your seat.</strong> Closing a tab does not leave the
            game. Return from the home page in the same browser. Sign in and
            save your seat to your account to return from another device.
          </li>
        </ol>
      </section>
      {riteGuides.length > 0 && (
        <section
          id="night-rite"
          className="reference-section"
          aria-labelledby="night-rite-title"
        >
          <p className="eyebrow">NIGHT RITE</p>
          <h2 id="night-rite-title">
            {riteGuides.length === 1 ? 'Your vigil’s puzzle' : 'Puzzle guides'}
          </h2>
          <RiteGuides patterns={riteGuides} />
        </section>
      )}
      {(!script || isCelestialsScript(script)) && <DivineCelestials />}
      {(!script || isHorrorsScript(script)) && (
        <HorrorsOfFearville strength={strength && !!script} />
      )}
    </div>
  );
}
