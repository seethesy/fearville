// What each player says. A turn to speak is one choice among claims, or
// silence, for those who will hear it: the whole table, or the few who stand
// together in private. Claims are data; talk-text.ts turns them into
// sentences. The AI Storyteller is given none of this.
import { inventResults, chooseBluff, lastNight, lies } from './bluff.ts';
import { jesterFear, knowsTeam, planFor } from './day.ts';
import { company, known, shared } from './hearing.ts';
import { worthOf } from './night.ts';
import { decide, loudest } from './hunch.ts';
import { atLeast, goesOut, NIGHT } from './lore.ts';
import { ownTeam } from './pact.ts';
import { isDead, nameIn } from './record.ts';
import {
  covered,
  ownRole,
  passingOn,
  results,
  say,
  saidBefore,
  type Ctx,
  type Moment,
  type Say,
} from './share.ts';
import { STYLES } from './style.ts';
import { playsOff } from './tales.ts';
import { invented, ownGround, pretext } from './reasons.ts';
import { claimKey } from './talk-text.ts';
import { suspects, topReason, type Thought } from './think.ts';
import { townIssue } from './truth.ts';
import type {
  Claim,
  Decision,
  Draw,
  Ground,
  HunchKind,
  Sight,
  Skill,
} from './types.ts';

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
    const agreed = planFor(c)?.push;
    const targets = suspects(thought.seems).filter((id) => !ownTeam(c, id));
    return targets
      .filter((id, i) => (i < 3 || id === agreed) && fresh(id))
      .map((id) => {
        const between = playsOff(c, others, id);
        return say(
          c,
          {
            kind: 'accuse',
            target: id,
            of: 'horror',
            ground: pretext(c, thought, c.draw, id),
          },
          0.33 +
            0.7 * (thought.seems[id] ?? 0) +
            0.12 * worthOf(c, id) +
            (id === agreed ? 0.15 : 0) +
            between -
            jesterFear(c, id).off,
          id === agreed
            ? `We agreed to push for ${c.name(id)}.`
            : between
              ? 'They should suspect each other and not us.'
              : `The town should look at ${c.name(id)} and not at us.`,
        );
      });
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
    ground: covered(c, target, ownGround(thought, target)),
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
    const mate = ownTeam(c, id);
    const claim: Claim = { kind: 'defend', target: id };
    if (mind.role === 'guardian' && id === mind.charge)
      list.push(say(c, claim, 0.62, `${c.name(id)} is my ward and must live.`));
    else if (mate) {
      // Whoever defends a caught Horror is looked at next.
      const lost =
        (thought.seems[id] ?? 0) > 0.6 && atLeast(mind.cpu.skill, 'Skilled');
      const apart = planFor(c)?.danger === id;
      list.push(
        say(
          c,
          claim,
          lost ? 0.25 : apart ? 0.35 : 0.5,
          apart
            ? `${c.name(id)} is on my side, but we agreed not to be seen together.`
            : `${c.name(id)} is on my side.`,
        ),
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
    .filter((id) => !ownTeam(c, id))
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
  const { mind } = sight;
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
  const role = d.value?.kind === 'role' ? d.value.role : '';
  // Another role than its usual lie: it has a second story to keep up.
  if (
    role &&
    mind.side === 'evil' &&
    role !== mind.bluff &&
    !mind.tales?.[role]
  )
    mind.tales = { ...mind.tales, [role]: [] };
  if (d.value?.kind !== 'accuse' || !d.hunch) return d;
  const ground = felt(sight, d.value, d.hunch.kind);
  return { ...d, value: { ...d.value, ground } };
}
/** What a player says of an accusation that is a hunch. */
function felt(
  sight: Sight,
  { target, ground }: Extract<Claim, { kind: 'accuse' }>,
  kind: HunchKind,
): Ground | undefined {
  // One that looked almost as good has its reason. So has one that they
  // misremember, unless nobody else would know what they mean.
  if (kind === 'near') return ground;
  if (kind === 'slip' && ground && !invented(sight, target, ground))
    return ground;
  const call = kind === 'follow' && loudest(sight);
  return call ? { kind: 'voice', of: call.by } : { kind: 'hunch' };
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
    accusers: new Set(
      heard.flatMap(({ by, claim }) =>
        claim.kind === 'accuse' && claim.target === mind.seat ? [by] : [],
      ),
    ).size,
    asked: { role: to('ask', 'role'), result: to('ask', 'result') },
  };
  let options = [
    ...ownRole(c),
    ...results(c),
    ...passingOn(c),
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
