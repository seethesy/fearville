// The sets on the setup page while they are filled in, in the order they are
// to be played, and which of them is open. Nothing here changes what it is
// given, so a copy of a set never shares anything with the set it is of.
import { STYLES } from '../game/storyteller/styles.ts';
import { draftIssue, newDraft, orderOf, type Draft } from './draft.ts';
import { plural } from './figures.ts';
import { versionOf } from './log.ts';
import { KINDS, type MixKey } from './mix.ts';
import { presetsOf } from './role-sets.ts';
import { MOST_SETS, speedName } from './settings.ts';

export type Setup = { id: string; draft: Draft };
export type Setups = {
  list: Setup[];
  /** The one whose form is shown. One that is alone always shows its form. */
  open: string | null;
};

const setupOf = (draft: Draft): Setup => ({ id: crypto.randomUUID(), draft });
export function oneSetup(draft: Draft = newDraft()): Setups {
  const setup = setupOf(draft);
  return { list: [setup], open: setup.id };
}
export const openOf = ({ list, open }: Setups): Setup | undefined =>
  list.length === 1 ? list[0] : list.find((s) => s.id === open);

export const changed = (s: Setups, id: string, draft: Draft): Setups => ({
  ...s,
  list: s.list.map((x) => (x.id === id ? { id, draft } : x)),
});
export const shown = (s: Setups, id: string | null): Setups => ({
  ...s,
  open: id,
});
/** Puts a set after the one at `at`, and opens it. */
function placed(s: Setups, at: number, draft: Draft): Setups {
  if (s.list.length >= MOST_SETS) return s;
  const setup = setupOf(draft);
  return { list: s.list.toSpliced(at + 1, 0, setup), open: setup.id };
}
export const withBlank = (s: Setups): Setups =>
  placed(s, s.list.length - 1, newDraft());
/** All that a setup holds is in its copy, whatever a setup comes to hold. */
export function withCopy(s: Setups, id: string): Setups {
  const at = s.list.findIndex((x) => x.id === id);
  return at < 0 ? s : placed(s, at, structuredClone(s.list[at].draft));
}
export const without = (s: Setups, id: string): Setups =>
  s.list.length < 2
    ? s
    : {
        list: s.list.filter((x) => x.id !== id),
        open: s.open === id ? null : s.open,
      };
export function moved(s: Setups, id: string, way: 'up' | 'down'): Setups {
  const at = s.list.findIndex((x) => x.id === id);
  const to = at + (way === 'up' ? -1 : 1);
  if (at < 0 || to < 0 || to >= s.list.length) return s;
  return { ...s, list: s.list.toSpliced(at, 1).toSpliced(to, 0, s.list[at]) };
}

/** The first set that cannot be played as it is, or none. */
export const firstWrong = ({ list }: Setups): Setup | undefined =>
  list.find((s) => draftIssue(s.draft));
export const gamesIn = ({ list }: Setups): number =>
  list.reduce((n, s) => n + s.draft.games, 0);
/** What is sent to add them all. */
export const setsOf = ({ list }: Setups) => list.map((s) => orderOf(s.draft));

/** The archetypes or skills that were asked for, with how many of each. */
function kindsOf(d: Draft, key: MixKey): string[] {
  const seats = d.seats.slice(0, d.players);
  const kinds: readonly string[] = KINDS[key];
  const share = (kind: string) =>
    (d.mix[key] as Partial<Record<string, 'in' | number>>)[kind];
  const mixed = kinds.filter((k) => share(k) === 'in');
  return [
    ...kinds.flatMap((kind) => {
      const n = Math.max(
        seats.filter((s) => s.cpu[key] === kind).length,
        Number(share(kind)) || 0,
      );
      return n ? [`${n} ${kind}`] : [];
    }),
    ...(mixed.length ? [`${mixed.join(' or ')} in the mix`] : []),
  ];
}
/** A set in one line, enough to tell it from the others. */
export function summaryOf(d: Draft): string {
  const roles = {
    random: 'random roles',
    preset:
      presetsOf(d.script, d.players).find((p) => p.id === d.preset)?.name ??
      'a preset',
    picked: 'chosen roles',
  }[d.from];
  return [
    plural(d.games, 'game'),
    speedName(d.speed),
    versionOf(d.script),
    `${d.players} players`,
    d.style === 'custom' ? 'Custom' : STYLES[d.style].name,
    roles,
    ...kindsOf(d, 'skill'),
    ...kindsOf(d, 'archetype'),
  ].join(' · ');
}
