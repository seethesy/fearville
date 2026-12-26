'use client';
import { useRef, useState } from 'react';
import { UiText, useTextEditor } from '@/components/ui-text';
import { RoleAbility, RoleName } from '@/components/role-text';
import { GlossaryText } from '@/components/glossary-text';
import { CurseIcon, RoleIcon } from './role-icon';
import { RoleStrength } from './strength-pips';
import { useRemoteSwitches } from './remote-switches';
import { ShopSigns, scriptSigns } from './shop-signs';
import { useLiveText } from './text-context';
import { RiteGuide } from './tutorials/rite-diagram';
import {
  ReferenceNavProvider,
  RulesCard,
  RulesFind,
  RulesFloatingButtons,
  RulesIndexPanel,
  RulesPart,
  useReferenceNav,
} from './rules-navigation';
import {
  CURSES,
  HOF_ROLES,
  catalogScript,
  maxPlayers,
  type RoleDef,
  type RoleScript,
} from '@/lib/game/types';
import { publicEnabled } from '@/lib/flags/catalog';
import { GLOSSARY } from '@/lib/game/glossary';
import { roleTips } from '@/lib/game/role-tips';
import {
  HOW_TO_PLAY,
  SCRIPT_RULES,
  SECTION_IDS,
  curseAnchor,
  guidesOf,
  nightOrder,
  referenceRoles,
  referenceTeams,
  riteGuideAnchor,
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

/** Rules, one part each. */
function RuleParts({ rules }: { rules: RuleArticle[] }) {
  return rules.map((rule) => (
    <RulesPart key={rule.id} id={rule.id} title={rule.title.replace(/\.$/, '')}>
      <p>{rule.glossary ? <GlossaryText text={rule.body} /> : rule.body}</p>
    </RulesPart>
  ));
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
        <RoleIcon role={r.id} tone="team" />{' '}
        <RoleName id={r.id} fallback={r.name} />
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
        Ideas for playing each character. Your private Game tab shows only the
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

// One script's part of the reference: its roles by team, curses, rules, night
// order, role counts and, for Horrors of Fearville, role tips.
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
      {referenceTeams(script).map((team) => (
        <RulesCard
          key={team.id}
          id={teamAnchor(script, team.id)}
          title={`${team.name} · ${team.alignment}`}
        >
          <p className="muted">{team.description}</p>
          <TeamCards script={script} team={team.id} strength={strength} />
        </RulesCard>
      ))}
      <RulesCard id={ids.curses} title="Curses">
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
                <CurseIcon curse={c.id} tone="team" /> {c.name} ·{' '}
                {c.hidden ? 'hidden' : 'shown'}
              </h4>
              {strength && <RoleStrength id={c.id} script={script} curse />}
              <p>{c.description}</p>
            </article>
          ))}
        </div>
      </RulesCard>
      <RulesCard id={ids.rules} title="Script rules">
        <RuleParts rules={SCRIPT_RULES[script]} />
      </RulesCard>
      <RulesCard id={ids.nightOrder} title="Night order">
        <RulesPart id={`${ids.nightOrder}-first`} title="First night">
          <NightSteps steps={order.first} />
        </RulesPart>
        <RulesPart id={`${ids.nightOrder}-other`} title="Other nights">
          <NightSteps steps={order.other} />
          {script === 'holyMoonStars' && (
            <p className="muted">
              A Fractured player learns tonight’s role before every step. A dead
              player reached by the Medium acts in their own slot.
            </p>
          )}
        </RulesPart>
      </RulesCard>
      <RulesCard id={ids.counts} title="Role counts">
        <RoleCounts script={script} />
      </RulesCard>
      {script === 'horrors' && (
        <RulesCard id={SECTION_IDS.roleTips} title="Role tips">
          <RoleTips />
        </RulesCard>
      )}
    </>
  );
}

const NightSteps = ({ steps }: { steps: string[] }) => (
  <ol>
    {steps.map((step) => (
      <li key={step}>{step}</li>
    ))}
  </ol>
);

