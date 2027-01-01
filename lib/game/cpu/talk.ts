// What each player says. A turn to speak is one choice among claims, or
// silence, for those who will hear it: the whole table, or the few who stand
// together in private. Claims are data; talk-text.ts turns them into
// sentences. The AI Storyteller is given none of this.
import { inventResults, chooseBluff, lastNight, lies } from './bluff.ts';
import { jesterFear, knowsTeam } from './day.ts';
import { company, known, shared } from './hearing.ts';
import { worthOf } from './night.ts';
import { decide, loudest } from './hunch.ts';
import { atLeast, goesOut, NIGHT, OPENS, WORTH } from './lore.ts';
import { claimedRoles, isDead, nameIn } from './record.ts';
import { STYLES } from './style.ts';
import { ownGround, pretext } from './reasons.ts';
import { claimKey, sentence } from './talk-text.ts';
import { suspects, topReason, type Thought } from './think.ts';
import { clashesWith, townIssue } from './truth.ts';
import type {
  Claim,
  Decision,
  Draw,
  Ground,
  HunchKind,
  Learned,
  Option,
  PublicRecord,
  Sight,
  Skill,
} from './types.ts';

/** When a turn to speak comes. */
export type Moment = 'day' | 'defense';
type Ctx = Sight & {
  thought: Thought;
  draw: Draw;
  name: (id: string) => string;
  moment: Moment;
  /** The others in the conversation, or null at the open table. */
  others: string[] | null;
  /** The table with everything this seat heard. */
  record: PublicRecord;
  /** The table with what everybody who listens now has heard, too. */
  common: PublicRecord;
  dead: boolean;
  /** Said that somebody accused them, or asked them, today. */
  accused: boolean;
  asked: { role: boolean; result: boolean };
};
type Say = Option<Claim | null>;

/** The role this seat tells the table it has, and what it says it learned. */
function story({ mind }: Pick<Sight, 'mind'>): {
  role: string;
  learned: Learned[];
} {
  if (mind.bluff) return { role: mind.bluff, learned: mind.made };
  // A Fractured player keeps to one of their two roles, the one that has
  // told them something.
  const role =
    mind.curse === 'fractured'
      ? (mind.results[0]?.result.ability ?? mind.roles[0] ?? '')
      : mind.role;
  return {
    role,
    learned: mind.results.filter((l) => l.result.ability === role),
  };
}
const saidBefore = (c: Ctx, claim: Claim) =>
  c.common.spoken.some(
    (s) => s.by === c.mind.seat && claimKey(s.claim) === claimKey(claim),
  );

function ownRole(c: Ctx): Say[] {
  const { role } = story(c);
  if (!role || saidBefore(c, { kind: 'role', role })) return [];
  const { mind, view } = c;
  const style = STYLES[mind.cpu.archetype];
  const able = atLeast(mind.cpu.skill, 'Skilled');
  // Whoever knows the game waits for as long as their role is worth hiding.
  const [wait, reason] = OPENS[role] ?? [
    0,
    'The town should know who holds what.',
  ];
  let score = 0.4 + 0.12 * (view.day - style.opens - (able ? wait : 0));
  let why = able ? reason : 'The town should know who holds what.';
  if (mind.cpu.archetype === 'Bluffer' && !lies(c) && view.day < 3) {
    score -= 0.2;
    why = 'I have hidden my role long enough.';
  }
  if (c.asked.role) {
    score += 0.3;
    why = 'I was asked.';
  }
  if (c.accused) {
    score += 0.35;
    why = 'I am accused, so I say what I am.';
  }
  if (c.dead) {
    score += 0.4;
    why = 'I am dead and have nothing left to hide.';
  }
  if (lies(c))
    why += ` That is not my role.${mind.pact ? ` ${mind.strayed ?? 'It is what we agreed on.'}` : ''}`;
  return [say(c, { kind: 'role', role }, score, why)];
}
function say(c: Ctx, claim: Claim, score: number, why: string): Say {
  return {
    value: claim,
    label: sentence(plain(claim), c.mind.seat, c.name),
    score,
    why,
    ...('target' in claim && {
      on: [claim.target],
      tone: toneOf(claim),
    }),
  };
}
/** A claim without the reason given for it. */
const plain = (claim: Claim): Claim =>
  claim.kind === 'accuse' ? { ...claim, ground: undefined } : claim;
const toneOf = (claim: Claim): Say['tone'] =>
  claim.kind === 'defend' || (claim.kind === 'vote' && !claim.yes)
    ? 'for'
    : claim.kind === 'ask'
      ? 'probe'
      : 'against';

