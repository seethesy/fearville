'use client';
// Advanced Rules: what to read to new players, the rulings that hold for
// everybody, a card with the exact rules of each role, and the curses. Public
// at /rules/advanced and, at a table, inside its Rules tab.
import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { toneOf } from './bubble-picker-model';
import { GlossaryText } from './glossary-text';
import { RulesFrame, type RulesFrameProps } from './rules-frame';
import {
  OpenButton,
  RulesCard,
  RulesPart,
  useReferenceNav,
} from './rules-navigation';
import { PlusBadge, look } from './rules-roles';
import {
  READ_ALOUD,
  READ_ALOUD_TITLE,
  SHARED_RULINGS,
  SHARED_RULINGS_ID,
  advancedRules,
  advancedSections,
  howItWorks,
  readAloudId,
  type RoleCard,
} from '@/lib/game/advanced-rules';
import {
  ADVANCED_RULES,
  curseAnchor,
  cursesId,
  teamAnchor,
  type ReferenceScript,
} from '@/lib/game/rules-reference';

function Rulings({ lines }: { lines: string[] }) {
  return (
    <ul className="rulings">
      {lines.map((line) => (
        <li key={line}>
          <GlossaryText text={line} />
        </li>
      ))}
    </ul>
  );
}

/** One role or curse: its icon and name, and under them all of its rules. */
function EntryCard({
  anchor,
  children,
}: {
  anchor: string;
  children: ReactNode;
}) {
  const nav = useReferenceNav();
  const shown = look(anchor);
  if (!shown) return null;
  return (
    <article
      id={anchor}
      className="rules-card rules-entry frame-quiet"
      hidden={!nav.shows(anchor)}
    >
      <h3>
        <OpenButton id={anchor}>
          {shown.icon}
          <span className="rules-entry-name">
            {shown.name} {shown.plus && <PlusBadge />}
          </span>
        </OpenButton>
      </h3>
      <div
        id={`${anchor}-body`}
        className="rules-card-body"
        hidden={!nav.isOpen(anchor)}
      >
        {shown.curse && <p className="rules-entry-side">{shown.sideText}</p>}
        <p>{shown.text}</p>
        {children}
      </div>
    </article>
  );
}

function RoleRules({ rules }: Pick<RoleCard, 'rules'>) {
  return (
    <>
      <h4>How it works</h4>
      <dl className="how-it-works">
        {howItWorks(rules).map(({ label, text }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <GlossaryText text={text} />
            </dd>
          </div>
        ))}
      </dl>
      <h4>Rulings</h4>
      <Rulings lines={rules.rulings} />
    </>
  );
}

/** A team, or the curses: a heading over its cards. */
function EntryGroup({
  id,
  title,
  tone,
  children,
}: {
  id: string;
  title: string;
  tone: string;
  children: ReactNode;
}) {
  const nav = useReferenceNav();
  return (
    <section
      id={id}
      className="role-wall-side rules-group"
      data-team={tone}
      aria-labelledby={`${id}-title`}
      hidden={!nav.sectionShown(id)}
    >
      <h2 id={`${id}-title`} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Content({
  script,
  includePlus,
}: {
  script: ReferenceScript;
  includePlus: boolean;
}) {
  const { topics, teams, curses } = advancedRules(script, includePlus);
  return (
    <>
      <RulesCard id={readAloudId(script)} title={READ_ALOUD_TITLE}>
        {READ_ALOUD[script].map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </RulesCard>
      <RulesCard id={SHARED_RULINGS_ID} title={SHARED_RULINGS}>
        {topics.map(({ id, title, rulings }) => (
          <RulesPart key={id} id={id} title={title}>
            <Rulings lines={rulings} />
          </RulesPart>
        ))}
      </RulesCard>
      {teams.map(({ id, name, cards }) => (
        <EntryGroup
          key={id}
          id={teamAnchor(script, id)}
          title={name}
          tone={toneOf(id)}
        >
          {cards.map(({ role, rules }) => (
            <EntryCard key={role.id} anchor={`role-${role.id}`}>
              <RoleRules rules={rules} />
            </EntryCard>
          ))}
        </EntryGroup>
      ))}
      <EntryGroup id={cursesId(script)} title="Curses" tone="curse">
        {curses.map(({ curse, rulings }) => (
          <EntryCard key={curse.id} anchor={curseAnchor(script, curse.id)}>
            <h4>Rulings</h4>
            <Rulings lines={rulings} />
          </EntryCard>
        ))}
      </EntryGroup>
    </>
  );
}

export function AdvancedRules(frame: RulesFrameProps) {
  return (
    <RulesFrame {...frame} sectionsOf={advancedSections}>
      {(script, { includePlus }) => (
        <Content script={script} includePlus={includePlus} />
      )}
    </RulesFrame>
  );
}

/** Advanced Rules inside a table's Rules tab, with the way back to Rules. */
export function AdvancedRulesInTab({
  onClose,
  ...frame
}: RulesFrameProps & { onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const linked = useRef(!!frame.openOn);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    // A link into the page scrolls to its own entry.
    if (!linked.current) window.scrollTo(0, 0);
  }, []);
  return (
    <>
      <div className="advanced-head">
        <button type="button" className="phase-back" onClick={onClose}>
          <ChevronLeft aria-hidden="true" />
          Rules
        </button>
        <h2 ref={title} tabIndex={-1}>
          {ADVANCED_RULES}
        </h2>
      </div>
      <AdvancedRules {...frame} />
    </>
  );
}
