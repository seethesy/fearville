// What scripts/compare-balance.mjs counts in each game, and how it compares
// two versions of the code over the same deals.

/** What a game came to, from its deal, its events and its ending. */
export function summaryOf(dealt, events, ending, checks) {
  const seatOf = (role) => dealt.find((p) => p.role === role)?.seat ?? '';
  const jester = seatOf('jester');
  const won = (seat) => !!seat && !!ending.neutral?.includes(seat);
  const curses = events.filter(
    (e) => e.type === 'visit' && e.role === 'hexer' && e.targets.length,
  );
  const landed = curses.filter((e) => curseHeld(events, e));
  const shots = events.filter(
    (e) => e.type === 'declare' && e.what === 'kill' && e.target,
  );
  return {
    deal: dealt.map((p) => `${p.role}/${p.curse}`).join(' '),
    finished: ending.kind === 'won',
    failed: checks.failed.map((f) => `${f.check}: ${f.found}`),
    checks: checks.tried,
    good: +(ending.winner === 'good'),
    evil: +(ending.winner === 'evil'),
    jester: +(ending.winner === 'jester'),
    hasJester: +!!jester,
    executioner: +won(seatOf('executioner')),
    hasExecutioner: +!!seatOf('executioner'),
    days: Math.max(...events.map((e) => e.cycle)),
    executions: events.filter((e) => e.type === 'execution' && e.seat).length,
    shots: shots.length,
    dayOneShots: shots.filter((e) => e.cycle === 1).length,
    hexer: +!!seatOf('hexer'),
    unusedCurse: +(!!seatOf('hexer') && !curses.length),
    wastedCurse: curses.length - landed.length,
    clashes: evilClashes(dealt, events),
    ...town(dealt, events),
  };
}

// A curse did its work if its player was still alive a day later.
function curseHeld(events, { targets, cycle }) {
  return !events.some(
    (e) =>
      ((e.type === 'death' && e.died) || (e.type === 'execution' && e.seat)) &&
      e.seat === targets[0] &&
      e.cycle <= cycle,
  );
}

const HORRORS = ['monster', 'wraith', 'ghoul'];
const EVIL = ['basilisk', 'hexer', 'succubus', 'banshee', 'sphinx', ...HORRORS];
const NEUTRAL = ['jester', 'executioner', 'guardian', 'juror', 'survivor'];
/** Pairs of Evil players who told the table they hold the same role. */
function evilClashes(dealt, events) {
  const evil = new Set(
    dealt.filter((p) => EVIL.includes(p.role)).map((p) => p.seat),
  );
  const claims = new Map();
  for (const e of events)
    if (e.type === 'say' && evil.has(e.seat) && e.claim && !e.room) {
      if (e.claim.kind === 'role') claims.set(e.seat, e.claim.role);
      else if (e.claim.kind === 'result' && !claims.has(e.seat))
        claims.set(e.seat, e.claim.result.ability);
    }
  const roles = [...claims.values()];
  return roles.length - new Set(roles).size;
}

/**
 * How the town comes to its executions: whom they hit, next to a pick at
 * random among the living, what Good says of itself and by what it accuses,
 * and how often players talk in private. Logs from before there was private
 * talk have none, and there an accusation's reason is in its Why alone.
 */
