// The chance that somebody is the Jester, who wins alone if they are
// executed. It rests on what a player saw and heard of them: whoever asks for
// the vote, or is careless with their claims, may want to be caught.
import { known } from './hearing.ts';
import { nameOfRole, rolesInScript, teamOf } from './lore.ts';
import { isDead } from './record.ts';
import { claimContradictions, townIssue } from './truth.ts';
import type { PublicRecord, Sight, Skill } from './types.ts';

/** How far each skill thinks of a Jester at all. */
const THINKS: Record<Skill, number> = {
  New: 0.3,
  Casual: 0.65,
  Skilled: 1,
  Expert: 1.1,
};
/** The skills that also hear who never denies it. */
const LISTENS: readonly Skill[] = ['Skilled', 'Expert'];

type Sign = { weight: number; text: string };
export type JesterRead = {
  /** The chance each other player is the Jester. */
  chance: Record<string, number>;
  /** The plainest sign of it, by seat. */
  why: Record<string, string>;
};

/** The chance that this table holds a Jester other than this player. */
export function jesterInPlay({ mind, open }: Pick<Sight, 'mind' | 'open'>) {
  const roles = rolesInScript(open).filter((r) => r.team === 'traveler');
  if (!roles.some((r) => r.id === 'jester') || mind.role === 'jester') return 0;
  const own = teamOf(mind.role) === 'traveler';
  const seats = open.counts.neutral - (own ? 1 : 0);
  const left = roles.length - (own ? 1 : 0);
  return left > 0 ? Math.min(1, Math.max(0, seats) / left) : 0;
}

/** Everything in the open that a player who wants the vote would do. */
function signs(
  open: PublicRecord,
  id: string,
  listens: boolean,
  sure: boolean,
): Sign[] {
  const list: Sign[] = [];
  const add = (weight: number, text: string) => list.push({ weight, text });
  if (open.ballots.some((b) => b.by === id && b.target === id))
    add(2.6, 'nominated themselves');
  if (open.ballots.some((b) => b.target === id && b.votes[id] === true))
    add(2, 'voted to execute themselves');
  const said = open.spoken.filter((s) => s.by === id);
  if (said.some((s) => s.claim.kind === 'dare'))
    add(1.9, 'asked to be executed');
  const broken = claimContradictions(open.spoken, open).filter(
    (c) => c.kind === 'own-words' && c.speakers[0] === id,
  ).length;
  if (broken) add(Math.min(1.6, 0.8 * broken), 'is careless with their claims');
  const role = said.findLast((s) => s.claim.kind === 'role')?.claim;
  if (role?.kind === 'role') {
    if (teamOf(role.role) !== 'townsfolk')
      add(1, `openly claims the ${nameOfRole(role.role)}`);
    else if (townIssue(role, id, open.seats.length, open))
      add(0.8, 'claims a role nobody can believe');
  }
  // Evil knows its own, so a stranger who lies is on no side but their own.
  if (
    sure &&
    claimContradictions(open.spoken, open).some((c) => c.speakers.includes(id))
  )
    add(0.9, 'lies, and is not one of us');
  if (listens) {
    // An honest player says so when accused. So does a liar who must live.
    const accused = open.spoken.find(
      (s) => s.claim.kind === 'accuse' && s.claim.target === id && s.by !== id,
    );
    const after = accused && said.filter((s) => s.n > accused.n);
    if (after && after.length > 1)
      add(
        after.some((s) => s.claim.kind === 'defend' && s.claim.target === id)
          ? -0.5
          : 0.6,
        'was accused and never denied it',
      );
  }
  return list;
}

/** How likely each other player is to be the Jester. */
export function jesterRead(sight: Sight): JesterRead {
  const { mind } = sight;
  const open = known(sight);
  const others = open.seats.filter((s) => s.id !== mind.seat);
  const read: JesterRead = { chance: {}, why: {} };
  for (const { id } of others) read.chance[id] = 0;
  const seen = Object.keys(mind.glimpsed).find(
    (id) => mind.glimpsed[id] === 'jester',
  );
  if (seen) {
    read.chance[seen] = 1;
    read.why[seen] = 'I saw that they are the Jester';
    return read;
  }
  const inPlay = jesterInPlay(sight);
  if (!inPlay || Object.keys(mind.glimpsed).length) return read;
  const { skill } = mind.cpu;
  const might = others.filter(
    ({ id }) => !mind.mates.includes(id) && id !== mind.boss,
  );
  const odds = might.map(({ id }) => {
    if (isDead(open, id)) return 0;
    const list = signs(open, id, LISTENS.includes(skill), !!mind.boss);
    const best = list.toSorted((a, b) => b.weight - a.weight)[0];
    if (best?.weight > 0) read.why[id] = best.text;
    return Math.exp(THINKS[skill] * list.reduce((n, s) => n + s.weight, 0));
  });
  // The odds are shared out among the seats and the chance there is none.
  const each = inPlay / might.length;
  const total = 1 - inPlay + odds.reduce((n, o) => n + each * o, 0);
  might.forEach(({ id }, i) => {
    read.chance[id] = (each * odds[i]) / total;
  });
  return read;
}
