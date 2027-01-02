// What each player does by day: whom they nominate, how they vote and what
// they declare. Talk is in talk.ts.
import { decide } from './hunch.ts';
import { atLeast, nameOfRole, WORTH } from './lore.ts';
import { worthOf } from './night.ts';
import { claimedRoles, isDead, nameIn } from './record.ts';
import { STYLES } from './style.ts';
import { grounds, topReason, type Thought } from './think.ts';
import type {
  Decision,
  Draw,
  Option,
  SeatView,
  Sight,
  Skill,
} from './types.ts';

type Scored = {
  score: number;
  why: string;
  /** Why it is less than it was, when that is because of a likely Jester. */
  spares?: string;
};
type Ctx = Sight & {
  thought: Thought;
  draw: Draw;
  name: (id: string) => string;
  /** How many players live. */
  living: number;
};
const pct = (n: number) => `${Math.round(n * 100)}%`;
const context = (sight: Sight, thought: Thought, draw: Draw): Ctx => ({
  ...sight,
  thought,
  draw,
  name: nameIn(sight.open),
  living: sight.view.players.filter((p) => p.publicAlive).length,
});
/** An Evil player who was told who the Horror is. */
export const knowsTeam = ({ mind }: Pick<Sight, 'mind'>) =>
  mind.side === 'evil' && (mind.horror || !!mind.boss);
/** The players a day command may name, as its form lists them. */
export const allowedTargets = (
  view: SeatView,
  action: string,
): string[] | null => {
  const control = view.controls.find((c) => c.action === action);
  if (!control || control.reason) return null;
  return (control.fields.find((f) => f.key === 'target')?.options ?? [])
    .map((o) => o.value)
    .filter(Boolean);
};

// ------------------------------------------------- who should be executed

/**
 * What a likely Jester takes off the wish to see somebody executed: they win
 * alone by it, and everybody else loses. It counts for little against a
 * player who is likelier to be the Horror or a Haunt.
 */
export function jesterFear(
  { thought, name }: Pick<Ctx, 'thought' | 'name'>,
  id: string,
): { off: number; why: string } {
  const j = thought.jester[id] ?? 0;
  if (j < 0.03) return { off: 0, why: '' };
  const p = thought.horror[id] ?? 0;
  const haunt = (thought.evil[id] ?? 0) - p;
  const off = j * (p > j || haunt > j ? 0.85 : 1.2);
  const sign = thought.jesterWhy[id];
  return {
    off,
    why:
      off < 0.1
        ? ''
        : `${name(id)} may be the Jester (${pct(j)})${sign ? `: ${sign}` : ''}. Then we lose if they are executed.`,
  };
}

/** A wish with that fear taken off. */
function spared(c: Ctx, id: string, { score, why }: Scored): Scored {
  const { off, why: spares } = jesterFear(c, id);
  return { score: score - off, why, ...(spares && { spares }) };
}

// Evil wins with two players left, so every day that ends in the wrong
// execution costs Good one of the few it has. With an even number living, a
// day without one costs nothing.
function goodWants(c: Ctx, id: string): Scored {
  const { thought, mind, living } = c;
  if (id === mind.seat)
    return { score: 0, why: 'I know that I am not the Horror.' };
  const p = thought.horror[id] ?? 0;
  const top = Math.max(0.0001, ...Object.values(thought.horror));
  const lift = p / top;
  const reason = topReason(thought, id);
  let score = 0.12 + 0.4 * lift + 0.45 * p + 0.1 * (thought.evil[id] ?? 0);
  let why = `${c.name(id)} is the Horror with a chance of ${pct(p)}${reason ? `: ${reason}` : ''}.`;
  if (atLeast(mind.cpu.skill, 'Skilled')) {
    if (living <= 3) {
      score += lift === 1 ? 0.25 : -0.2;
      if (lift === 1) why += ' This is our last chance.';
    } else if (
      living % 2 === 0 &&
      p < 0.45 &&
      atLeast(mind.cpu.skill, 'Expert')
    ) {
      score -= 0.16;
      why += ' We lose nothing if nobody is executed today.';
    }
    if (living > 4 && !grounds(thought, id)) {
      score -= 0.25;
      why = `I have nothing solid against ${c.name(id)}${reason ? `: they ${reason}, and that is all` : ''}.`;
    }
    const { leader } = c.view;
    if (
      leader.target &&
      leader.target !== id &&
      (thought.horror[leader.target] ?? 0) > p
    ) {
      score -= 0.2;
      why = `${c.name(leader.target)} is likelier to be the Horror and already leads the vote.`;
    }
  }
  return spared(c, id, { score, why });
}

