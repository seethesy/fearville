'use client';
// A message the game wrote, laid out as a card inside its scrap of paper:
// roles with their icon and ability, players with their picture, the answer
// in large type and the terms its ability uses. What goes in it is decided
// where the message is written (lib/game/message-card.ts).
import { GlossaryText, DefinitionTerm } from '@/components/glossary-text';
import { PlayerAvatar } from '@/components/player-avatar';
import { curseWord } from '@/components/curse-mark';
import { CurseIcon, RoleIcon } from '@/components/role-icon';
import { RoleAbility, RoleName } from '@/components/role-text';
import { teamName } from '@/components/bubble-picker-model';
import { useLiveText } from '@/components/text-context';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { glossaryTerm } from '@/lib/game/glossary';
import { listed } from '@/lib/game/listed';
import {
  curseDef,
  role,
  type CardPart,
  type CardPlayer,
  type MessageCard,
} from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

type Seats = GameView['players'];
type Part<K extends CardPart['kind']> = Extract<CardPart, { kind: K }>;
const SIDES = { good: 'Good', evil: 'Evil', neutral: 'Neutral' };

export function MessageCardBody({
  card,
  players,
}: {
  card: MessageCard;
  /** The table's players, for the pictures of those it names. */
  players: Seats;
}) {
  return (
    <div className="note-card">
      {card.parts.map((part, i) => (
        // A card never changes, so its parts keep their places.
        // oxlint-disable-next-line react/no-array-index-key
        <CardPartView key={i} part={part} players={players} />
      ))}
      {card.hints && (
        <ul className="note-hints" aria-label="What the words mean">
          {card.hints.map((id) => (
            <li key={id}>
              <DefinitionTerm termId={id} text={glossaryTerm(id)?.term ?? id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CardPartView({ part, players }: { part: CardPart; players: Seats }) {
  switch (part.kind) {
    case 'text':
      return (
        <p>
          <GlossaryText text={part.text} />
        </p>
      );
    case 'role':
      return <RoleTold part={part} />;
    case 'curse':
      return <CurseTold part={part} />;
    case 'players':
      return (
        <>
          {part.label && <p>{part.label}</p>}
          <PlayerChips named={part.players} players={players} />
        </>
      );
    case 'roles':
      return (
        <>
          {part.label && (
            <p>
              <GlossaryText text={part.label} />
            </p>
          )}
          <RoleChips roles={part.roles} />
        </>
      );
    case 'answer':
      return <Answer part={part} players={players} />;
    case 'visits':
      return <Visits part={part} />;
  }
}

/** What the reader is told: players and roles as themselves, else words. */
function Answer({ part, players }: { part: Part<'answer'>; players: Seats }) {
  return (
    <div className="note-answer">
      {part.label && <p>{part.label}</p>}
      {part.players ? (
        <PlayerChips named={part.players} players={players} />
      ) : part.roles ? (
        <RoleChips roles={part.roles} />
      ) : (
        <p className="note-told">{part.text}</p>
      )}
    </div>
  );
}

/** Who visited whom, a line for each visitor, so that a full table's night
 * still reads at a glance. */
const Visits = ({ part }: { part: Part<'visits'> }) => (
  <>
    {part.visits.length > 0 && (
      <ul className="note-visits">
        {part.visits.map(({ from, to }) => (
          <li key={from}>
            <b>{from}</b>
            <span>
              <span className="sr-only">visited </span>
              {listed(to)}
            </span>
          </li>
        ))}
      </ul>
    )}
    {part.nobody.length > 0 && (
      <p>
        <b>Visited nobody:</b> {part.nobody.join(', ')}
      </p>
    )}
  </>
);

function PlayerChips({
  named,
  players,
}: {
  named: CardPlayer[];
  players: Seats;
}) {
  return (
    <ul className="note-chips">
      {named.map((p) => (
        <li key={p.id}>
          <span className="note-chip">
            <PlayerAvatar
              avatar={players.find((q) => q.id === p.id)?.avatar}
              backdrop={players.find((q) => q.id === p.id)?.backdrop}
              id={p.id}
            />
            <span>{p.name}</span>
          </span>
          {p.role && <RoleChip id={p.role} />}
        </li>
      ))}
    </ul>
  );
}

const RoleChips = ({ roles }: { roles: string[] }) => (
  <ul className="note-chips">
    {roles.map((id) => (
      <li key={id}>
        <RoleChip id={id} />
      </li>
    ))}
  </ul>
);

/** A role that opens its ability. */
function RoleChip({ id }: { id: string }) {
  const live = useLiveText();
  const r = role(id);
  if (!r) return <span className="note-chip">{id}</span>;
  const name = live(`role.${id}.name`, r.name);
  return (
    <Popover>
      <PopoverTrigger type="button" className="note-chip">
        <RoleIcon role={id} />
        <span>{name}</span>
      </PopoverTrigger>
      <PopoverContent className="glossary-bubble" sideOffset={8}>
        <PopoverTitle>{name}</PopoverTitle>
        {/* Plain words: a popover never opens another one. */}
        <PopoverDescription>
          {live(`role.${id}.ability`, r.description)}
        </PopoverDescription>
      </PopoverContent>
    </Popover>
  );
}

function RoleTold({ part }: { part: Part<'role'> }) {
  const r = role(part.role);
  if (!r) return null;
  return (
    <div className="note-role">
      <span className="note-ring">
        <RoleIcon role={r.id} />
      </span>
      <div>
        <b>
          <RoleName id={r.id} fallback={r.name} />
        </b>
        {part.side && (
          <small>
            {teamName(r.team)} · {SIDES[part.side]}
          </small>
        )}
      </div>
      <p>
        <RoleAbility id={r.id} fallback={r.description} />
      </p>
    </div>
  );
}

function CurseTold({ part }: { part: Part<'curse'> }) {
  const curse = curseDef(part.curse);
  if (!curse) return null;
  return (
    <div className="note-role">
      <span className="note-ring">
        <CurseIcon curse={curse.id} />
      </span>
      <div>
        <b>{curse.name}</b>
        <small>
          <span className="sr-only">{curseWord(curse)} </span>
          Curse{part.side && ` · You are ${SIDES[part.side]}`}
        </small>
      </div>
      <p>
        <GlossaryText text={curse.description} />
      </p>
    </div>
  );
}
