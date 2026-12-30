// The hidden-information checks shared by the fixture sweep
// (hidden-info-leak.test.ts) and the generated games (engine-model.ts):
//   1. Sentinels: no serialized view holds another player's planted secret.
//   2. Perturbation: changing one other player's role (to the opposite
//      alignment) or night-choice target leaves the view unchanged.
// Anything a viewer may legitimately see is listed once, in ALLOWED_REVEALS.
import { view } from '../lib/game/view.ts';
import {
  role,
  scriptRoles,
  type Actor,
  type Game,
  type Player,
} from '../lib/game/types.ts';

/** When the fixtures are looked at. */
export const NOW = 1_800_000_000_000;

export type Secret =
  | 'role' // role, perceived role and the alignment derived from them
  | 'nightChoice'
  | 'notebook'
  | 'message' // private messages and night channels
  | 'introduction' // Night 1 evil introduction task
  | 'storytellerNote' // the Storyteller's per-player notes
  | 'storytellerLog' // private log, undo history, decisions
  | 'credential';

type Ctx = {
  g: Game;
  viewer: Actor;
  /** Player id the secret belongs to, 'host' for the Storyteller's own. */
  owner: string;
};

type Reveal = {
  rule: string;
  secrets: Secret[];
  /** View paths ('*' matches any key); a path matches if it starts with one. */
  at: string[];
  when: (c: Ctx) => boolean;
};

const seat = (c: Ctx, id = c.viewer.id) => c.g.players.find((p) => p.id === id);
const teamOf = (c: Ctx, id?: string) => role(seat(c, id)?.role ?? '')?.team;

/**
 * Every legitimate reveal of someone else's hidden information. Adding a new
 * reveal to a view needs a deliberate entry here. Credential hashes have no
 * entry: no view may contain one.
 */
const ALLOWED_REVEALS: Reveal[] = [
  {
    rule: "Storyteller runs the grimoire: every role, night choice, Storyteller note and message, including the Medium's channel (docs/features.md Dawn; lib/game/feed.ts visibleMessages)",
    secrets: [
      'role',
      'nightChoice',
      'message',
      'storytellerNote',
      'storytellerLog',
    ],
    at: ['*'],
    when: (c) => c.viewer.host,
  },
  {
    rule: "Admin observer sees exactly the seat or Storyteller view it watches, never more (lib/game/pov.ts povViewer). The watched seat's own secrets are therefore visible.",
    secrets: [
      'role',
      'nightChoice',
      'notebook',
      'message',
      'introduction',
      'storytellerNote',
      'storytellerLog',
    ],
    at: ['*'],
    when: (c) =>
      !!c.viewer.observer &&
      (c.viewer.host ? c.owner === 'host' : c.owner === c.viewer.id),
  },
  {
    rule: "Nightstalker glimpse: each night the Nightstalker (role id sphinx) sees every player's role until the night-choice timer ends; only a resolved Basilisk fear scrambles it, never a submitted choice (docs/features.md Nightstalker)",
    secrets: ['role'],
    at: ['glimpse'],
    when: (c) =>
      c.g.script !== 'holyMoonStars' &&
      c.g.phase === 'night' &&
      seat(c)?.role === 'sphinx',
  },
  {
    rule: 'Evil introductions: the Horror knows its Haunts, so its night-choice options name minion roles (docs/features.md Night 1 introductions, Horror → Haunts)',
    secrets: ['role'],
    at: ['nightChoice.options.*.knownRole'],
    when: (c) => teamOf(c) === 'demon' && teamOf(c, c.owner) === 'minion',
  },
  {
    rule: 'Voodoo Doctor: only living Villagers with no curse can be picked, so who is grayed out says they are cursed or no Villager, with one reason for everybody (docs/features.md Exorcist and Voodoo Doctor)',
    secrets: ['role'],
    at: ['nightChoice.options.*.eligible'],
    when: (c) => seat(c)?.role === 'hexer',
  },
  {
    rule: 'Loki: from Night 2 Loki is shown the true role of every player the town knows is dead, to choose whose place to take (docs/features.md Loki)',
    secrets: ['role'],
    at: ['deadRoles'],
    when: (c) =>
      seat(c)?.role === 'loki' && seat(c, c.owner)?.publicAlive === false,
  },
  {
    rule: "Medium's night channel: the two linked players read each other's channel messages during the night (docs/features.md Dawn)",
    secrets: ['message'],
    at: ['messages'],
    when: (c) => {
      const ch = c.g.hms?.channel;
      return (
        c.g.phase === 'night' &&
        !!ch &&
        c.owner === `${ch.a}+${ch.b}` &&
        [ch.a, ch.b].includes(c.viewer.id)
      );
    },
  },
  {
    rule: 'Session recap: after the game ends every role, team, final life, player note, session message and Storyteller decision is revealed (docs/features.md Session recaps)',
    secrets: ['role', 'notebook', 'message', 'storytellerLog'],
    at: ['recaps'],
    when: (c) => c.g.phase === 'ended',
  },
];

/** The sentinel that stands for one player's secret. */
export const token = (secret: Secret, owner: string) =>
  `@@leak:${secret}:${owner}@@`;
export const TOKEN = /@@leak:([a-zA-Z]+):([\w+-]+)@@/g;

export type Viewer = { label: string; actor: Actor };

// ---- Checks --------------------------------------------------------------

export const render = (g: Game, a: Actor, now = NOW) =>
  JSON.parse(JSON.stringify(view(g, a, 1, now))) as unknown;

