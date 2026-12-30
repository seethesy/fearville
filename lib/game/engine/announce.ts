import { UserError } from '../../http/response.ts';
import { riteReady } from '../../rite/engine.ts';
import {
  type DawnChoices,
  type DawnEvent,
  type DawnPlan,
  type DawnTarget,
} from '../dawn-plan.ts';
import { hmsAction } from '../rules/actions.ts';
import { fateweaverFor, preventedBy } from '../rules/death.ts';
import { enqueueDeath, pendingDeath } from '../rules/night.ts';
import { select } from '../rules/fields.ts';
import { dawnWaits } from '../rules/nightfall.ts';
import { awaitingTarget, newTargets, targetField } from '../rules/target.ts';
import {
  role,
  type Command,
  type DeathItem,
  type Field,
  type Game,
  type Player,
} from '../types.ts';
import { automaticWinner, tasks } from './lifecycle.ts';
import { dawnBreaks, phaseCommand } from './phases.ts';
import { rulesFor } from './script.ts';
import { clean, healthy, nameOf, person, requireThat } from './shared.ts';

// The dawn in one action: the night's deaths with the Storyteller's changes,
// everything they set off, and the morning. It runs the same steps as
// resolving each death and then announcing dawn, so a death added by hand
// does exactly what the same death by an attack does.

const HOST = { id: 'host', host: true };
/** The cause of a death the Storyteller adds. */
const BY_HAND = 'Storyteller ruling';
/** An answer that names nobody. */
const NOBODY = 'none';
/** Runs one command of the engine as a step of its own. */
export type RunStep = (c: Command) => string;

export const stepCommand = (g: Game, c: Command, now: number) => {
  const summary = hmsAction(g, HOST, c, now) ?? phaseCommand(g, HOST, c, now);
  requireThat(summary, 'Unknown step.');
  return summary;
};

/**
 * Only the deaths are left tonight, so the dawn can be decided. A retired
 * Bodyguard has to be asked before a death, which one action cannot do.
 */
export const deathsLeft = (g: Game) =>
  g.phase === 'night' &&
  tasks(g).every((t) => t.done || t.key === 'deaths') &&
  !(
    rulesFor(g).bodyguard &&
    g.players.some((p) => p.role === 'bodyguard' && p.alive && !p.departed)
  );

/** Why a player faces death, in one line. */
function whyDies(g: Game, d: DeathItem): string {
  const { cause } = d;
  const guardian = ', the Guardian took ';
  if (cause.includes(guardian))
    return `Takes ${cause.slice(cause.indexOf(guardian) + guardian.length)} as their Guardian`;
  if (d.redirected) return 'Sent here by the Fateweaver';
  const by = role(d.by ?? '')?.name;
  if (by) return `Attacked by the ${by}`;
  if (cause === BY_HAND) return 'Added by you';
  if (cause === 'Hunter') return 'Taken by the Hunter';
  if (cause === 'plague') return 'Dies of the plague';
  if (cause === 'the prophecy') return 'The price of the prophecy';
  if (cause === 'Constellation link') return 'Linked by the Constellation';
  if (['Supernova', 'Werewolf', 'Dreameater'].includes(cause))
    return `Attacked by the ${cause}`;
  return cause[0].toUpperCase() + cause.slice(1);
}

const yesNo = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];
type Picks = Record<string, string>;

/**
 * What this death asks before it can happen, with the answers given so far.
 * A pick that names a player or a role is never filled in. An answer that
 * moves the death to someone else leaves nothing more to ask.
 */
