'use client';
import { useRef } from 'react';
import { UiText } from '@/components/ui-text';
import { RoleAbility, RoleName } from '@/components/role-text';
import { GlossaryText } from '@/components/glossary-text';
import { RoleIcon } from './role-icon';
import { RoleStrength } from './strength-pips';
import { RiteGuides } from './tutorials/rite-diagram';
import {
  CollapsibleSection as ReferenceSection,
  ReferenceNavProvider,
  RulesFloatingButtons,
  RulesIndexPanel,
  SearchSummary,
  useReferenceNav,
  type ReferenceTabs,
} from './rules-navigation';
import {
  CURSES,
  HOF_ROLES,
  catalogScript,
  maxPlayers,
  type RoleDef,
  type RoleScript,
} from '@/lib/game/types';
import { GLOSSARY } from '@/lib/game/glossary';
import { roleTips } from '@/lib/game/role-tips';
import {
  HOW_TO_PLAY,
  REFERENCE_TABS,
  SCRIPT_RULES,
  SECTION_IDS,
  curseAnchor,
  nightOrder,
  referenceRoles,
  referenceTeams,
  riteGuideAnchor,
  riteGuides as guidesFor,
  roleCounts,
  scriptSectionIds,
  teamAnchor,
  usingFearville,
  versionSummary,
  type ReferenceScript,
  type RuleArticle,
} from '@/lib/game/rules-reference';

/** Marks a role dealt only in a script's Plus version. */
export function PlusBadge() {
  return <span className="plus-badge">Plus</span>;
}

function RuleCard({ rule }: { rule: RuleArticle }) {
  const nav = useReferenceNav();
  return (
    <article id={rule.id} hidden={!nav.shows(rule.id)}>
      <h3>{rule.title}</h3>
      <p>{rule.glossary ? <GlossaryText text={rule.body} /> : rule.body}</p>
    </article>
  );
}

function RoleCard({
  r,
  script,
  strength,
}: {
  r: RoleDef;
  script: string;
  strength: boolean;
}) {
  const nav = useReferenceNav();
  return (
    <article
      id={`role-${r.id}`}
      className={r.plus ? 'is-plus' : undefined}
      hidden={!nav.shows(`role-${r.id}`)}
    >
      <h4>
        <RoleIcon role={r.id} /> <RoleName id={r.id} fallback={r.name} />
        {r.plus && <PlusBadge />}
      </h4>
      {strength && <RoleStrength id={r.id} script={script as RoleScript} />}
      <p>
        <RoleAbility id={r.id} fallback={r.description} />
      </p>
    </article>
  );
}

function TeamCards({
  script,
  team,
  strength = false,
}: {
  script: string;
  team: string;
  strength?: boolean;
}) {
  return (
    <div className="reference-role-grid">
      {referenceRoles(script)
        .filter((r) => r.team === team)
        .map((r) => (
          <RoleCard key={r.id} r={r} script={script} strength={strength} />
        ))}
    </div>
  );
}

/**
 * Every role of a script, both versions, by team, with Plus-only roles
 * badged. A plain list for pages outside the rules reference.
 */
export function RoleTeams({ script }: { script: RoleScript }) {
  return (
    <>
      {referenceTeams(script).map((team) => (
        <section
          id={teamAnchor(script, team.id)}
          key={team.id}
          className="reference-section"
        >
          <h3>
            {team.name} · {team.alignment}
          </h3>
          <p className="muted">{team.description}</p>
          <TeamCards script={script} team={team.id} />
        </section>
      ))}
    </>
  );
}

// The one line that says which player counts Standard and Plus cover.
function VersionSummary({ script }: { script: ReferenceScript }) {
  const v = versionSummary(script);
  return (
    <p className="reference-intro">
      All {v.roles} roles. Standard is for {v.standardRange} players and uses{' '}
      {v.standardRoles} of them; Plus is for {v.plusRange} players and adds the{' '}
      {v.plusRoles} marked <PlusBadge />, so moving up never changes a role you
      know.
      {script === 'holyMoonStars' &&
        ' There are no Fools and no Travelers: curses take the Fools’ place.'}
    </p>
  );
}

const CURSE_INTRO: Record<ReferenceScript, string> = {
  horrors:
    'There is no Fools team. Instead, the Storyteller places a curse on some Villagers at setup: the number is in the role counts. Each Villager carries at most one curse and keeps their role, team and win condition. Only the Storyteller ever sees a hidden curse; a player is told when they carry a shown curse. In Plus, the Hexer can place a curse on an uncursed Villager during play and the Exorcist can lift one.',
  holyMoonStars:
    'The Storyteller places curses on some Villagers at setup: the number is in the role counts. Each Villager carries at most one curse and keeps their role, team and win condition. Only the Storyteller ever sees a hidden curse; a player is told when they carry a shown curse.',
};