/** What a result does for the town: whom it speaks against or clears. */
function weightOf(c: Ctx, { result: r }: Learned): number {
  switch (r.ability) {
    case 'detective':
      return r.yes ? 0.4 : 0.25;
    case 'judge':
      return r.same ? 0.15 : 0.25;
    case 'watchman':
      return r.visitors.length && isDead(c.open, r.seat) ? 0.45 : 0.12;
    case 'tracker':
      return r.visited.some((id) => isDead(c.open, id)) ? 0.45 : 0.1;
    case 'exorcist':
      return r.curse ? 0.3 : 0.05;
    case 'apothecary':
      return r.yes ? 0.25 : 0.05;
    case 'doctor':
    case 'bodydouble':
    case 'hofmedium':
      return 0;
    default:
      return 0.2;
  }
}
function results(c: Ctx): Say[] {
  const { role, learned } = story(c);
  const claimed = claimedRoles(c.common)[c.mind.seat] === role;
  return learned.flatMap((l): Say[] => {
    const claim: Claim = { kind: 'result', night: l.night, result: l.result };
    if (saidBefore(c, claim)) return [];
    let score = 0.3 + weightOf(c, l) + (claimed ? 0.15 : 0);
    let why = 'This helps the town to place somebody.';
    if (c.asked.result) {
      score += 0.2;
      why = 'I was asked what I learned.';
    }
    if (c.dead) score += 0.25;
    if (c.accused) score += 0.1;
    if (lies(c)) {
      why =
        'I made this up. ' +
        (c.asked.result ? 'I was asked.' : 'It leads the town away from us.');
      if (c.mind.side === 'neutral')
        why = 'I made this up, so that nobody asks what I am.';
      // A story grows doubtful with every clash.
      if (atLeast(c.mind.cpu.skill, 'Skilled'))
        score -= 0.25 * clashesWith(claim, c.mind.seat, c.record);
    } else if (
      !claimed &&
      !c.dead &&
      atLeast(c.mind.cpu.skill, 'Skilled') &&
      c.view.day < 2
    )
      // It tells the Horror what I am.
      score -= 0.2 * (WORTH[role] ?? 0.3);
    return [say(c, claim, score, why)];
  });
}

function accusing(c: Ctx): Say[] {
  const { mind, thought, view, common, others } = c;
  const today = common.spoken.filter(
    (s) => s.day === view.day && s.by === mind.seat,
  );
  // Nobody is named to their face.
  const fresh = (id: string) =>
    !others?.includes(id) &&
    !today.some((s) => s.claim.kind === 'accuse' && s.claim.target === id);
  if (knowsTeam(c)) {
    const targets = suspects(thought.seems).filter(
      (id) => !mind.mates.includes(id) && id !== mind.boss,
    );
    return targets
      .slice(0, 3)
      .filter(fresh)
      .map((id) =>
        say(
          c,
          {
            kind: 'accuse',
            target: id,
            of: 'horror',
            ground: pretext(c, thought, c.draw, id),
          },
          0.33 +
            0.7 * (thought.seems[id] ?? 0) +
            0.12 * worthOf(c, id) -
            jesterFear(c, id).off,
          `The town should look at ${c.name(id)} and not at us.`,
        ),
      );
  }
  const list = suspects(thought.horror);
  const top = thought.horror[list[0]] ?? 0;
  const charge = mind.role === 'executioner' ? mind.charge : '';
  const first = list.slice(0, 3);
  // Beside the likeliest three: whom it is after, or has a feeling about.
  for (const id of [
    charge,
    mind.gut?.good === false && mind.gut.seat,
    mind.first,
  ])
    if (id && list.includes(id) && !first.includes(id)) first.push(id);
  const accuse = (target: string): Claim => ({
    kind: 'accuse',
    target,
    of: 'horror',
    ground: ownGround(thought, target),
  });
  return first
    .filter(
      (id) => fresh(id) && !(mind.role === 'guardian' && id === mind.charge),
    )
    .map((id) => {
      if (id === charge)
        return say(c, accuse(id), 0.68, `I win if ${c.name(id)} is executed.`);
      const p = thought.horror[id];
      const reason = topReason(thought, id);
      return say(
        c,
        accuse(id),
        0.1 + 0.25 * (p / top) + 0.6 * p - jesterFear(c, id).off,
        reason ? `I have a reason: ${reason}.` : 'They look likeliest to me.',
      );
    });
}