function town(dealt, events) {
  const role = new Map(dealt.map((p) => [p.seat, p.role]));
  const living = new Set(role.keys());
  const good = new Set(
    dealt
      .filter((p) => ![...EVIL, ...NEUTRAL].includes(p.role))
      .map((p) => p.seat),
  );
  const named = new Set();
  const n = {
    hits: 0,
    luck: 0,
    goodLiving: 0,
    goodNamed: 0,
    accusations: 0,
    borrowed: 0,
    talks: 0,
    discoveries: 0,
  };
  for (const e of events) {
    if (e.type === 'phase' && e.phase === 'discovery') n.discoveries++;
    if (e.type === 'phase' && e.phase === 'night' && e.cycle === 2)
      for (const seat of living)
        if (good.has(seat)) {
          n.goodLiving++;
          n.goodNamed += +named.has(seat);
        }
    if (e.type === 'join' && e.begins) n.talks++;
    if (e.type === 'say' && e.claim?.kind === 'role' && !e.room)
      named.add(e.seat);
    if (e.type === 'say' && e.claim?.kind === 'accuse' && good.has(e.seat)) {
      n.accusations++;
      n.borrowed += +isBorrowed(e);
    }
    if (e.type === 'execution' && e.seat) {
      living.add(e.seat);
      n.hits += +HORRORS.includes(role.get(e.seat));
      n.luck += 1 / living.size;
      living.delete(e.seat);
    }
    if (e.type === 'death' && e.died) living.delete(e.seat);
  }
  return n;
}
const isBorrowed = ({ claim, choice }) =>
  claim.ground
    ? claim.ground.kind === 'voice'
    : /accuses them/.test(choice?.why ?? '');

const all = () => 1;
/** Every figure: what is counted, out of what. */
export const FIGURES = {
  good: { name: 'Good wins', of: all, count: (g) => g.good },
  evil: { name: 'Evil wins', of: all, count: (g) => g.evil },
  jester: { name: 'Jester wins', of: all, count: (g) => g.jester },
  executioner: {
    name: 'Executioner wins',
    of: all,
    count: (g) => g.executioner,
  },
  goodShare: {
    name: 'Good, without Jester wins',
    of: (g) => 1 - g.jester,
    count: (g) => g.good,
  },
  jesterShare: {
    name: 'Jester wins, when in play',
    of: (g) => g.hasJester,
    count: (g) => g.jester,
  },
  executionerShare: {
    name: 'Executioner wins, when in play',
    of: (g) => g.hasExecutioner,
    count: (g) => g.executioner,
  },
  days: { name: 'Days', of: all, count: (g) => g.days, plain: true },
  executions: {
    name: 'Executions',
    of: all,
    count: (g) => g.executions,
    plain: true,
  },
  dayOneShots: {
    name: 'Vigilante shots on day 1',
    of: (g) => g.shots,
    count: (g) => g.dayOneShots,
  },
  unusedCurse: {
    name: 'Curse never used',
    of: (g) => g.hexer,
    count: (g) => g.unusedCurse,
  },
  wastedCurse: {
    name: 'Cursed player dead within a day',
    of: (g) => g.hexer,
    count: (g) => g.wastedCurse,
  },
  clashes: {
    name: 'Games where two Evil players claim one role',
    of: all,
    count: (g) => +(g.clashes > 0),
  },
  hits: {
    name: 'Executions that hit the Horror',
    of: (g) => g.executions,
    count: (g) => g.hits,
  },
  luck: {
    name: 'A random living player is the Horror',
    of: (g) => g.executions,
    count: (g) => g.luck,
  },
  aim: {
    name: 'Executions better than a random pick by',
    of: (g) => g.executions,
    count: (g) => g.hits - g.luck,
  },
  named: {
    name: 'Living Good who named their role to all by night 2',
    of: (g) => g.goodLiving,
    count: (g) => g.goodNamed,
  },
  borrowed: {
    name: 'Good accusations that rest on somebody else’s',
    of: (g) => g.accusations,
    count: (g) => g.borrowed,
  },
  talks: {
    name: 'Private conversations in a Discovery',
    of: (g) => g.discoveries,
    count: (g) => g.talks,
    plain: true,
  },
};