/** What a player settled with others of its side for today. */
export const planFor = ({ mind, view }: Pick<Sight, 'mind' | 'view'>) =>
  mind.plot?.day === view.day ? mind.plot : undefined;
function evilWants(c: Ctx, id: string): Scored {
  const { mind, view, thought } = c;
  const horror = id === mind.boss;
  const ours = id === mind.seat || mind.mates.includes(id);
  const { leader } = view;
  const threatened = !!leader.target && leader.target === mind.boss;
  const plan = planFor(c);
  if (horror)
    return {
      score: 0.02,
      why:
        id === mind.seat
          ? 'If I die, we lose.'
          : `If ${c.name(id)} dies, we lose.`,
    };
  const able = atLeast(mind.cpu.skill, 'Skilled');
  if (id === mind.seat && mind.role === 'banshee' && able)
    return {
      score: 0.48,
      why: 'If they execute me, every Villager is feared tonight.',
    };
  if (ours) {
    // Everybody sees who tried to spare a Haunt the town had caught.
    const passes =
      view.active?.target === id &&
      Object.values(view.active.votes).filter((v) => v === true).length >=
        view.active.threshold;
    if (id !== mind.seat && passes && atLeast(mind.cpu.skill, 'Expert'))
      return {
        score: 0.62,
        why: `${c.name(id)} is lost already, so I vote with the town.`,
      };
    // The town has its eye on them: whoever votes along looks better for it.
    if (
      plan?.danger === id &&
      id !== mind.seat &&
      view.active?.target === id &&
      !threatened
    )
      return {
        score: 0.45,
        why: `We agreed not to be seen beside ${c.name(id)}, whom the town suspects.`,
      };
    return {
      score: threatened && able ? 0.7 : 0.12,
      why: threatened
        ? `Better ${c.name(id)} than ${c.name(mind.boss)}.`
        : `${c.name(id)} is on my side.`,
    };
  }
  if (threatened && atLeast(mind.cpu.skill, 'Casual'))
    return {
      score: 0.95,
      why: `A tie or a higher count saves ${c.name(mind.boss)}.`,
    };
  const doubt = thought.seems[id] ?? 0;
  const agreed = plan?.push === id;
  const push = agreed ? (plan.danger === mind.boss ? 0.2 : 0.15) : 0;
  // A Revenant kills twice after a day without an execution, and picks better.
  if (mind.role === 'ghoul' && able)
    return spared(c, id, {
      score: 0.3 + 0.2 * worthOf(c, id) + Math.min(0.2, doubt) + push,
      why: 'If nobody is executed today I can kill twice tonight.',
    });
  return spared(c, id, {
    score: 0.42 + 0.2 * worthOf(c, id) + Math.min(0.3, doubt) + push,
    why: agreed
      ? `We agreed to push for ${c.name(id)}.`
      : `${c.name(id)} is not one of us${doubt > 0.25 ? ', and the town doubts them' : ''}.`,
  });
}

const jurorDone = (c: Ctx) =>
  c.open.ballots.filter(
    (b) =>
      b.votes[c.mind.seat] === true &&
      c.open.deaths.some(
        (d) => d.seat === b.target && d.cause === 'execution' && d.n === b.day,
      ),
  ).length;
