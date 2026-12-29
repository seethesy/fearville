'use client';
import { GlossaryExamples } from './glossary-text';
import { useRef, useState, useContext } from 'react';
import { UiText, useTextEditor } from '@/components/ui-text';
import { useRemoteSwitches } from './remote-switches';
import { RulesRoles } from './rules-roles';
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
} from './rules-navigation';
import { catalogScript, isPlusScript, type RoleScript } from '@/lib/game/types';
import { publicEnabled } from '@/lib/flags/catalog';
import { GLOSSARY } from '@/lib/game/glossary';
import {
  HOW_TO_PLAY,
  READ_ALOUD,
  READ_ALOUD_TITLE,
  readAloudId,
  SECTION_IDS,
  guidesOf,
  riteGuideAnchor,
  type ReferenceScript,
} from '@/lib/game/rules-reference';

const TEAM_COLORS: Record<string, string> = {
  'Villagers of Fearville': 'var(--good)',
  Haunts: 'var(--fire)',
  Horrors: 'var(--evil)',
  Travelers: 'var(--traveler)',
};
const teamNames = new RegExp(`(${Object.keys(TEAM_COLORS).join('|')})`, 'g');

function SharedReference({ riteGuides }: { riteGuides: string[] }) {
  const examples = useContext(GlossaryExamples);
  const live = useLiveText();
  const { edit } = useTextEditor();
  const guides = guidesOf(riteGuides);
  return (
    <>
      <RulesCard id={SECTION_IDS.howToPlay} title="How to Play">
        {HOW_TO_PLAY.map(({ id, title, body }) => (
          <RulesPart key={id} id={id} title={title}>
            <p>
              {body.split(teamNames).map((part) =>
                TEAM_COLORS[part] ? (
                  <strong key={part} style={{ color: TEAM_COLORS[part] }}>
                    {part}
                  </strong>
                ) : (
                  part
                ),
              )}
            </p>
          </RulesPart>
        ))}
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
            {examples && t.example && (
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
  openOn,
}: {
  /** The reference starts on the table’s script. */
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
  /** The anchor of the entry to start on, such as a player's own role. */
  openOn?: string;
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
  const includePlus = !table || isPlusScript(table);
  return (
    <GlossaryExamples.Provider value={includePlus}>
      <ReferenceNavProvider
        key={table}
        includePlus={includePlus}
        script={script}
        scripts={signs}
        onScript={choose}
        riteGuides={riteGuides}
        openOn={openOn}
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
              <SharedReference riteGuides={riteGuides} />
              <RulesRoles script={script} strength={strength} />
              <RulesCard id={readAloudId(script)} title={READ_ALOUD_TITLE}>
                {READ_ALOUD[script].map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </RulesCard>
              <RulesFloatingButtons />
              <div className="rules-end" ref={end} />
            </div>
            <RulesIndexPanel />
          </div>
        </div>
      </ReferenceNavProvider>
    </GlossaryExamples.Provider>
  );
}