function RoleCounts({ script }: { script: ReferenceScript }) {
  const { columns, rows } = roleCounts(script);
  const standard = script === 'horrors' ? 'horrors' : 'holyMoonStars';
  // Roles held back at smaller tables, from the role list.
  const minimums = referenceRoles(script)
    .filter((r) => r.minPlayers)
    .map((r) => `${r.name} ${r.minPlayers}+`)
    .join(', ');
  return (
    <>
      <p className="muted">
        Cursed Villagers are counted among the Villagers. Rows above{' '}
        {maxPlayers(standard)} are Plus only.
        {minimums &&
          ` Some roles are only dealt at larger tables: ${minimums}.`}
      </p>
      {/* Six columns don't fit a phone: the table scrolls sideways inside
          a focusable region, never the page. */}
      <section
        className="statistics-table-wrap"
        aria-label="Team counts by number of players"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <table className="statistics-table">
          <thead>
            <tr>
              <th scope="col">Players</th>
              {columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.players}>
                <th scope="row">{row.players}</th>
                {row.counts.map((n, i) => (
                  <td key={columns[i]}>{n}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

// Role tips, by team, for Horrors of Fearville.
function RoleTips() {
  const nav = useReferenceNav();
  const curses = CURSES.filter((c) => !c.hidden);
  return (
    <>
      <p className="muted">
        Ideas for playing each character. Your private Game flow shows only the
        tips for the character you believe you are.
      </p>
      {referenceTeams('horrors').map((team) => (
        <div
          key={team.id}
          className="role-tips-group"
          hidden={
            !HOF_ROLES.some(
              (r) => r.team === team.id && nav.shows(`tips-${r.id}`),
            )
          }
        >
          <h3>{team.name}</h3>
          <div className="reference-role-grid">
            {HOF_ROLES.filter((r) => r.team === team.id).map((r) => (
              <article
                key={r.id}
                id={`tips-${r.id}`}
                className={r.plus ? 'is-plus' : undefined}
                hidden={!nav.shows(`tips-${r.id}`)}
              >
                <h4>
                  {r.name}
                  {r.plus && <PlusBadge />}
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
      <div
        className="role-tips-group"
        hidden={!curses.some((c) => nav.shows(`tips-${c.id}`))}
      >
        <h3>Curses</h3>
        <div className="reference-role-grid">
          {curses.map((c) => (
            <article
              key={c.id}
              id={`tips-${c.id}`}
              hidden={!nav.shows(`tips-${c.id}`)}
            >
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
    </>
  );
}

// One script's part of the reference: its rules, night order, roles by team,
// curses, role counts and, for Horrors of Fearville, role tips.
function ScriptReference({
  script,
  strength,
}: {
  script: ReferenceScript;
  strength: boolean;
}) {
  const nav = useReferenceNav();
  const ids = scriptSectionIds(script);
  const order = nightOrder(script);
  return (
    <>
      <VersionSummary script={script} />
      <ReferenceSection id={ids.rules} title="Script rules">
        <div className="rules-grid">
          {SCRIPT_RULES[script].map((rule) => (
            <RuleCard key={rule.id} rule={rule} />
          ))}
        </div>
      </ReferenceSection>
      <ReferenceSection id={ids.nightOrder} title="Night order">
        <div className="rules-grid">
          <article
            id={`${ids.nightOrder}-first`}
            hidden={!nav.shows(`${ids.nightOrder}-first`)}
          >
            <h3>First night</h3>
            <ol>
              {order.first.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </article>
          <article
            id={`${ids.nightOrder}-other`}
            hidden={!nav.shows(`${ids.nightOrder}-other`)}
          >
            <h3>Other nights</h3>
            <ol>
              {order.other.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {script === 'holyMoonStars' && (
              <p className="muted">
                A Fractured player learns tonight’s role before every step. A
                dead player reached by the Medium acts in their own slot.
              </p>
            )}
          </article>
        </div>
      </ReferenceSection>
      {referenceTeams(script).map((team) => (
        <ReferenceSection
          key={team.id}
          id={teamAnchor(script, team.id)}
          title={`${team.name} · ${team.alignment}`}
        >
          <p className="muted">{team.description}</p>
          <TeamCards script={script} team={team.id} strength={strength} />
        </ReferenceSection>
      ))}
      <ReferenceSection id={ids.curses} title="Curses">
        <p className="muted">
          <GlossaryText text={CURSE_INTRO[script]} />
        </p>
        <div className="reference-role-grid">
          {CURSES.map((c) => (
            <article
              key={c.id}
              id={curseAnchor(script, c.id)}
              hidden={!nav.shows(curseAnchor(script, c.id))}
            >
              <h4>
                {c.name} · {c.hidden ? 'hidden' : 'shown'}
              </h4>
              {strength && script === 'horrors' && (
                <RoleStrength id={c.id} script="horrors" curse />
              )}
              <p>{c.description}</p>
            </article>
          ))}
        </div>
      </ReferenceSection>
      <ReferenceSection id={ids.counts} title="Role counts">
        <RoleCounts script={script} />
      </ReferenceSection>
      {script === 'horrors' && (
        <ReferenceSection id={SECTION_IDS.roleTips} title="Role tips">
          <RoleTips />
        </ReferenceSection>
      )}
    </>
  );
}

// How to play, the glossary, using the app, and the Night Rite guides:
// the rules every script shares.
function CommonReference({
  script,
  riteGuides,
}: {
  script?: string;
  riteGuides: string[];
}) {
  const nav = useReferenceNav();
  const guides = guidesFor(riteGuides);
  return (
    <>
      <ReferenceSection id={SECTION_IDS.howToPlay} title="How to play">
        <div className="rules-grid">
          {HOW_TO_PLAY.map((rule) => (
            <RuleCard key={rule.id} rule={rule} />
          ))}
        </div>
        <p className="hint">
          Quick reference. Character-specific rulings take precedence.
        </p>
      </ReferenceSection>
      <ReferenceSection id={SECTION_IDS.glossary} title="Glossary">
        <p className="muted">
          Role descriptions use these words with a precise meaning.
        </p>
        <dl className="glossary">
          {GLOSSARY.map((t) => (
            <div
              key={t.id}
              id={`glossary-${t.id}`}
              className="glossary-term"
              hidden={!nav.shows(`glossary-${t.id}`)}
            >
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
      </ReferenceSection>
      <ReferenceSection id={SECTION_IDS.usingFearville} title="Using Fearville">
        <ol className="reference-steps">
          {usingFearville(script).map((step) => (
            <li key={step.id} id={step.id} hidden={!nav.shows(step.id)}>
              <strong>{step.title}</strong> {step.body}
            </li>
          ))}
        </ol>
      </ReferenceSection>
      {guides.length > 0 && (
        <ReferenceSection
          id={SECTION_IDS.nightRite}
          title={guides.length === 1 ? 'Your vigil’s puzzle' : 'Puzzle guides'}
        >
          <RiteGuides
            patterns={riteGuides}
            anchor={riteGuideAnchor}
            shows={nav.shows}
          />
        </ReferenceSection>
      )}
    </>
  );
}

// Shared public reference: never accepts a game state or exposes assigned
// roles. Inside a game it shows the shared rules and that game's script; the
// public page shows one tab at a time: the shared rules or one script.
export function RulesReference({
  script,
  common = true,
  riteGuides = [],
  strength = false,
  tabs,
}: {
  script?: RoleScript;
  // Include the rules every script shares (How to play, Glossary, Using
  // Fearville and the Night Rite guides).
  common?: boolean;
  // Show role and curse strength. Pass only for the Storyteller of
  // a game; the public reference and players never get it.
  strength?: boolean;
  // Night Rite patterns whose guides to include (see RiteGuides).
  riteGuides?: string[];
  // The public page's tabs: the shared rules, then one per script.
  tabs?: ReferenceTabs;
}) {
  const catalog = script ? catalogScript(script) : undefined;
  const root = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  return (
    <ReferenceNavProvider
      view={{ common, script: catalog, riteGuides }}
      tabs={tabs}
      root={root}
      end={end}
    >
      <div className="rules-reference" ref={root}>
        <div className="rules-layout">
          <div className="rules-main">
            {tabs && (
              <fieldset className="script-tabs" aria-label="Rules and scripts">
                {REFERENCE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={tabs.active === tab.id ? 'primary' : 'secondary'}
                    aria-pressed={tabs.active === tab.id}
                    onClick={() => tabs.onSelect(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </fieldset>
            )}
            <SearchSummary />
            {common && (
              <CommonReference script={script} riteGuides={riteGuides} />
            )}
            {catalog && (
              <ScriptReference
                script={catalog}
                strength={strength && !!script}
              />
            )}
            <RulesFloatingButtons />
            <div className="rules-end" ref={end} />
          </div>
          <RulesIndexPanel />
        </div>
      </div>
    </ReferenceNavProvider>
  );
}
