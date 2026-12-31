import { rulesFor, type SendResult } from '../engine/script.ts';
import { type Game, type Command, type NightResult } from '../types.ts';
import { deliverIntroduction, keepStartInformation } from '../introductions.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  choiceAnswerKey,
} from '../engine/shared.ts';
import {
  type Task,
  hms,
  livingNeighbors,
  isGood,
  clean,
  actorOf,
  ST,
  targetCount,
  TARGETING,
  overridden,
  usageHolder,
  fearUntilDawn,
  targetLifeVerdict,
  mayPass,
  mayPickFewer,
  works,
  nightmareRedirect,
} from './shared.ts';
import { checkPick } from '../eligibility.ts';
import { abilityHints, messageCard } from '../message-card.ts';
import { fearedVisits } from './feared-visits.ts';
import { requireNoPendingDeath, enqueueDeath, visit } from './night.ts';
// Keeps what a finished task came to, for the Storyteller's path of the night.
function came(g: Game, t: Task, result: NightResult) {
  if (!result.untrue) delete result.untrue;
  (g.nightResults ??= {})[t.key] = result;
}
// Resolve the current night task. Returns the Storyteller summary.
export function hmsResolve(g: Game, t: Task, c: Command, now: number): string {
  const s = hms(g);
  requireNoPendingDeath(g);
  const r = t.role;
  if (r === 'minioninfo' || r === 'demoninfo') {
    const text = deliverIntroduction(g, r, now);
    g.done.push(t.key);
    came(g, t, { answer: 'Introduced' });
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
    came(g, t, { to: [victim.id] });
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
    came(g, t, { to: s.deathQueue.map((d) => d.player) });
    const summary = s.deathQueue.length
      ? `Resolve ${s.deathQueue.length} queued death${s.deathQueue.length === 1 ? '' : 's'}.`
      : 'No queued deaths tonight.';
    log(g, summary, now);
    return summary;
  }
  const p = actorOf(g, t.player);
  const choice = g.nightChoices?.[t.key];
  let fine = works(g, t, p);
  const isST = p.id === ST;
  // A Lost Soul (retired) and an Amnesiac get only the raw answer.
  const lost = p.role === 'lostsoul' || p.curse === 'amnesiac';
  // Targets as chosen, then where they actually land.
  const count = targetCount(r, g, p);
  // The Werewolf may pick fewer than 3.
  const chosen = ['target', 'target2', 'target3']
    .slice(0, count)
    .map((k) => clean(c[k]))
    .filter((x, i) => x || !mayPickFewer(r) || i === 0);
  // The Nightmare's redirect is optional, like once-per-game picks.
  const redirecting = r === 'nightmare' && !!s.nightmare?.bound;
  const pass =
    c.pass === true ||
    (count > 0 && chosen.every((x) => !x) && mayPass(g, r, p));
  const hits = chosen.slice();
  let redirectNote = '';
  let movedNote = '';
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
    // An Evil visit to the Body Double's player goes to the Body Double, and
    // one to Vayu where Vayu sends it. The player is not told.
    hits.forEach((h, i) => {
      const to = rulesFor(g).redirect?.(g, p, r, h);
      if (!to) return;
      hits[i] = to.id;
      movedNote += ` ${rulesFor(g).redirectedBy}: the visit to ${nameOf(g, h)} goes to ${to.name} instead.`;
    });
    // A Wraith may choose not to be detected visiting.
    const hidden = r === 'wraith' && c.hidden === true;
    // Choosing where the haunted player's visit goes isn't a visit, and what a
    // player Wukong visited would learn belongs to that visit.
    if (TARGETING.includes(r) && !redirecting && !t.lesson)
      hits.forEach((h) => visit(g, p.id, h, r, hidden));
  }
  const H = hits.map((h) => g.players.find((q) => q.id === h)!);
  // A visit to the player Phobos sits on fears the visitor before their
  // ability resolves (hidden visits count). The fear ends at dawn.
  if (
    !redirecting &&
    !t.lesson &&
    fearedVisits(g, p, r).some((x) => hits.includes(x.target))
  ) {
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
  // that card, so it shows there too. A step Wukong's opened belongs to theirs.
  const asked = t.from ?? t.key;
  const onCard = g.nightChoiceTasks?.some((x) => x.key === asked);
  const send: SendResult = (text, parts, raw) => {
    const [delivered, shown] = lost && raw ? raw : [text, parts];
    if (!isST) {
      message(g, p.id, delivered, now);
      // Hints name the ability's terms, so a player who must not learn their
      // ability gets none.
      if (shown)
        g.messages.at(-1)!.card = messageCard(
          `Night ${g.night}`,
          shown,
          lost ? [] : abilityHints(r),
        );
      if (onCard) g.messages.at(-1)!.answers = choiceAnswerKey(g, p, asked);
      else keepStartInformation(g, p.id, t.key, delivered);
    }
    info = delivered;
  };
  // An adopted ability spends the source player's uses. What a player would
  // learn spends nothing.
  const holder = isST ? p : t.lesson ? {} : usageHolder(g, p, r);
  const once = () => {
    if (isST) s.stUsed = true;
    else holder.used = true;
  };
  const result: NightResult = pass
    ? { passed: true }
    : chosen.length
      ? { to: chosen }
      : {};
  summary = rulesFor(g).resolve(g, t, c, now, {
    r,
    hits,
    shown: chosen.map((h) => g.players.find((q) => q.id === h)!),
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
    came: (more) => Object.assign(result, more),
  });
  g.done.push(t.key);
  came(g, t, result);
  const text =
    summary +
    redirectNote +
    movedNote +
    (overridden(c) ? ' Storyteller override.' : '');
  log(g, t.name + ': ' + text, now);
  return info && !isST
    ? `Send privately to ${p.name}:\n${info}${redirectNote}${movedNote ? `\nStoryteller only:${movedNote}` : ''}`
    : text;
}