function asksOf(g: Game, d: DeathItem, v: Player, picks: Picks): Field[] {
  const players = g.players
    .filter((p) => !p.departed)
    .map((p) => ({ value: p.id, label: p.name }));
  const fields: Field[] = [];
  rulesFor(g).deathFields(g, d, v, players, fields, []);
  const asks: Field[] = [];
  for (const f of fields) {
    const given = clean(picks[f.key]);
    if (f.key === 'guardian') {
      const guardian = rulesFor(g).guardian!(g, v)!;
      // The rules decide this one, so it stands answered.
      const value = given || 'yes';
      const ask = select(
        f.key,
        `Does ${guardian.name}, their Guardian, die instead?`,
        yesNo,
        value,
        true,
      );
      if (value === 'yes') return [ask];
      asks.push(ask);
    } else if (f.key === 'fateweaver') {
      const weaver = fateweaverFor(g, v)!;
      const wish = weaver.pref && weaver.pref !== v.id;
      const ask = select(
        f.key,
        `${weaver.name} is the Fateweaver beside them. Who dies instead?${wish ? ` They asked for ${nameOf(g, weaver.pref!)}.` : ''}${healthy(weaver) ? '' : ' Their ability fails.'}`,
        [
          ...(f.options ?? []).filter((o) => o.value),
          { value: NOBODY, label: 'Nobody' },
        ],
        given,
        true,
      );
      if (given && given !== NOBODY) return [ask];
      asks.push(ask);
    } else if (f.key.startsWith('link_'))
      asks.push(
        select(
          f.key,
          `${nameOf(g, f.key.slice('link_'.length))} is linked to them. Do they die too?`,
          yesNo,
          given || 'no',
          true,
        ),
      );
    else {
      const options = (f.options ?? []).filter((o) => o.value);
      asks.push({
        ...f,
        label: ASKED[f.key] ?? f.label,
        options,
        value: given,
        required: options.length > 0,
      });
    }
  }
  return asks;
}
const ASKED: Record<string, string> = {
  hunterHaunt: 'Which Haunt dies too?',
  monsterFear: 'Which neighbor is feared next night?',
  zealotRole: 'Which ability do you gain?',
};
/** What the button says while this answer is missing. */
function missingWords(f: Field, v: Player) {
  switch (f.key) {
    case 'hunterHaunt':
      return `Choose the Haunt who dies with ${v.name}.`;
    case 'monsterFear':
      return `Choose which neighbor of ${v.name} is feared.`;
    case 'fateweaver':
      return `Choose who dies instead of ${v.name}, or nobody.`;
    case 'zealotRole':
      return `Choose the ability ${v.name} leaves you.`;
    default:
      return `Choose for ${v.name}: ${f.label}`;
  }
}
/** The answers as `resolveDeath` takes them. */
function answers(asks: Field[]) {
  return Object.fromEntries(
    asks.map(({ key, value }) => [
      key,
      key === 'guardian' || key.startsWith('link_')
        ? value === 'yes'
        : value === NOBODY
          ? ''
          : value,
    ]),
  );
}

/**
 * Works out every death that waits, one after another, with what each sets
 * off. A death that still misses an answer happens without its effects, so
 * the rest can be shown; `announceDawn` never gets that far.
 */
function settleDeaths(
  g: Game,
  { kill, spare, picks }: DawnChoices,
  run: RunStep,
): DawnEvent[] {
  const events: DawnEvent[] = [];
  const step = tasks(g).find((t) => t.key === 'deaths' && !t.done);
  if (step) run({ action: 'night', task: step.key, night: g.night });
  const added = g.players.filter((p) => kill.includes(p.id) && !p.departed);
  const faced = new Set<string>();
  // Every death ends its own turn, and a moved one is never moved again.
  for (let turn = 0; turn < 200; turn++) {
    const d = pendingDeath(g);
    if (!d) {
      const next = added.find((p) => !faced.has(p.id));
      if (!next) return events;
      faced.add(next.id);
      if (next.alive)
        enqueueDeath(g, next.id, BY_HAND, { ready: true, night: true });
      continue;
    }
    const v = person(g, d.player);
    const command = { action: 'resolveDeath', death: d.id };
    if (!v.alive) {
      run(command);
      continue;
    }
    faced.add(v.id);
    const reason = preventedBy(g, d);
    const dies = kill.includes(v.id) || (!reason && !spare.includes(v.id));
    const event: DawnEvent = {
      player: v.id,
      why: whyDies(g, d),
      added: d.cause === BY_HAND || undefined,
      despite: (dies && reason) || undefined,
      asks: [],
      notes: [],
    };
    events.push(event);
    const outcome = dies ? 'kill' : 'spare';
    const override = dies === !!reason;
    if (!dies) {
      event.lives = reason || 'your ruling';
      run({ ...command, outcome, override });
      continue;
    }
    event.asks = asksOf(g, d, v, picks[v.id] ?? {});
    const open = event.asks.find((f) => f.required && !f.value);
    if (open) {
      event.missing = missingWords(open, v);
      g.hms!.deathQueue = g.hms!.deathQueue.filter((x) => x !== d);
      v.alive = false;
      v.nightDeath = g.night;
      continue;
    }
    rulesFor(g).deathNotes(g, d, v, event.notes);
    run({ ...command, outcome, override, ...answers(event.asks) });
    if (v.alive) {
      event.instead = pendingDeath(g)?.player;
      event.notes = [];
    }
  }
  throw new UserError('The deaths never end. Resolve them one at a time.');
}

/**
 * The new targets these deaths ask for, each given as it was picked. Someone
 * who dies tonight too can be nobody's target any more.
 */
