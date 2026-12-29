'use client';
// Every role and curse of a script on the rules reference: a filter by side
// over notched icon tiles, three across, and the popup a tile opens, which
// says everything about its role.
import { useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  entryOf,
  nightPlaces,
  referenceSides,
  referenceTeams,
  rulingsOn,
  type ReferenceScript,
} from '@/lib/game/rules-reference';
import { roleTips } from '@/lib/game/role-tips';
import { teamName, toneOf } from './bubble-picker-model';
import { BubblePicker } from './bubble-picker';
import { curseWord } from './curse-mark';
import { FitName, tileRoom } from './fit-name';
import { GlossaryText } from './glossary-text';
import { CurseIcon, RoleIcon } from './role-icon';
import { RoleAbility, RoleName, useRoleName } from './role-text';
import { useReferenceNav } from './rules-navigation';
import { RoleStrength } from './strength-pips';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { UiText } from './ui-text';

/** Marks a role dealt only in a script's Plus version. */
export function PlusBadge() {
  return <span className="plus-badge">Plus</span>;
}

const CURSE_INTRO: Record<ReferenceScript, string> = {
  horrors:
    'There is no Fools team. Instead, the Storyteller places a curse on some Villagers at setup: the number is in the role counts. Each Villager carries at most one curse and keeps their role, team and win condition. Only the Storyteller ever sees a hidden curse; a player is told when they carry a known curse. In Plus, the Hexer can place a curse on an uncursed Villager during play and the Exorcist can lift one.',
  holyMoonStars:
    'The Storyteller places curses on some Villagers at setup: the number is in the role counts. Each Villager carries at most one curse and keeps their role, team and win condition. Only the Storyteller ever sees a hidden curse; a player is told when they carry a known curse.',
};

/** What a tile and its popup show of one role or curse. */
function look(anchor: string, script: ReferenceScript) {
  const entry = entryOf(anchor);
  if (!entry) return;
  if (entry.curse) {
    const { id, name, hidden, description } = entry.curse;
    return {
      id,
      tone: 'curse',
      name,
      word: name,
      icon: <CurseIcon curse={id} tone="team" />,
      side: 'Curse',
      sideText: `Curse · ${curseWord({ hidden })}`,
      plus: false,
      minPlayers: undefined,
      text: description as ReactNode,
      rulings: rulingsOn(script, name),
      curse: true,
    };
  }
  const { id, name, team, plus, minPlayers, description } = entry.role;
  const alignment = referenceTeams(script).find(
    (t) => t.id === team,
  )?.alignment;
  return {
    id,
    tone: toneOf(team),
    name: <RoleName id={id} fallback={name} />,
    word: name,
    icon: <RoleIcon role={id} tone="team" />,
    side: teamName(team),
    sideText: `${teamName(team)} · ${alignment}`,
    plus: !!plus,
    minPlayers,
    text: (<RoleAbility id={id} fallback={description} />) as ReactNode,
    rulings: rulingsOn(script, name),
    curse: false,
  };
}

/** The name of a role or curse as plain words, as the page shows it. */
function useWordOf() {
  const nameOf = useRoleName();
  return ({ id, word, curse }: { id: string; word: string; curse: boolean }) =>
    curse ? word : nameOf(id, word);
}

function RoleTile({
  anchor,
  script,
}: {
  anchor: string;
  script: ReferenceScript;
}) {
  const nav = useReferenceNav();
  const wordOf = useWordOf();
  const shown = look(anchor, script);
  if (!shown) return null;
  return (
    <button
      type="button"
      id={anchor}
      className="role-tile fit-box notched"
      data-team={shown.tone}
      aria-haspopup="dialog"
      hidden={!nav.shows(anchor)}
      onClick={() => nav.openEntry(anchor)}
    >
      {shown.icon}
      <FitName name={wordOf(shown)} className="role-tile-name">
        {shown.name}
      </FitName>
      <span className="sr-only">({shown.side})</span>
      {shown.plus && <PlusBadge />}
    </button>
  );
}