function neutralWants(c: Ctx, id: string): Scored {
  const { mind, open } = c;
  const usual = goodWants(c, id);
  const own = id === mind.seat;
  switch (mind.role) {
    case 'executioner':
      if (id === mind.charge && !isDead(open, id))
        return { score: 0.97, why: `I win if ${c.name(id)} is executed.` };
      return own
        ? usual
        : {
            ...usual,
            score: usual.score - (isDead(open, mind.charge) ? 0 : 0.1),
          };
    case 'guardian':
      if (id === mind.charge)
        return { score: 0.02, why: `${c.name(id)} is my ward and must live.` };
      return { ...usual, score: usual.score + 0.05 };
    case 'juror': {
      if (own || jurorDone(c) >= 2) return usual;
      const yes =
        c.view.active?.target === id
          ? Object.values(c.view.active.votes).filter((v) => v === true).length
          : 0;
      return {
        score: 0.62 + Math.min(0.3, yes * 0.05),
        why: `I need ${2 - jurorDone(c)} more execution${jurorDone(c) ? '' : 's'} I voted for.`,
      };
    }
    case 'jester':
      // Whoever names themselves at once is found out, so an able one waits
      // until the town does it.
      if (own)
        return {
          score: { New: 0.9, Casual: 0.7, Skilled: 0.48, Expert: 0.42 }[
            mind.cpu.skill
          ],
          why: 'If they execute me, I win.',
        };
      return { ...usual, score: usual.score - 0.1 };
    default:
      return own
        ? { score: 0, why: 'I win if I live.' }
        : { ...usual, score: usual.score + 0.05 };
  }
}
/** How much a seat wants a player executed today, from 0 to 1. */
function wants(c: Ctx, id: string): Scored {
  if (c.mind.side === 'neutral') return neutralWants(c, id);
  if (knowsTeam(c)) return evilWants(c, id);
  // A Haunt nobody introduced spares whoever may be its Horror.
  if (c.mind.side === 'evil') {
    const p = c.thought.horror[id] ?? 0;
    return id === c.mind.seat
      ? { score: 0.1, why: 'My Horror may need my vote.' }
      : spared(c, id, {
          score: 0.68 - 1.2 * p,
          why: `${c.name(id)} is not likely to be my Horror (${pct(p)}).`,
        });
  }
  return goodWants(c, id);
}

// ------------------------------------------------------------- nominations

/** Whom to nominate now; '' for nobody. Null when it may not nominate. */
export function nominateDecision(
  sight: Sight,
  thought: Thought,
  draw: Draw,
): Decision<string> | null {
  const targets = allowedTargets(sight.view, 'nominate');
  if (!targets?.length) return null;
  const { mind } = sight;
  return decide(
    sight,
    thought,
    draw,
    (s, t) => nominees(context(s, t, draw), targets),
    {
      odd: (o) =>
        o.value === mind.seat ? 0.9 : mind.mates.includes(o.value) ? 0.6 : 0.2,
    },
  );
}
function nominees(c: Ctx, targets: string[]): Option<string>[] {
  const { leader } = c.view;
  const settled = leader.target ? wants(c, leader.target).score : 0;
  const options = targets.map((id): Option<string> => {
    const { score, why, spares } = wants(c, id);
    return {
      value: id,
      label: c.name(id),
      score:
        score +
        STYLES[c.mind.cpu.archetype].nominate -
        (leader.target && settled >= score ? 0.35 : 0),
      // It is the reason only for whom it holds back.
      why: (score < 0.5 && spares) || why,
      on: [id],
      tone: 'against',
    };
  });
  options.push({
    value: '',
    label: 'nobody',
    score: leader.target ? 0.3 + 0.5 * settled : 0.55,
    why: leader.target
      ? `${c.name(leader.target)} already leads the vote.`
      : 'I am not sure enough of anybody.',
  });
  return options;
}

// ------------------------------------------------------------------- votes

/** A yes, a no, or null for no answer either way. */
export function voteDecision(
  sight: Sight,
  thought: Thought,
  draw: Draw,
): Decision<boolean | null> | null {
  const { active } = sight.view;
  const { mind } = sight;
  if (!active?.eligible.includes(mind.seat) || active.myVoteSubmitted)
    return null;
  const target = active.target;
  const c = context(sight, thought, draw);
  const risky =
    onlyTies(c, target) ||
    isDead(sight.open, mind.seat) ||
    mind.mates.includes(target);
  // Some votes a Breaker lets pass without an answer.
  const mute = draw('mute') < 0.2;
  return decide(
    sight,
    thought,
    draw,
    (s, t) => ballot(context(s, t, draw), target),
    { odd: (o) => (o.value === null ? +mute : o.value && risky ? 0.7 : 0) },
  );
}
const counted = (c: Ctx) =>
  Object.values(c.view.active?.votes ?? {}).filter((v) => v === true).length;
