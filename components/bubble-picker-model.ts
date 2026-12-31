// The bubble picker's pure logic (no React), so it can be unit
// tested. components/bubble-picker.tsx renders it.
//
// A `select` Field from the server renders as bubbles with no per-form code.
// The picker works out what the options are from their values:
//   - player: every non-empty value is a player at the table. Inline pill
//     bubbles named by the player's name.
//   - role: every non-empty value is a role (or curse) id. A button opens a
//     popover with the roles grouped by team (Villagers, Fools, Travelers,
//     Haunts, Horrors, curses).
//   - plain: anything else (scripts, seats, "Everyone"…, and the
//     settings lists). Inline bubbles with the option's label.
// An empty value is the "None" bubble. `values` checks several
// bubbles at once (a multi-pick, such as a night choice of two players).
//
// Team colours are for the Storyteller only. A player's bubble takes the team
// of the role that player holds, which only the Storyteller's view carries,
// so `storyteller: false` (neutral mode, for player-facing pickers) never
// reads a player's role: every bubble is one neutral colour.
import { CURSES, curseDef, role, type Team } from '../lib/game/types/roles.ts';
import { TEAM_NAMES, TEAM_ORDER } from '../lib/game/types/setup.ts';
import type { Option } from '../lib/game/types/state.ts';
import { inRoleOrder, roleCategory } from '../lib/game/role-order.ts';
import { choosable } from '../lib/game/eligibility.ts';

/** Bubble colour: `.alignment-tag` palette, or one neutral colour. */
export type Tone = 'good' | 'traveler' | 'evil' | 'curse' | 'neutral';
export type PickKind = 'player' | 'role' | 'plain';
/** What the picker may know about a seat. `role` only in Storyteller views. */
export type BubblePlayer = {
  id: string;
  name: string;
  role?: string;
  /** The viewer's own note on the seat (their guess, or a Haunt the
   * Horror knows), shown as the small second line. Never colours the bubble. */
  note?: string;
};

export type Bubble = {
  value: string;
  /** Accessible name: exactly the player's or role's name. */
  name: string;
  /** Small second line: the role a player holds (Storyteller only), or the
   * viewer's own note on the player. */
  sub?: string;
  /** The viewer's own note on the player, for screen readers. */
  note?: string;
  tone: Tone;
  /** The role the card describes (the role itself, or the player's role). */
  roleId?: string;
  /** A curse id, for a curse bubble. */
  curseId?: string;
  /** The role's team, for the card and the screen-reader description. */
  team?: Team;
  checked: boolean;
  /** Not choosable now (ineligible, and not unlocked by the override). */
  blocked: boolean;
  /** Ineligible or note text from the server. */
  reason?: string;
  /** Ineligible by a soft rule that the override unlocks. */
  soft?: boolean;
  /** The empty "None" choice. */
  none: boolean;
};
export type BubbleGroup = { key: string; title: string; bubbles: Bubble[] };
/** A select option; a plain pick may add a small second line. */
export type PickOption = Option & {
  /** A plain bubble's second line, also read as its description. */
  sub?: string;
};

/** Villagers and Fools are Good; Haunts and the Horror are Evil. */
export function toneOf(team: Team | undefined): Tone {
  if (team === 'townsfolk' || team === 'outsider') return 'good';
  if (team === 'traveler') return 'traveler';
  if (team === 'minion' || team === 'demon') return 'evil';
  return 'neutral';
}

const TEAM_ONE: Record<Team, string> = {
  townsfolk: 'Villager',
  outsider: 'Fool',
  traveler: 'Traveler',
  minion: 'Haunt',
  demon: 'Horror',
};
const ALIGNMENT: Record<Tone, string> = {
  good: 'Good',
  traveler: 'Neutral',
  evil: 'Evil',
  curse: 'Curse',
  neutral: '',
};
/** One of a team: "Villager", "Haunt", "Horror", "Traveler". */
export const teamName = (team: Team) => TEAM_ONE[team];
/** "Villager · Good", "Horror · Evil", "Traveler · Neutral". */
export const teamLabel = (team: Team) =>
  `${TEAM_ONE[team]} · ${ALIGNMENT[toneOf(team)]}`;

/** A role's type line: "Villager · Good · Knowledge", and "Traveler · Neutral"
 * for a Traveler, which has no main category. */
export function roleTypeLine(id: string) {
  const team = role(id)?.team;
  if (!team) return '';
  const tone = toneOf(team);
  const side = tone === 'traveler' ? 'Neutral' : ALIGNMENT[tone];
  return [TEAM_ONE[team], side, roleCategory(id)].filter(Boolean).join(' · ');
}

const isCurse = (id: string) => CURSES.some((k) => k.id === id);

/** Player, role or plain, from the option values. */
export function pickKind(
  options: readonly Option[],
  players: readonly BubblePlayer[],
): PickKind {
  const values = options.map((o) => o.value).filter(Boolean);
  if (!values.length) return 'plain';
  if (values.every((v) => players.some((p) => p.id === v))) return 'player';
  if (values.every((v) => !!role(v) || isCurse(v))) return 'role';
  return 'plain';
}