/** Previous and next go round the tiles in view. */
function EntrySteps({
  anchor,
  onStep,
}: {
  anchor: string;
  onStep: () => void;
}) {
  const nav = useReferenceNav();
  const at = nav.entries.indexOf(anchor);
  const count = nav.entries.length;
  if (at < 0 || count < 2) return null;
  const step = (by: number) => () => {
    nav.openEntry(nav.entries[(at + by + count) % count]);
    onStep();
  };
  return (
    <nav className="role-entry-steps" aria-label="Roles and curses">
      <button
        type="button"
        className="secondary"
        aria-label="Previous"
        onClick={step(-1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <span aria-live="polite">
        {at + 1} of {count}
      </span>
      <button
        type="button"
        className="secondary"
        aria-label="Next"
        onClick={step(1)}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </nav>
  );
}

function EntryBody({
  anchor,
  script,
  strength,
}: {
  anchor: string;
  script: ReferenceScript;
  strength: boolean;
}) {
  const shown = look(anchor, script);
  if (!shown) return null;
  const { id, curse } = shown;
  const places = nightPlaces(script, id);
  const tips = roleTips(script, id);
  return (
    <>
      <p className="role-entry-text">{shown.text}</p>
      {strength && <RoleStrength id={id} script={script} curse={curse} />}
      {shown.minPlayers && (
        <p>Only dealt at tables of {shown.minPlayers} players or more.</p>
      )}
      <section>
        <h3>Night order</h3>
        {places.length ? (
          <ul>
            {places.map(({ night, step, of, text }) => (
              <li key={night + step}>
                {night}: step {step} of {of}
                {text && `. ${text}`}
              </li>
            ))}
          </ul>
        ) : (
          <p>Not in the night order.</p>
        )}
      </section>
      {shown.rulings.length > 0 && (
        <section>
          <h3>Rulings</h3>
          {shown.rulings.map((rule) => (
            <p key={rule.id}>
              <GlossaryText text={rule.body} />
            </p>
          ))}
        </section>
      )}
      {tips.length > 0 && (
        <section>
          <h3>Tips</h3>
          <ul>
            {tips.map((tip, i) => (
              <li key={tip}>
                <UiText
                  id={`tips.${script}.${id}.${i}`}
                  fallback={tip}
                  inline
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** One role or curse in full. Closing it goes back to its tile. */
function RoleEntry({
  script,
  strength,
}: {
  script: ReferenceScript;
  strength: boolean;
}) {
  const nav = useReferenceNav();
  const popup = useRef<HTMLDivElement>(null);
  const anchor = nav.entry;
  const shown = anchor && look(anchor, script);
  return (
    <Dialog
      open={nav.entryOpen && !!shown}
      onOpenChange={(open) => {
        if (!open) nav.closeEntry();
      }}
    >
      {anchor && shown && (
        <DialogContent
          ref={popup}
          className="role-entry"
          data-team={shown.tone}
          initialFocus={popup}
          finalFocus={() => document.getElementById(anchor)}
        >
          <DialogHeader>
            <span className="role-entry-icon">{shown.icon}</span>
            <DialogTitle>
              {shown.name} {shown.plus && <PlusBadge />}
            </DialogTitle>
            <p className="role-entry-side">{shown.sideText}</p>
          </DialogHeader>
          <EntryBody
            key={anchor}
            anchor={anchor}
            script={script}
            strength={strength}
          />
          <EntrySteps
            anchor={anchor}
            onStep={() => popup.current?.scrollTo(0, 0)}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

/** The wall of tiles: the filter, how many a search leaves, a group for each
 * side and the popup. */
export function RulesRoles({
  script,
  strength,
}: {
  script: ReferenceScript;
  strength: boolean;
}) {
  const nav = useReferenceNav();
  const wordOf = useWordOf();
  const sides = referenceSides(script);
  const left = nav.entries.length;
  const teams = referenceTeams(script);
  return (
    <div
      className="role-wall"
      style={tileRoom(
        nav.sections.flatMap(({ side, items }) =>
          side
            ? items.flatMap(({ id }) => {
                const shown = look(id, script);
                return shown ? [wordOf(shown)] : [];
              })
            : [],
        ),
      )}
    >
      <BubblePicker
        label="Side"
        hideLabel
        kind="plain"
        options={sides.map(({ id, name, count }) => ({
          value: id,
          label: name,
          sub: String(count),
        }))}
        value={nav.side}
        onChange={nav.setSide}
      />
      <p className="role-wall-left" aria-live="polite">
        {nav.search &&
          (left
            ? `${left} of ${sides[0].count} roles and curses left.`
            : 'No role or curse matches here.')}
      </p>
      {nav.sections.map(
        ({ id, title, side, items }) =>
          side && (
            <section
              key={id}
              id={id}
              className="role-wall-side"
              data-team={side === 'curse' ? 'curse' : toneOf(side)}
              aria-labelledby={`${id}-title`}
              hidden={!nav.sectionShown(id)}
            >
              <h2 id={`${id}-title`} tabIndex={-1}>
                {title}
              </h2>
              <p className="muted">
                {side === 'curse' ? (
                  <GlossaryText text={CURSE_INTRO[script]} />
                ) : (
                  teams.find((t) => t.id === side)?.description
                )}
              </p>
              <div className="role-tiles fit-tiles">
                {items.map((item) => (
                  <RoleTile key={item.id} anchor={item.id} script={script} />
                ))}
              </div>
            </section>
          ),
      )}
      <RoleEntry script={script} strength={strength} />
    </div>
  );
}