function settleTargets(
  g: Game,
  { picks }: DawnChoices,
  run: RunStep,
): DawnTarget[] {
  return awaitingTarget(g).map((p) => {
    const given = clean(picks[p.id]?.target);
    const target = newTargets(g, p).some((q) => q.id === given) ? given : '';
    const ask = targetField(g, p, target);
    if (target) run({ action: 'newTarget', player: p.id, target });
    return { player: p.id, ask };
  });
}

/** The picks of the script's own that these deaths leave. */
function settlePicks(
  g: Game,
  { picks }: DawnChoices,
  run: RunStep,
): DawnTarget[] {
  const own = rulesFor(g).dawnPicks?.(g, picks);
  if (own?.command) run(own.command);
  return own?.asks ?? [];
}

/** What tonight's Doctor, Eclipse or Pastor does for a player not attacked. */
function shieldsOf(g: Game) {
  const by = g.players.find((p) => role(p.role)?.team === 'demon')?.role;
  return Object.fromEntries(
    g.players
      .filter((p) => p.alive && !p.departed)
      .flatMap((p) => {
        const reason = preventedBy(g, {
          id: '',
          player: p.id,
          cause: '',
          ready: true,
          night: true,
          by,
        });
        return reason ? [[p.id, reason]] : [];
      }),
  );
}

/** The dawn these choices lead to, or null while it cannot be decided. */
export function dawnPlan(
  g: Game,
  choices: DawnChoices,
  now: number,
): DawnPlan | null {
  if (!deathsLeft(g)) return null;
  // The Night Rite has no part in the deaths, and the records are not needed.
  const { rite: _rite, ...rest } = g;
  const sim: Game = structuredClone({
    ...rest,
    history: [],
    messages: [],
    log: [],
    decisions: [],
    recaps: [],
    notebooks: {},
  });
  const run = (c: Command) => stepCommand(sim, c, now);
  const events = settleDeaths(sim, choices, run);
  const targets = settleTargets(sim, choices, run);
  const open = targets.find((t) => !t.ask.value);
  const asked = [...targets, ...settlePicks(sim, choices, run)];
  const dead = sim.players.filter((p) => !p.alive);
  // Something still missing holds the announcement up, not the plan.
  const waits = dawnWaits(sim);
  dawnBreaks(sim, now);
  return {
    events,
    ...(asked.length && { targets: asked }),
    announced: sim.dawnAnnouncement?.playerIds ?? [],
    ...(sim.dawnAnnouncement?.comets && {
      comets: sim.dawnAnnouncement.comets,
    }),
    returns: dead.filter((p) => p.alive).map((p) => p.id),
    shields: shieldsOf(g),
    missing:
      events.find((e) => e.missing)?.missing ??
      (open ? `Choose ${nameOf(g, open.player)}’s new target.` : waits || null),
    winner: automaticWinner(sim),
  };
}

const ids = (x: unknown) =>
  Array.isArray(x) ? x.map((id) => clean(id)).filter(Boolean) : [];
/** The choices a command carries, whatever it was sent with. */
export function dawnChoices(c: Command): DawnChoices {
  const picks: DawnChoices['picks'] = {};
  if (c.picks && typeof c.picks === 'object')
    for (const [player, given] of Object.entries(c.picks))
      if (given && typeof given === 'object')
        picks[player] = Object.fromEntries(
          Object.entries(given).map(([key, value]) => [key, clean(value)]),
        );
  return { kill: ids(c.kill), spare: ids(c.spare), picks };
}

/**
 * Announces the dawn with these deaths, all at once. It carries the players
 * the Storyteller saw would be announced, and is refused when the night
 * would now end another way; nobody has died then.
 */
export function announceDawn(
  g: Game,
  c: Command,
  now: number,
  run: RunStep,
): string {
  requireThat(g.phase === 'night', 'It is not night.');
  requireThat(c.night === g.night, 'The night changed. Review the deaths.');
  // A preview answers with the plan, which may still miss an answer.
  if (c.preview) return 'Review the deaths.';
  requireThat(riteReady(g, now), 'The Night Rite window is still open.');
  const choices = dawnChoices(c);
  const plan = dawnPlan(g, choices, now);
  requireThat(plan, 'Night tasks remain.');
  requireThat(!plan.missing, plan.missing ?? '');
  requireThat(
    JSON.stringify([...plan.announced].sort()) ===
      JSON.stringify(ids(c.deaths).sort()),
    'The night’s deaths changed. Review them, then announce the dawn.',
  );
  settleDeaths(g, choices, run);
  settleTargets(g, choices, run);
  settlePicks(g, choices, run);
  return run({ action: 'dawn' });
}