/** Whether a yes would only make a tie, and a tie executes nobody. */
const onlyTies = (c: Ctx, id: string) =>
  !!c.view.leader.target &&
  c.view.leader.target !== id &&
  counted(c) + 1 === c.view.leader.count;
function ballot(c: Ctx, id: string): Option<boolean | null>[] {
  const { mind, view, open, thought } = c;
  const { leader } = view;
  const { score, why } = wants(c, id);
  const yes = score + STYLES[mind.cpu.archetype].yes;
  let no = 0.5;
  let whyNot = reasonToSpare(c, id);
  if (
    isDead(open, mind.seat) &&
    atLeast(mind.cpu.skill, 'Casual') &&
    c.living > 4
  ) {
    no += 0.18;
    whyNot = `I have one vote left and keep it. ${whyNot}`;
  }
  // Whoever counts votes sees when a yes only makes a tie.
  if (
    onlyTies(c, id) &&
    mind.side === 'good' &&
    atLeast(mind.cpu.skill, 'Expert')
  ) {
    const better =
      (thought.horror[id] ?? 0) - (thought.horror[leader.target] ?? 0);
    if (better < 0.1) {
      no += 0.15;
      whyNot = `A yes would tie with ${c.name(leader.target)} and nobody would be executed.`;
    }
  }
  const on = [id];
  return [
    { value: true, label: 'yes', score: yes, why, on, tone: 'against' },
    { value: false, label: 'no', score: no, why: whyNot, on, tone: 'for' },
    { value: null, label: 'no answer', score: 0.05, why: 'I do not say.' },
  ];
}
function reasonToSpare(c: Ctx, id: string): string {
  const { mind, thought } = c;
  if (knowsTeam(c) && (id === mind.boss || mind.mates.includes(id)))
    return `${c.name(id)} is on my side.`;
  if (mind.role === 'guardian' && id === mind.charge)
    return `${c.name(id)} is my ward and must live.`;
  const jester = jesterFear(c, id);
  if (jester.why) return jester.why;
  const p = thought.horror[id] ?? 0;
  if (mind.side === 'evil' && !knowsTeam(c))
    return id === mind.seat
      ? 'My Horror may need me alive.'
      : `${c.name(id)} may be my Horror (${pct(p)}).`;
  const clear = topReason(thought, id, false);
  return clear
    ? `I do not think it is ${c.name(id)} (${pct(p)}): ${clear}.`
    : `I am not sure enough of ${c.name(id)} (${pct(p)}).`;
}

// ------------------------------------------------------------ declarations

export type Declaration = {
  action: 'vigilanteDeclare' | 'magistrateDeclare' | 'hagDeclare';
  /** '' for a pardon, which names nobody. */
  target: string;
};
/**
 * What the seat declares now: a Vigilante's kill, a Magistrate's pardon or
 * the declaration a Vengeful player owes. A null value keeps it for later.
 * Null when it has none to make.
 */
export function declareDecision(
  sight: Sight,
  thought: Thought,
  draw: Draw,
): Decision<Declaration | null> | null {
  const build = (s: Sight, t: Thought) => {
    const c = context(s, t, draw);
    return (
      owed(c) ??
      killing(c) ??
      (c.view.phase === 'dayReview' ? pardoning(c) : null)
    );
  };
  return build(sight, thought)
    ? decide(sight, thought, draw, (s, t) => build(s, t) ?? [], {
        odd: (o) => (o.value ? 0.5 : 0),
      })
    : null;
}
type Declared = Option<Declaration | null>[];
/** The role a seat believes it has today: a Fractured player's is the one it
 * was told last night. */
export const roleToday = ({ mind }: Pick<Sight, 'mind'>) =>
  mind.curse === 'fractured' ? mind.tonight : mind.role;
/** Everybody is offered every declaration. A CPU makes only its own role's,
 * and only while it can act: alive, or woken by a Medium. */
