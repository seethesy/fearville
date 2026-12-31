'use client';
import { useContext } from 'react';
import { ChevronRight } from 'lucide-react';
import { UiText, useTextEditor } from '@/components/ui-text';
import AppLink from './app-link';
import { SOON_SIGN, SoonRoles } from './coming-soon';
import { GlossaryExamples } from './glossary-text';
import { RulesFrame, type RulesFrameProps } from './rules-frame';
import { RulesRoles } from './rules-roles';
import { useLiveText } from './text-context';
import { RiteGuide } from './tutorials/rite-diagram';
import { RulesCard, RulesPart, useReferenceNav } from './rules-navigation';
import { ADVANCED_PATH, advancedSections } from '@/lib/game/advanced-rules';
import { GLOSSARY } from '@/lib/game/glossary';
import {
  ADVANCED_RULES,
  REFERENCE_SCRIPTS,
  SECTION_IDS,
  guidesOf,
  howToPlay,
  referenceSections,
  riteGuideAnchor,
  sectionOf,
  type ReferenceScript,
} from '@/lib/game/rules-reference';
import { goTo, keepAddress } from '@/lib/page-change';

const TEAM_COLORS: Record<string, string> = {
  'Villagers of Fearville': 'var(--good)',
  Haunts: 'var(--fire)',
  Horrors: 'var(--evil)',
  Travelers: 'var(--traveler)',
};
const teamNames = new RegExp(`(${Object.keys(TEAM_COLORS).join('|')})`, 'g');

function SharedReference({
  script,
  riteGuides,
}: {
  script: ReferenceScript;
  riteGuides: string[];
}) {
  const examples = useContext(GlossaryExamples);
  const live = useLiveText();
  const { edit } = useTextEditor();
  const guides = guidesOf(riteGuides);
  return (
    <>
      <RulesCard id={SECTION_IDS.howToPlay} title="How to Play">
        {howToPlay(script).map(({ id, title, body }) => (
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

/** The row that leads to Advanced Rules: a link outside a table, and at a table
 * a button that opens the page in the Rules tab. */
function AdvancedRow({ onOpen }: { onOpen?: () => void }) {
  const nav = useReferenceNav();
  const id = SECTION_IDS.advanced;
  const inside = (
    <>
      <span>{ADVANCED_RULES}</span>
      <ChevronRight aria-hidden />
    </>
  );
  return (
    <div
      id={id}
      className="rules-card rules-row frame-quiet"
      hidden={!nav.sectionShown(id)}
    >
      <h2>
        {onOpen ? (
          <button type="button" onClick={onOpen}>
            {inside}
          </button>
        ) : (
          <AppLink href={ADVANCED_PATH}>{inside}</AppLink>
        )}
      </h2>
    </div>
  );
}

/** Whether Advanced Rules has this anchor. */
const onAdvancedPage = (anchor: string, includePlus: boolean) =>
  REFERENCE_SCRIPTS.some(({ id: script }) =>
    sectionOf(advancedSections({ script, includePlus }), anchor),
  );

/**
 * The rules reference, on the public Rules page and in a table's Rules tab:
 * the rules every script shares, the way to Advanced Rules and the chosen
 * script's roles and curses. A third sign shows the script that is on its way.
 */
export function RulesReference({
  riteGuides = [],
  strength = false,
  onAdvanced,
  ...frame
}: RulesFrameProps & {
  /** Show role and curse strength. Pass only for the Storyteller of
   * a game; the public reference and players never get it. */
  strength?: boolean;
  /** Night Rite patterns whose guides to include. */
  riteGuides?: string[];
  /** At a table: opens Advanced Rules there, on this entry of it. */
  onAdvanced?: (anchor?: string) => void;
}) {
  /** Follow an anchor that Advanced Rules has. */
  const goOn = (anchor: string, includePlus: boolean) => {
    const entry = anchor === SECTION_IDS.advanced ? undefined : anchor;
    if (entry && !onAdvancedPage(entry, includePlus)) return;
    // The way back must not lead straight on again.
    if (window.location.hash)
      keepAddress(window.location.pathname + window.location.search);
    if (onAdvanced) onAdvanced(entry);
    else goTo(ADVANCED_PATH + (entry ? `#${entry}` : ''));
  };
  return (
    <RulesFrame
      {...frame}
      sectionsOf={(view, text) =>
        referenceSections({ ...view, riteGuides }, text)
      }
      onElsewhere={goOn}
      soonSign={SOON_SIGN}
    >
      {(script, { soon }) => (
        <>
          <SharedReference {...{ script, riteGuides }} />
          <AdvancedRow onOpen={onAdvanced && (() => onAdvanced())} />
          {soon && <SoonRoles />}
          <RulesRoles
            script={script}
            strength={strength && !soon}
            filter={!soon}
          />
        </>
      )}
    </RulesFrame>
  );
}