const sum = (list) => list.reduce((a, b) => a + b, 0);
const share = (games, { of, count }) => {
  const total = sum(games.map(of));
  return total ? sum(games.map(count)) / total : null;
};
// How far each game pulls the share: a ratio is as sure as these are alike.
function pulls(games, figure) {
  const r = share(games, figure);
  const mean = sum(games.map(figure.of)) / games.length;
  return games.map((g) => (figure.count(g) - r * figure.of(g)) / mean);
}
const spread = (list) => {
  const mean = sum(list) / list.length;
  return Math.sqrt(
    sum(list.map((x) => (x - mean) ** 2)) / (list.length - 1) / list.length,
  );
};
/** 95 of 100 such samples come within this many standard errors. */
const SURE = 1.96;

/**
 * One figure before and after, over the same deals in the same order. The
 * margin is that of the difference, game by game, so what the two versions
 * share does not blur it. `clear` is false for a difference inside it.
 */
export function compared(before, after, figure) {
  const a = share(before, figure);
  const b = share(after, figure);
  const of = [before, after].map((games) => sum(games.map(figure.of)));
  if (a === null || b === null)
    return {
      before: a,
      after: b,
      of,
      change: null,
      margin: null,
      clear: false,
    };
  const was = pulls(before, figure);
  const change = b - a;
  const margin = SURE * spread(pulls(after, figure).map((x, i) => x - was[i]));
  return {
    before: a,
    after: b,
    of,
    change,
    margin,
    /** The margin of the second figure alone. */
    own: SURE * spread(pulls(after, figure)),
    clear: Math.abs(change) > margin,
  };
}
const table = (before, after) =>
  Object.fromEntries(
    Object.entries(FIGURES).map(([key, f]) => [
      key,
      compared(before, after, f),
    ]),
  );

/** One table size: its figures, and whatever makes them worth less. */
export function sized({ script, players }, before, after) {
  const other = before.filter((g, i) => g.deal !== after[i]?.deal).length;
  return {
    script,
    players,
    games: after.length,
    figures: table(before, after),
    checks: sum(after.map((g) => g.checks)),
    problems: [
      other &&
        `${script} ${players}: ${other} deals differ between the versions`,
      ...after.flatMap((g, i) => [
        ...g.failed.map((f) => `${script} ${players}, game ${i}: ${f}`),
        !g.finished && `${script} ${players}, game ${i}: stuck`,
      ]),
    ].filter(Boolean),
  };
}

// ------------------------------------------------------------ the targets

/** Sizes where Good is behind already. */
const WEAK = ['horrors 7', 'horrorsPlus 8', 'horrorsPlus 11'];
const verdict = (met, missed) => (met ? 'met' : missed ? 'missed' : 'unclear');
/** A share against the most it may be, with its own margin. */
const atMost = (c, most) =>
  verdict(c.after + c.own <= most, c.after - c.own > most);
const say = (n, plain) =>
  n === null ? 'none' : plain ? n.toFixed(1) : `${(n * 100).toFixed(1)}%`;
const signed = (n, plain) => `${n > 0 ? '+' : ''}${say(n, plain)}`;

/** The size whose executions have to beat a random pick. */
const AIMED = 8;
/** What Good should win, Jester wins left out. */
const FAIR = [0.45, 0.55];
/** Sizes where Good wins less or more than that, and how sure it is. */
export const uneven = (sizes) =>
  sizes.flatMap(({ script, players, games, figures }) => {
    const { before, after, own } = figures.goodShare;
    const [least, most] = FAIR;
    if (after === null || (after >= least && after <= most)) return [];
    const sure = after < least ? after + own < least : after - own > most;
    return [{ script, players, games, before, after, own, sure }];
  });