function defending(c: Ctx): Say[] {
  const { mind, thought, open, common, view } = c;
  const list: Say[] = [];
  const said = (target: string) =>
    common.spoken.some(
      (s) =>
        s.day === view.day &&
        s.by === mind.seat &&
        s.claim.kind === 'defend' &&
        s.claim.target === target,
    );
  // If a Banshee is executed every Villager is feared, so an able one lets
  // the town have its way. So does an able Jester, who wins by it.
  const { skill } = mind.cpu;
  const willing =
    (mind.role === 'banshee' && atLeast(skill, 'Skilled')) ||
    mind.role === 'jester';
  // The best of them pleads a little, because silence gives a Jester away.
  const acts = mind.role === 'jester' && atLeast(skill, 'Expert');
  if (c.accused && !said(mind.seat) && (!willing || acts))
    list.push(
      say(
        c,
        { kind: 'defend', target: mind.seat },
        c.moment === 'defense' ? 0.6 : 0.45,
        acts ? 'If I say nothing they will wonder why.' : 'I am accused.',
      ),
    );
  const accusedToday = new Set(
    common.spoken.flatMap((s) =>
      s.day === view.day && s.claim.kind === 'accuse' && s.by !== mind.seat
        ? [s.claim.target]
        : [],
    ),
  );
  for (const id of accusedToday) {
    if (id === mind.seat || said(id) || isDead(open, id)) continue;
    const mate = mind.mates.includes(id) || id === mind.boss;
    const claim: Claim = { kind: 'defend', target: id };
    if (mind.role === 'guardian' && id === mind.charge)
      list.push(say(c, claim, 0.62, `${c.name(id)} is my ward and must live.`));
    else if (mate) {
      // Whoever defends a caught Horror is looked at next.
      const lost =
        (thought.seems[id] ?? 0) > 0.6 && atLeast(mind.cpu.skill, 'Skilled');
      list.push(
        say(c, claim, lost ? 0.25 : 0.5, `${c.name(id)} is on my side.`),
      );
    } else if (!knowsTeam(c) && (thought.evil[id] ?? 1) < 0.2)
      list.push(
        say(
          c,
          claim,
          0.4,
          `I trust ${c.name(id)}: ${topReason(thought, id, false) || 'nothing speaks against them'}.`,
        ),
      );
  }
  return list;
}

// A Jester asks for it, the less able the more openly.
const DARES: Record<Skill, number> = {
  New: 0.55,
  Casual: 0.46,
  Skilled: 0.32,
  Expert: 0.1,
};
/** Asking to be executed: a Jester's wish, and a hothead's answer. */
function daring(c: Ctx): Say[] {
  const claim: Claim = { kind: 'dare' };
  const { mind } = c;
  if (c.dead || c.others || saidBefore(c, claim)) return [];
  if (mind.role === 'jester')
    return [
      say(
        c,
        claim,
        DARES[mind.cpu.skill] + (c.accused ? 0.15 : 0),
        'If they execute me, I win.',
      ),
    ];
  if (!c.accused || mind.horror) return [];
  const hot = ['Chaotic', 'Bluffer'].includes(mind.cpu.archetype);
  return [
    say(
      c,
      claim,
      mind.role === 'banshee' ? 0.4 : hot ? 0.32 : 0.15,
      mind.role === 'banshee'
        ? 'If they execute me, every Villager is feared tonight.'
        : 'Nobody who is guilty would say that.',
    ),
  ];
}

function asking(c: Ctx): Say[] {
  const { mind, thought, record, common, view, others } = c;
  const night = lastNight(c);
  const list = (
    others ?? suspects(knowsTeam(c) ? thought.seems : thought.horror)
  )
    .filter((id) => !mind.mates.includes(id) && id !== mind.boss)
    .slice(0, 5);
  const base = 0.24 + STYLES[mind.cpu.archetype].asks;
  return list.flatMap((id): Say[] => {
    const role = thought.claims[id];
    const about = role ? 'result' : 'role';
    if (role) {
      const told = record.spoken.some(
        (s) =>
          s.by === id && s.claim.kind === 'result' && s.claim.night === night,
      );
      const acts =
        NIGHT[role] &&
        (goesOut(role, night) || (NIGHT[role].once && night === 1));
      if (told || !acts) return [];
    }
    const asked = common.spoken.some(
      (s) =>
        s.day === view.day &&
        s.claim.kind === 'ask' &&
        s.claim.target === id &&
        s.claim.about === about,
    );
    if (asked) return [];
    return [
      say(
        c,
        { kind: 'ask', target: id, about },
        base + 0.2 * (thought.horror[id] ?? 0),
        role
          ? 'They have not told us about last night.'
          : 'They have not said what they are.',
      ),
    ];
  });
}