// The rules every script shares: How to Play, using the app, the glossary and
// the Night Rite guides, one card each.
function SharedReference({
  table,
  riteGuides,
}: {
  table?: RoleScript;
  riteGuides: string[];
}) {
  const live = useLiveText();
  const { edit } = useTextEditor();
  const guides = guidesOf(riteGuides);
  return (
    <>
      <RulesCard id={SECTION_IDS.howToPlay} title="How to Play">
        <RuleParts rules={HOW_TO_PLAY} />
        <p className="hint">
          Quick reference. Character-specific rulings take precedence.
        </p>
      </RulesCard>
      <RulesCard id={SECTION_IDS.usingFearville} title="Using Fearville">
        <RuleParts rules={usingFearville(table)} />
      </RulesCard>
      <RulesCard id={SECTION_IDS.glossary} title="Glossary">
        <p className="muted">
          Role descriptions use these words with a precise meaning.
        </p>
        {GLOSSARY.map((t) => (
          <RulesPart
            key={t.id}
            id={`glossary-${t.id}`}
            title={live(`glossary.${t.id}.term`, t.term)}
          >
            {edit && <UiText id={`glossary.${t.id}.term`} />}
            <p>
              <UiText id={`glossary.${t.id}.definition`} inline />
            </p>
            {t.example && (
              <p className="glossary-example">
                Example: <UiText id={`glossary.${t.id}.example`} inline />
              </p>
            )}
          </RulesPart>
        ))}
      </RulesCard>
      {guides.length > 0 && (
        <RulesCard
          id={SECTION_IDS.nightRite}
          title={guides.length === 1 ? 'Your vigil’s puzzle' : 'Puzzle guides'}
        >
          {guides.map(({ pattern, guide }) => (
            <RulesPart
              key={pattern}
              id={riteGuideAnchor(pattern)}
              title={guide.title}
            >
              <RiteGuide guide={guide} />
            </RulesPart>
          ))}
        </RulesCard>
      )}
    </>
  );
}

/** The script the reference shows: the viewer's pick, else the one it starts
 * on. A table that changes its script starts over on the new one. */
function useShownScript(table: string | undefined, start: ReferenceScript) {
  const [pick, setPick] = useState<{
    table?: string;
    script: ReferenceScript;
  }>();
  const script = pick && pick.table === table ? pick.script : start;
  return [
    script,
    (next: ReferenceScript) => setPick({ table, script: next }),
  ] as const;
}

/**
 * The rules reference, on the public Rules page and in a table's Rules tab:
 * the shop signs that choose a script, a search, the rules every script shares
 * and the chosen script's own. It never takes a game's state and never shows
 * an assigned role.
 */
export function RulesReference({
  table,
  start = 'horrors',
  onScript,
  riteGuides = [],
  strength = false,
}: {
  /** A table's script. The reference starts on it, and its player count goes
   * into Using Fearville. */
  table?: RoleScript;
  /** Outside a table: the script to start on, if the app offers it. */
  start?: ReferenceScript;
  /** Called with each script the viewer goes to. */
  onScript?: (script: ReferenceScript) => void;
  /** Show role and curse strength. Pass only for the Storyteller of
   * a game; the public reference and players never get it. */
  strength?: boolean;
  /** Night Rite patterns whose guides to include. */
  riteGuides?: string[];
}) {
  const switches = useRemoteSwitches();
  const offered = (id: string) => publicEnabled(switches, `script.${id}`);
  const open = scriptSigns(offered).map(({ id }) => id as ReferenceScript);
  const [script, setScript] = useShownScript(
    table,
    table
      ? catalogScript(table)
      : open.includes(start)
        ? start
        : (open[0] ?? start),
  );
  // The script in view always has its sign: a table's own script, or one a
  // link points into, may no longer be on offer.
  const signs = scriptSigns((id) => offered(id) || id === script);
  const choose = (next: ReferenceScript) => {
    setScript(next);
    onScript?.(next);
  };
  const root = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  return (
    <ReferenceNavProvider
      script={script}
      scripts={signs}
      onScript={choose}
      riteGuides={riteGuides}
      root={root}
      end={end}
    >
      <div className="rules-reference" ref={root}>
        <ShopSigns
          label="Script"
          signs={signs}
          value={script}
          onChange={(id) => choose(id as ReferenceScript)}
        />
        <div className="rules-layout">
          <div className="rules-main">
            <RulesFind />
            <SharedReference table={table} riteGuides={riteGuides} />
            <ScriptReference script={script} strength={strength} />
            <RulesFloatingButtons />
            <div className="rules-end" ref={end} />
          </div>
          <RulesIndexPanel />
        </div>
      </div>
    </ReferenceNavProvider>
  );
}
