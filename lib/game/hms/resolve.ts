// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: the Nightmare's redirect is applied when the ability
//      resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Death, then triggers: Priest self-revival, Celestial execution,
//      Nightmare execution, the Vengeful curse.
// Retired roles (Fateweaver, Constellation, Zealot, Moonshiner) keep their
// death handling only for tables saved mid-game.
import { type Game, type Command } from '../types.ts';
import { deliverIntroduction } from '../introductions.ts';
import { isHof, hofResolve, bodyDoubleFor } from '../hof.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  choiceAnswerKey,
} from '../engine.ts';
import {
  type Task,
  hms,
  livingNeighbors,
  isGood,
  clean,
  actorOf,
  ok,
  ST,
  targetCount,
  TARGETING,
  overridden,
  usageHolder,
  fearUntilDawn,
  targetLifeVerdict,
  nightmareRedirect,
} from './shared.ts';
import { checkPick } from '../eligibility.ts';
import { requireNoPendingDeath, enqueueDeath, visit } from './night.ts';
import { resolveAbility } from './abilities.ts';
// Resolve the current night task. Returns the Storyteller summary.
export function hmsResolve(g: Game, t: Task, c: Command, now: number): string {
  const s = hms(g);
  requireNoPendingDeath(g);
  const r = t.role;
  if (r === 'minioninfo' || r === 'demoninfo') {
    const text = deliverIntroduction(g, r, now);
    g.done.push(t.key);
    return text;
  }
  if (r === 'plague') {
    const inf = s.infected!;
    const victim = person(g, inf.target);
    // Only actual Good living neighbors are feared (a
    // Sinful Villager is Good), for tonight, even if the death is prevented.
    // An infection on a dead player has expired.
    const near = victim.alive
      ? livingNeighbors(g, victim).filter((n) => isGood(n))
      : [];
    for (const n of near) fearUntilDawn(g, n);
    delete s.infected;
    g.done.push(t.key);
    // The plague is a protectable death attempt, resolved with the
    // night's other deaths so the Eclipse can still save the victim.
    if (victim.alive) enqueueDeath(g, victim.id, 'plague');
    const summary = `The plague will claim ${victim.name} with tonight’s deaths unless they are saved. Feared tonight: ${near.map((n) => n.name).join(', ') || 'nobody'}.`;
    log(g, summary, now);
    return summary;
  }
  if (r === 'deaths') {
    s.deathQueue.forEach((d) => (d.ready = true));
    g.done.push(t.key);
    const summary = s.deathQueue.length
      ? `Resolve ${s.deathQueue.length} queued death${s.deathQueue.length === 1 ? '' : 's'}.`
      : 'No queued deaths tonight.';
    log(g, summary, now);
    return summary;
  }
  const p = actorOf(g, t.player);
  const choice = g.nightChoices?.[t.key];
  let fine = ok(p);
  const isST = p.id === ST;
  // A Lost Soul (retired) and an Amnesiac get only the raw answer.
  const lost = p.role === 'lostsoul' || p.curse === 'amnesiac';
  // Targets as chosen, then where they actually land.
  const count = targetCount(r, g, p);
  // The Werewolf may pick fewer than 3.
  const chosen = ['target', 'target2', 'target3']
    .slice(0, count)
    .map((k) => clean(c[k]))
    .filter((x, i) => x || !['werewolf', 'supernova'].includes(r) || i === 0);
  // The Nightmare's redirect is optional, like once-per-game picks.
  const redirecting = r === 'nightmare' && !!s.nightmare?.bound;
  const pass =
    c.pass === true ||
    (count > 0 &&
      chosen.every((x) => !x) &&
      (redirecting ||
        [
          'gravedigger',
          'priest',
          'necromancer',
          'medium',
          'exorcist',
          'hexer',
          'quasar',
          'comet',
          'illomen',
          'mortician',
        ].includes(r)));
  const hits = chosen.slice();
  let redirectNote = '';
  let doubleNote = '';
  if (count && !pass) {
    requireThat(
      chosen.every((x) => g.players.some((q) => q.id === x)),
      `Choose ${count === 1 ? 'the target' : count + ' targets'}.`,
    );
    requireThat(
      new Set(chosen).size === chosen.length,
      'Choose different players.',
    );
    // Where tonight's Nightmare redirect lands isn't the haunted player's
    // pick, so it skips the life rule (it lands, then fails).
    const landing =
      r !== 'nightmare' && s.nightmare?.bound === p.id
        ? nightmareRedirect(g)
        : undefined;
    for (const id of chosen)
      if (id !== landing) checkPick(targetLifeVerdict(r, person(g, id)), c);
    const original = [choice?.target, choice?.target2, choice?.target3].slice(
      0,
      count,
    );
    if (original.some((target, i) => target && target !== hits[i]))
      redirectNote = ` Redirected privately: ${original
        .map((target, i) =>
          target && target !== hits[i]
            ? `${nameOf(g, target)} → ${nameOf(g, hits[i])}`
            : '',
        )
        .filter(Boolean)
        .join(', ')}.`;
    // Horrors of Fearville: an Evil visit to the Body Double's player goes to
    // the Body Double instead. The player is not told.
    if (isHof(g))
      hits.forEach((h, i) => {
        const bd = bodyDoubleFor(g, p, r, h);
        if (!bd) return;
        hits[i] = bd.id;
        doubleNote += ` Body Double: the visit to ${nameOf(g, h)} goes to ${bd.name} instead.`;
      });
    // A Wraith may choose not to be detected visiting.
    const hidden = r === 'wraith' && c.hidden === true;
    // Choosing where the haunted player's visit goes isn't a visit.
    if (TARGETING.includes(r) && !redirecting)
      hits.forEach((h) => visit(g, p.id, h, r, hidden));
  }
  const H = hits.map((h) => g.players.find((q) => q.id === h)!);
  // A Good player who visits the Black Hole's player tonight is
  // feared before their ability resolves (hidden visits count).
  const hole = s.blackhole;
  if (
    !isST &&
    hole?.night === g.night &&
    TARGETING.includes(r) &&
    !redirecting &&
    isGood(p) &&
    hits.includes(hole.target)
  ) {
    // The fear ends at dawn.
    fearUntilDawn(g, p);
    fine = false;
  }
  // Who the player believes they visited: a redirected player isn't told
  // (the Nightmare).
  const picked = [choice?.target, choice?.target2, choice?.target3];
  const told = H.map((q, i) => g.players.find((x) => x.id === picked[i]) ?? q);
  let info = '';
  let summary = '';
  // The answer to a choice the player made on their Tonight card names
  // that card, so it shows there too.
  const card = g.nightChoiceTasks?.some((x) => x.key === t.key);
  const send = (text: string, minimal = text) => {
    const delivered = lost ? minimal : text;
    if (!isST) {
      message(g, p.id, delivered, now);
      if (card) g.messages.at(-1)!.answers = choiceAnswerKey(g, p, t.key);
    }
    info = delivered;
  };
  // An adopted ability spends the source player's uses.
  const holder = isST ? p : usageHolder(g, p, r);
  const once = () => {
    if (isST) s.stUsed = true;
    else holder.used = true;
  };
  if (isHof(g))
    summary = hofResolve(g, t, c, {
      p,
      H,
      shown: chosen.map((h) => g.players.find((q) => q.id === h)!),
      choice,
      fine,
      pass,
      send: (text) => send(text),
      once,
      now,
    });
  summary = resolveAbility(g, t, c, now, {
    r,
    hits,
    s,
    p,
    fine,
    send,
    H,
    told,
    summary,
    get info() {
      return info;
    },
    choice,
    isST,
    pass,
    once,
    holder,
    count,
  });
  g.done.push(t.key);
  const text =
    summary +
    redirectNote +
    doubleNote +
    (overridden(c) ? ' Storyteller override.' : '');
  log(g, t.name + ': ' + text, now);
  return info && !isST
    ? `Send privately to ${p.name}:\n${info}${redirectNote}${doubleNote ? `\nStoryteller only:${doubleNote}` : ''}`
    : text;
}