/** Each target for each size it is about: met, missed or unclear. */
export function targets(sizes) {
  const rows = [];
  for (const { script, players, figures, games } of sizes) {
    const at = `${script} ${players}`;
    const add = (target, result, c, note = '') =>
      rows.push({
        at,
        target,
        result,
        games: Math.round(c.of[1]),
        figure: `${say(c.before)} before, ${say(c.after)} after${note}`,
      });
    const j = figures.jesterShare;
    if (j.of[1]) {
      const fair = 1 / players;
      // About as often: within half as much again of one player's share.
      add(
        'The Jester wins about as often as one player should',
        atMost(j, fair * 1.5),
        j,
        `, one player’s share is ${say(fair)}`,
      );
    }
    const shots = figures.dayOneShots;
    if (shots.of[1])
      add(
        'At most half of Vigilante shots on day 1',
        atMost(shots, 0.5),
        shots,
      );
    if (players >= 7)
      add(
        'Two Evil players never claim one role by accident',
        verdict(figures.clashes.after === 0, true),
        { ...figures.clashes, of: [games, games] },
      );
    const { aim, hits, luck } = figures;
    if (players === AIMED && aim.after !== null)
      rows.push({
        at,
        target: 'The town’s execution beats a random pick',
        result: verdict(aim.after - aim.own > 0, aim.after + aim.own <= 0),
        games,
        figure: `${say(hits.before)} against ${say(luck.before)} before, ${say(hits.after)} against ${say(luck.after)} after: ${signed(aim.after)} ± ${say(aim.own)}`,
      });
    if (WEAK.includes(at)) {
      const g = figures.goodShare;
      add(
        'Good is no worse off than before',
        verdict(g.change >= 0, g.clear),
        g,
        `, change ${say(g.change)} within ${say(g.margin)}`,
      );
    }
  }
  return rows;
}

const TITLES = { horrors: 'Standard', horrorsPlus: 'Plus' };
/** The whole comparison as Markdown. */
export function report(sizes, { before, after }) {
  const rows = sizes.flatMap(({ script, players, figures, games }) =>
    Object.entries(FIGURES).map(([key, f]) => {
      const c = figures[key];
      const found =
        c.change === null
          ? 'not in play'
          : c.clear
            ? 'clear'
            : c.change === 0 && !c.margin
              ? 'same'
              : 'unclear';
      return `| ${TITLES[script]} ${players} | ${games} | ${f.name} | ${say(c.before, f.plain)} | ${say(c.after, f.plain)} | ${c.change === null ? '' : `${signed(c.change, f.plain)} ± ${say(c.margin, f.plain)}`} | ${found} |`;
    }),
  );
  const broken = sizes.flatMap((s) => s.problems);
  const odd = uneven(sizes);
  return [
    '# Balance of two versions over the same deals',
    '',
    `Before: ${before}.`,
    '',
    `After: ${after}.`,
    '',
    'A change is clear when it is larger than its margin, which holds for 95 of 100 samples of this size.',
    '',
    '## Targets',
    '',
    '| Table | Target | Result | Games it is in | Figures |',
    '| --- | --- | --- | --- | --- |',
    ...targets(sizes).map(
      (t) =>
        `| ${t.at.replace(/^\w+/, (s) => TITLES[s])} | ${t.target} | **${t.result}** | ${t.games} | ${t.figure} |`,
    ),
    '',
    `## Sizes where Good wins less than ${say(FAIR[0])} or more than ${say(FAIR[1])}`,
    '',
    ...(odd.length
      ? [
          'Jester wins are left out.',
          '',
          '| Table | Games | Before | After | Outside by more than the margin |',
          '| --- | --- | --- | --- | --- |',
          ...odd.map(
            (o) =>
              `| ${TITLES[o.script]} ${o.players} | ${o.games} | ${say(o.before)} | ${say(o.after)} ± ${say(o.own)} | ${o.sure ? 'yes' : 'no'} |`,
          ),
        ]
      : ['None.']),
    '',
    '## Every figure',
    '',
    '| Table | Games | Figure | Before | After | Change | |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    '## Rules',
    '',
    `${sum(sizes.map((s) => s.checks)).toLocaleString('en')} checks of rules and secrets. ${broken.length ? `${broken.length} problems:` : 'No game broke one and every game finished.'}`,
    ...broken.map((b) => `- ${b}`),
    '',
  ].join('\n');
}