function matches(path: string[], pattern: string) {
  if (pattern === '*') return true;
  const parts = pattern.split('.');
  return (
    parts.length <= path.length &&
    parts.every((part, i) => part === '*' || part === path[i])
  );
}

/** Whether a rule above lets a viewer see `secret` at `path` in one of `contexts`. */
export function allowed(secret: Secret, path: string[], contexts: Ctx[]) {
  return ALLOWED_REVEALS.some(
    (r) =>
      r.secrets.includes(secret) &&
      r.at.some((at) => matches(path, at)) &&
      contexts.some((c) => r.when(c)),
  );
}

export const owns = (a: Actor, owner: string) =>
  !a.observer && (owner === 'host' ? a.host : owner === a.id);

/** Every string (keys included) in a view, with its path. */
export function* strings(
  value: unknown,
  path: string[] = [],
): Generator<[string[], string]> {
  if (typeof value === 'string') yield [path, value];
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) {
      yield [[...path, k], k];
      yield* strings(v, [...path, k]);
    }
}

/** Planted secrets of someone else that a viewer's view of the game holds. */
export function sentinelLeaks(
  name: string,
  g: Game,
  v: Viewer,
  now = NOW,
): string[] {
  const leaks: string[] = [];
  for (const [path, text] of strings(render(g, v.actor, now)))
    for (const [, secret, owner] of text.matchAll(TOKEN)) {
      if (secret !== 'credential' && owns(v.actor, owner)) continue;
      const ctx = { g, viewer: v.actor, owner };
      if (allowed(secret as Secret, path, [ctx])) continue;
      leaks.push(
        `${name}: ${v.label} sees ${secret} of ${owner} at ${path.join('.')}`,
      );
    }
  return leaks;
}

export function diff(a: unknown, b: unknown, path: string[], out: string[][]) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object')
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
      diff(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        [...path, k],
        out,
      );
  else out.push(path);
}

const alignmentOf = (id: string) => {
  const team = role(id)?.team;
  return team === 'minion' || team === 'demon' ? 'evil' : 'good';
};

/** The player with a role (and perceived role) on the other side. */
export function onOtherSide(g: Game, p: Player): Player | null {
  if (!p.role) return null;
  const inPlay = new Set(g.players.flatMap((q) => [q.role, q.shown]));
  const want = alignmentOf(p.role) === 'evil' ? ['townsfolk'] : ['minion'];
  const options = scriptRoles(g.script).filter((r) => want.includes(r.team));
  const next = options.find((r) => !inPlay.has(r.id)) ?? options[0];
  if (!next) return null;
  return { ...p, role: next.id, ...(p.shown && { shown: next.id }) };
}

/** Same game with one player's role (and perceived role) on the other side. */
function withRoleChanged(g: Game, owner: string): Game | null {
  const p = g.players.find((q) => q.id === owner);
  const changed = p && onOtherSide(g, p);
  if (!changed) return null;
  const h = structuredClone(g);
  h.players = h.players.map((q) => (q.id === owner ? changed : q));
  return h;
}

/** Same game with one player's night choices aimed at someone else. */
function withChoiceChanged(g: Game, owner: string): Game | null {
  const keys = (g.nightChoiceTasks ?? [])
    .filter((t) => t.player === owner && g.nightChoices?.[t.key])
    .map((t) => t.key);
  if (!keys.length) return null;
  const h = structuredClone(g);
  const others = h.players.filter((p) => p.id !== owner).map((p) => p.id);
  for (const key of keys) {
    const c = h.nightChoices![key];
    const next = others.find((id) => id !== c.target) ?? '';
    c.target = next;
    c.target2 = others.find((id) => id !== next && id !== c.target2) ?? '';
  }
  return h;
}

/**
 * What `vs` learn when one of `owners` has another role or another night
 * choice: any difference in their views outside ALLOWED_REVEALS.
 */
export function perturbationLeaks(
  name: string,
  g: Game,
  vs: Viewer[],
  owners: readonly Player[] = g.players,
  now = NOW,
): string[] {
  const leaks: string[] = [];
  const json = (game: Game, a: Actor) => JSON.stringify(view(game, a, 1, now));
  const base = new Map(vs.map((v) => [v, json(g, v.actor)]));
  for (const p of owners)
    for (const [secret, changed] of [
      ['role', withRoleChanged(g, p.id)],
      ['nightChoice', withChoiceChanged(g, p.id)],
    ] as const) {
      if (!changed) continue;
      for (const v of vs) {
        if (owns(v.actor, p.id)) continue;
        const contexts = [g, changed].map((game) => ({
          g: game,
          viewer: v.actor,
          owner: p.id,
        }));
        // A reveal allowed everywhere (the Storyteller's) needs no diff.
        if (allowed(secret, [], contexts)) continue;
        const before = base.get(v)!;
        const after = json(changed, v.actor);
        if (before === after) continue;
        const paths: string[][] = [];
        diff(JSON.parse(before), JSON.parse(after), [], paths);
        for (const path of paths)
          if (!allowed(secret, path, contexts))
            leaks.push(
              `${name}: ${v.label} learns ${secret} of seat ${p.seat} (${p.role}) at ${path.join('.')}`,
            );
      }
    }
  return leaks;
}

export function report(leaks: string[]) {
  const unique = [...new Set(leaks)];
  return `${unique.length} hidden-information leak(s); first ${Math.min(20, unique.length)}:\n${unique.slice(0, 20).join('\n')}`;
}