/** How it means to vote on whoever is nominated, or whom it wants to see there. */
function planning(c: Ctx, plan: Decision<boolean | null> | null): Say[] {
  const target = c.view.active?.target;
  if (!target || !plan || plan.value === null || target === c.mind.seat)
    return [];
  const claim: Claim = { kind: 'vote', target, yes: plan.value };
  const today = c.common.spoken.some(
    (s) =>
      s.day === c.view.day &&
      s.by === c.mind.seat &&
      claimKey(s.claim) === claimKey(claim),
  );
  return today
    ? []
    : [
        say(
          c,
          claim,
          0.3 + 0.4 * Math.abs((plan.score ?? 0.5) - 0.3),
          plan.why,
        ),
      ];
}

/**
 * What the seat says when its turn to speak comes; null for silence. Whoever
 * is in a private conversation speaks to those inside it. `plan` is how it
 * would vote on the open nomination as things stand. `opens` is set for
 * whoever speaks first on a day: somebody has to begin.
 */
export function talkDecision(
  sight: Sight,
  thought: Thought,
  draw: Draw,
  moment: Moment,
  plan: Decision<boolean | null> | null = null,
  opens = false,
): Decision<Claim | null> {
  if (lies(sight)) {
    chooseBluff(sight, draw);
    inventResults(sight, thought, draw);
  }
  // Some days a Breaker says nothing at all.
  const silent = draw('silent') < 0.35;
  const d = decide(
    sight,
    thought,
    draw,
    (s, t) => lines(s, t, moment, plan, opens, draw),
    { odd: (o) => (o.value || !silent ? 0 : 0.7) },
  );
  return d.value?.kind === 'accuse' && d.hunch
    ? { ...d, value: { ...d.value, ...felt(sight, d.hunch.kind) } }
    : d;
}
/** What a player says of an accusation that is a hunch. */
function felt(sight: Sight, kind: HunchKind): { ground?: Ground } {
  // One that looked almost as good, or that they misremember, has its reason.
  if (kind === 'near' || kind === 'slip') return {};
  const call = kind === 'follow' && loudest(sight);
  return {
    ground: call ? { kind: 'voice', of: call.by } : { kind: 'hunch' },
  };
}
/** Nobody takes somebody aside to say nothing. */
const ASIDE = 0.2;
function lines(
  sight: Sight,
  thought: Thought,
  moment: Moment,
  plan: Decision<boolean | null> | null,
  opens: boolean,
  draw: Draw,
): Say[] {
  const { mind, open, view } = sight;
  const others = company(sight);
  const common = { ...open, spoken: [...shared(sight, others)] };
  const heard = common.spoken.filter(
    (s) => s.day === view.day && s.by !== mind.seat,
  );
  const to = (kind: Claim['kind'], about?: string) =>
    heard.some(
      ({ claim }) =>
        claim.kind === kind &&
        'target' in claim &&
        claim.target === mind.seat &&
        (!about || (claim.kind === 'ask' && claim.about === about)),
    );
  const c: Ctx = {
    ...sight,
    thought,
    draw,
    moment,
    others,
    record: known(sight),
    common,
    name: nameIn(open),
    dead: isDead(open, mind.seat),
    accused: to('accuse') || view.active?.target === mind.seat,
    asked: { role: to('ask', 'role'), result: to('ask', 'result') },
  };
  let options = [
    ...ownRole(c),
    ...results(c),
    ...accusing(c),
    ...defending(c),
    ...daring(c),
    ...asking(c),
    ...planning(c, plan),
  ];
  // An Expert says nothing the whole table can see is untrue, not even
  // when it is what they were told: they know then that it was false.
  if (atLeast(mind.cpu.skill, 'Expert'))
    options = options.filter(
      (o) => !townIssue(o.value!, mind.seat, lastNight(sight), common),
    );
  const silence: Say = {
    value: null,
    label: 'nothing',
    score: 0.62 - 0.35 * STYLES[mind.cpu.archetype].talk - (others ? ASIDE : 0),
    why: 'I would rather listen.',
  };
  // Whoever begins asks or accuses somebody. It is no reason to give away
  // more about themselves than they meant to.
  const begins = (o: Say) =>
    o.score > silence.score ||
    (o.value?.kind !== 'role' && o.value?.kind !== 'result');
  if (opens && options.some(begins)) return options.filter(begins);
  return [...options, silence];
}