function mine(c: Ctx, role: string) {
  const { mind, view } = c;
  return (
    roleToday(c) === role &&
    (view.players.some((p) => p.id === mind.seat && p.publicAlive) ||
      (mind.woken > 0 && mind.woken === view.night))
  );
}
function owed(c: Ctx): Declared | null {
  const targets = allowedTargets(c.view, 'hagDeclare');
  if (!targets?.length) return null;
  return targets.map((id) => {
    const evil = c.thought.evil[id] ?? 0;
    const reason = topReason(c.thought, id);
    return {
      value: { action: 'hagDeclare', target: id },
      label: c.name(id),
      score: 0.15 + 0.8 * evil,
      why: `${c.name(id)} is Evil with a chance of ${pct(evil)}${reason ? `: ${reason}` : ''}. If they are Good, they die.`,
      on: [id],
      tone: 'against',
    };
  });
}
/** How sure a Vigilante wants to be before the one shot, and why. */
function killBar(c: Ctx): { bar: number; why: string } {
  const { mind, open, view, living } = c;
  const able = atLeast(mind.cpu.skill, 'Skilled');
  // Evil wins with two players left. Every night takes one more.
  const left = living - 2;
  if (left <= 1)
    return { bar: 0.2, why: 'One more death and we lose, so it is now.' };
  let bar = left <= 3 ? 0.4 : left <= 5 ? 0.6 : 0.8;
  let why = 'I can kill once, so I wait until I am surer.';
  if (view.day === 1) {
    // One day of talk makes a suspect look surer than they are.
    bar += 0.16;
    why = 'It is only the first day, so I keep my one kill.';
  }
  // Whoever has told the table what they are is the Horror's next victim.
  const known = claimedRoles(open)[mind.seat] === 'vigilante';
  const doomed = view.leader.target === mind.seat;
  if (able && (known || doomed)) {
    bar -= doomed ? 0.3 : 0.12;
    why = doomed
      ? 'They mean to execute me, so I may not get another day.'
      : 'Evil knows what I am, so I cannot wait for long.';
  }
  // Less able players are sooner convinced.
  return { bar: bar - (able ? 0 : SOONER[mind.cpu.skill]), why };
}
/** A shot and the wait for it are scored on one scale. */
const SHOT = 0.98;
const SOONER: Record<Skill, number> = {
  New: 0.12,
  Casual: 0.06,
  Skilled: 0,
  Expert: 0,
};
function killing(c: Ctx): Declared | null {
  const targets = allowedTargets(c.view, 'vigilanteDeclare');
  if (!targets?.length || !mine(c, 'vigilante')) return null;
  const { thought } = c;
  const options: Declared = targets.map((id) => {
    const p = thought.horror[id] ?? 0;
    const reason = topReason(thought, id);
    return {
      value: { action: 'vigilanteDeclare', target: id },
      label: c.name(id),
      score: SHOT * p,
      why: `${c.name(id)} is the Horror with a chance of ${pct(p)}${reason ? `: ${reason}` : ''}.`,
      on: [id],
      tone: 'against',
    };
  });
  const { bar, why } = killBar(c);
  options.push({
    value: null,
    label: 'wait',
    score: SHOT * Math.max(0.1, bar),
    why,
  });
  return options;
}
function pardoning(c: Ctx): Declared | null {
  const targets = allowedTargets(c.view, 'magistrateDeclare');
  if (!targets?.length || !mine(c, 'magistrate')) return null;
  const doomed = c.view.leader.target;
  const { thought, mind, living } = c;
  const top = Math.max(0.0001, ...Object.values(thought.horror));
  const p = thought.horror[doomed] ?? 0;
  const own = doomed === mind.seat;
  const score = own
    ? 0.85
    : 0.7 * (1 - p / top) +
      0.2 * (WORTH[thought.claims[doomed]] ?? 0) -
      (living <= 3 ? 0.4 : 0);
  return [
    {
      value: { action: 'magistrateDeclare', target: '' },
      label: 'pardon',
      score,
      why: own
        ? 'I am not the Horror.'
        : `${c.name(doomed)} is the Horror with a chance of only ${pct(p)}${
            thought.claims[doomed]
              ? ` and claims the ${nameOfRole(thought.claims[doomed])}`
              : ''
          }.`,
    },
    {
      value: null,
      label: 'stay silent',
      score: 0.5,
      why: `${c.name(doomed)} may well be the Horror (${pct(p)}).`,
    },
  ];
}