/**
 * The bubbles for a select field, grouped (one untitled group for player and
 * plain picks; one group per team for role picks, "None" first).
 */
export function buildBubbles({
  options,
  value,
  values,
  override = false,
  players,
  storyteller,
  kind = pickKind(options, players),
}: {
  options: readonly PickOption[];
  value: string;
  /** Multi-pick: every checked value (overrides `value`). */
  values?: readonly string[];
  override?: boolean;
  players: readonly BubblePlayer[];
  /** Team colours and roles in cards. False: neutral mode. */
  storyteller: boolean;
  kind?: PickKind;
}): { kind: PickKind; groups: BubbleGroup[] } {
  // A curse may share its id with a role (Drunk). A list of nothing but curses
  // means the curse.
  const cursesOnly = options.every((o) => !o.value || isCurse(o.value));
  const bubble = (o: PickOption): Bubble => {
    const base = {
      value: o.value,
      checked: values ? values.includes(o.value) : o.value === value,
      blocked: !choosable(o, override),
      ...(o.reason ? { reason: o.reason } : {}),
      ...(o.soft ? { soft: true } : {}),
      none: !o.value,
    };
    if (!o.value) return { ...base, name: o.label || 'None', tone: 'neutral' };
    // An option this device cannot place (a player who has just left, a
    // role or curse it does not know) is a neutral bubble with the
    // option's own words, never a crash.
    const unknown: Bubble = {
      ...base,
      name: o.label || o.value,
      tone: 'neutral',
      ...(o.sub ? { sub: o.sub, note: o.sub } : {}),
    };
    if (kind === 'player') {
      const p = players.find((q) => q.id === o.value);
      if (!p) return unknown;
      const held = storyteller && p.role ? role(p.role) : undefined;
      return {
        ...base,
        name: p.name,
        tone: held ? toneOf(held.team) : 'neutral',
        ...(held
          ? { sub: held.name, roleId: held.id, team: held.team }
          : p.note
            ? {
                sub: p.note,
                note: p.note,
              }
            : {}),
      };
    }
    if (kind === 'role') {
      const r = cursesOnly ? undefined : role(o.value);
      if (r)
        return {
          ...base,
          name: r.name,
          tone: storyteller ? toneOf(r.team) : 'neutral',
          roleId: r.id,
          team: r.team,
        };
      const k = CURSES.find((c) => c.id === o.value);
      if (!k) return unknown;
      return {
        ...base,
        name: k.name,
        tone: storyteller ? 'curse' : 'neutral',
        curseId: k.id,
      };
    }
    return unknown;
  };
  const all = options.map(bubble);
  if (kind !== 'role')
    return { kind, groups: [{ key: 'all', title: '', bubbles: all }] };
  const groups: BubbleGroup[] = [];
  const none = all.filter((b) => b.none);
  if (none.length) groups.push({ key: 'none', title: '', bubbles: none });
  for (const team of TEAM_ORDER) {
    const bubbles = inRoleOrder(
      all.filter((b) => !b.none && b.team === team),
      (b) => b.value,
    );
    if (bubbles.length)
      groups.push({ key: team, title: TEAM_NAMES[team], bubbles });
  }
  const curses = all.filter((b) => b.curseId);
  if (curses.length)
    groups.push({
      key: 'curses',
      title: cursesOnly ? '' : 'Curses',
      bubbles: curses,
    });
  // A role or curse this device does not know still gets its bubble.
  const other = all.filter((b) => !b.none && !b.team && !b.curseId);
  if (other.length) groups.push({ key: 'other', title: '', bubbles: other });
  return { kind, groups };
}

/**
 * Arrow-key focus movement across `count` bubbles (wrapping), or null for a
 * key the picker leaves alone. Enter and Space select (native button click).
 */
export function nextIndex(
  count: number,
  current: number,
  key: string,
): number | null {
  if (!count) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown')
    return current < 0 ? 0 : (current + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp')
    return current <= 0 ? count - 1 : current - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** The one Tab stop of a radio group: the checked bubble, else the first. */
export function tabStop(bubbles: readonly Bubble[]): number {
  const checked = bubbles.findIndex((b) => b.checked);
  return checked >= 0 ? checked : 0;
}

/** Screen-reader description: team (Storyteller) and the reason. */
export function describe(b: Bubble, storyteller: boolean): string {
  return [
    b.note ?? '',
    storyteller && b.team ? teamLabel(b.team) : '',
    storyteller && b.curseId
      ? `${curseDef(b.curseId)?.hidden ? 'Hidden' : 'Known'} curse`
      : '',
    b.reason
      ? b.blocked
        ? `Can’t pick: ${b.reason}`
        : b.soft
          ? `Allowed by the override: ${b.reason}`
          : b.reason
      : '',
  ]
    .filter(Boolean)
    .join('. ');
}
