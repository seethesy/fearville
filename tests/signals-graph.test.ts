import assert from 'node:assert/strict';
import test from 'node:test';
import {
  heatOf,
  project,
  PROVEN_CLASSES,
  TRIAL_SETTINGS,
  TRIED_CLASSES,
  type Projection,
} from '../lib/game/signals/graph.ts';
import {
  observe,
  SignalMemory,
  type Heard,
  type Observation,
} from '../lib/game/signals/observe.ts';
import { provenOn, reliable } from '../lib/game/signals/report.ts';
import { evaluate } from '../lib/game/signals/evaluate.ts';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { drawsFor, pickOne } from '../lib/game/cpu/draw.ts';
import { labeled, labelRoles, people } from './claims-report.ts';

const NAMES = ['Alex', 'Bo', 'Cyrus', 'Dana', 'Edda', 'Finn', 'Gale', 'Ines'];
const seat = (name: string) => 's' + (NAMES.indexOf(name) + 1);

/** A table's talk, day by day, and the graph a night reads from it. */
class Talk {
  g: Game;
  heard: Observation[] = [];
  private n = 0;
  constructor(names = NAMES) {
    this.g = newGame('TALK', 'Storyteller');
    this.g.players = names.map((name, i) => ({
      ...newPlayer(name, i + 1),
      id: 's' + (i + 1),
    }));
  }
  /** Everybody at the table then hears it, except whoever is `away`. */
  hear(
    day: number,
    m: Heard,
    table = this.g.players.map((p) => p.id),
    away = '',
  ) {
    const at = {
      round: 'r1',
      transcript: 't1',
      consent: 1,
      phase: 'discussion',
      day,
      seats: table,
      audience: table.filter((id) => id !== away),
    };
    this.g.night = day;
    this.heard.push(...observe(this.g, at, m, this.heard));
    return this;
  }
  say(day: number, who: string, text: string, table?: string[], away?: string) {
    return this.hear(
      day,
      { id: 'm' + ++this.n, from: seat(who), text },
      table,
      away,
    );
  }
  night(night: number, heard: readonly Observation[] = this.heard): Projection {
    this.g.phase = 'night';
    this.g.night = night;
    return project(this.g, heard, TRIAL_SETTINGS)!;
  }
}
const weights = (p: Projection) =>
  p.edges.map((e) => [e.speaker, e.side, e.subject, e.weight]);

void test('saying it again adds nothing that day and little on the next', () => {
  const t = new Talk().say(1, 'Alex', 'Bo is evil');
  assert.deepEqual(weights(t.night(2)), [
    [seat('Alex'), 'oppose', seat('Bo'), 0.2],
  ]);
  for (const text of ['Bo is evil', 'I think Bo is evil', 'Bo is the Horror'])
    t.say(1, 'Alex', text);
  assert.equal(t.night(2).edges[0].weight, 0.2);
  // Yesterday's word counts for seven tenths, until the cap.
  assert.equal(t.night(3).edges[0].weight, 0.14);
  t.say(2, 'Alex', 'Bo is evil');
  assert.equal(t.night(3).edges[0].weight, 0.25);
  for (const day of [3, 4, 5]) t.say(day, 'Alex', 'Bo is evil');
  assert.equal(t.night(6).edges[0].weight, 0.25);
});

void test('passing on what somebody said makes no second witness', () => {
  const t = new Talk().say(1, 'Alex', 'Bo is evil');
  const alone = weights(t.night(2));
  t.say(1, 'Cyrus', 'Alex said Bo is evil')
    .say(1, 'Dana', 'Alex says Bo is evil')
    .say(1, 'Edda', '“Bo is evil”');
  assert.deepEqual(weights(t.night(2)), alone);
});

void test('one voice is never a controversy of its own', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Alex', 'Bo is not evil');
  assert.deepEqual(weights(t.night(2)), [
    [seat('Alex'), 'support', seat('Bo'), 0.2],
  ]);
  assert.deepEqual(t.night(2).controversies, []);
  // Neither is a player who answers their accusers.
  const denied = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Bo', 'I am not evil');
  assert.deepEqual(denied.night(2).controversies, []);
});

void test('a crowd on one side is no controversy, and heat has a ceiling', () => {
  const t = new Talk();
  for (const who of NAMES.filter((n) => n !== 'Bo'))
    for (let i = 0; i < 9; i++) t.say(1, who, 'Bo is evil');
  const crowd = t.night(2);
  assert.equal(crowd.edges.length, 7);
  assert.deepEqual(crowd.controversies, []);
  // One dissenter makes one, as strong as that one voice.
  const t2 = new Talk().say(1, 'Alex', 'Bo is not evil');
  for (const who of NAMES.slice(2)) t2.say(1, who, 'Bo is evil');
  assert.deepEqual(t2.night(2).controversies, [
    {
      id: 'controversy:' + seat('Bo'),
      subject: seat('Bo'),
      support: 0.2,
      oppose: 1,
      heat: 0.4,
    },
  ]);
});

void test('taking it back removes that side and brings no older one back', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil');
  assert.equal(heatOf(t.night(2), seat('Bo')), 0.4);
  t.say(1, 'Alex', 'I take that back');
  assert.deepEqual(weights(t.night(2)), [
    [seat('Cyrus'), 'support', seat('Bo'), 0.2],
  ]);
  assert.deepEqual(t.night(2).controversies, []);
  // Accused, then defended, then took the defense back: no side at all.
  const turned = new Talk()
    .say(1, 'Dana', 'Bo is not evil')
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Alex', 'Bo is not evil')
    .say(1, 'Alex', 'I take that back');
  assert.deepEqual(weights(turned.night(2)), [
    [seat('Dana'), 'support', seat('Bo'), 0.2],
  ]);
});

void test('taking it back counts though one player was away, and nothing else said then does', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil');
  const away = (text: string, who = 'Alex') =>
    t.say(2, who, text, undefined, seat('Finn'));
  away('Dana is evil', 'Edda');
  assert.equal(heatOf(t.night(3), seat('Bo')) > 0, true);
  // It names the player who is away as well as any other.
  away('I take back what I said about Finn');
  assert.equal(heatOf(t.night(3), seat('Bo')) > 0, true);
  away('I take back what I said about Bo. Dana is evil.');
  assert.deepEqual(
    t.night(3).edges.map((e) => [e.speaker, e.side, e.subject]),
    [[seat('Cyrus'), 'support', seat('Bo')]],
  );
});

void test('no retraction ever makes anybody more contested', () => {
  // That reading of a message is not proven, so it may only lower a count.
  const lines = [
    'Bo is evil',
    'Bo is not evil',
    'Dana is evil',
    'Dana is not evil',
  ];
  for (let i = 0; i < 200; i++) {
    const draw = drawsFor('retractions', 'game ' + i);
    const t = new Talk();
    for (let k = 0; k < 14; k++) {
      const day = 1 + Math.floor(k / 7);
      const who = pickOne(NAMES.slice(0, 5), draw('who' + k));
      const before = draw('back' + k) < 0.25 ? t.night(day + 1) : null;
      t.say(
        day,
        who,
        before ? 'I take that back' : pickOne(lines, draw('line' + k)),
      );
      if (!before) continue;
      const after = t.night(day + 1);
      for (const id of [seat('Bo'), seat('Dana')])
        assert.ok(heatOf(after, id) <= heatOf(before, id), `${i}/${k}`);
    }
  }
});

void test('what was said stands whatever a player turns out to be', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil');
  const before = t.night(2);
  for (const p of t.g.players)
    Object.assign(p, {
      role: p.id === seat('Bo') ? 'monster' : 'doctor',
      alive: false,
      publicAlive: false,
      drunk: true,
      curse: 'drunk',
    });
  assert.deepEqual(t.night(2), before);
});

void test('a night reads only the days before it, however often it asks', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil');
  const frozen = t.night(2);
  // Said later, sent again, changed on the way, or nothing to do with it.
  t.say(2, 'Dana', 'Bo is not evil').say(2, 'Edda', 'Bo is evil');
  t.hear(1, { id: 'm1', from: seat('Alex'), text: 'Dana is evil' });
  t.hear(1, { id: 'm2', from: seat('Dana'), text: 'Bo is evil' });
  for (let i = 0; i < 40; i++)
    t.say(1, NAMES[i % 8], ['lol', 'who has the snacks?', '!!!!', '…'][i % 4]);
  assert.deepEqual(t.night(2), frozen);
  assert.deepEqual(t.night(2, [...t.heard, ...t.heard]), frozen);
  assert.notEqual(t.night(3).watermark, frozen.watermark);
  t.g.phase = 'discussion';
  assert.equal(project(t.g, t.heard), null);
});

void test('only what every player still at the table could read counts', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil');
  const some = t.g.players.slice(0, 6).map((p) => p.id);
  t.say(1, 'Dana', 'Edda is evil', some).say(
    1,
    'Alex',
    'Edda is not evil',
    some,
  );
  const p = t.night(2);
  assert.deepEqual(
    p.controversies.map((c) => c.subject),
    [seat('Bo')],
  );
  // Somebody leaves: the table that heard it is no longer the one playing.
  t.g.players[7].departed = true;
  assert.deepEqual(t.night(2).edges, []);
  assert.deepEqual(t.night(2).controversies, []);
});

void test('an unclear name or an unproven kind of statement is no evidence', () => {
  const twins = new Talk([
    'Sam R',
    'Sam T',
    'Cyrus',
    'Dana',
    'Edda',
    'Finn',
    'Gale',
    'Ines',
  ]);
  twins.hear(1, { id: 'a', from: 's3', text: 'Sam is evil' });
  twins.hear(1, { id: 'b', from: 's4', text: 'Sam is not evil' });
  assert.deepEqual(twins.night(2).edges, []);
  // A table weighs only what messages people wrote have shown to be read well.
  assert.deepEqual(
    [...PROVEN_CLASSES].sort(),
    provenOn(people(), labelRoles).sort(),
  );
  const t = new Talk().say(1, 'Alex', 'Bo is evil');
  t.night(2);
  assert.equal(
    project(t.g, t.heard)!.edges.length,
    PROVEN_CLASSES.includes('accusation') ? 1 : 0,
  );
  // A trial weighs no kind the rules get wrong on their own examples.
  for (const set of ['dev', 'dev-loose', 'held-out'] as const) {
    const read = reliable(evaluate(labeled(set), labelRoles).tallies);
    assert.deepEqual(
      TRIED_CLASSES.filter((c) => !read.includes(c)),
      [],
    );
  }
});

void test('another game, another agreement or a restart starts from nothing', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil');
  const scope = { round: 'r1', transcript: 't1', consent: 1 };
  const memory = new SignalMemory();
  memory.add(scope, t.heard);
  assert.equal(t.night(2, memory.of(scope)).controversies.length, 1);
  for (const other of [
    { ...scope, round: 'r2' },
    { ...scope, transcript: 't2' },
    { ...scope, consent: 2 },
  ])
    assert.deepEqual(t.night(2, memory.of(other)).controversies, []);
  assert.deepEqual(t.night(2, new SignalMemory().of(scope)).edges, []);
});

void test('statements are compared only when they are about the same thing', () => {
  const t = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil')
    // Another kind of statement, another subject, another day.
    .say(1, 'Dana', 'Bo is not the Horror')
    .say(1, 'Edda', 'Finn is not evil')
    .say(2, 'Gale', 'Bo is not evil');
  assert.deepEqual(
    t.night(3).comparisons.map((c) => c.events),
    [['m1#0', 'm2#0']],
  );
  for (let i = 0; i < 20; i++) t.say(1, 'Alex', 'Bo is evil');
  assert.equal(t.night(3).comparisons.length, 1);
  // A result needs its night, and both players to name the same pair.
  const settings = {
    ...TRIAL_SETTINGS,
    classes: [...TRIED_CLASSES, 'result' as const],
  };
  const results = (...said: string[]) => {
    const r = new Talk();
    said.forEach((text, i) => r.say(3, NAMES[i], text));
    r.night(4);
    return project(r.g, r.heard, settings)!.comparisons.length;
  };
  const checked = (night: string, pair: string, answer: string) =>
    `${night} I checked ${pair}. ${answer}.`;
  assert.equal(
    results(
      checked('On night 2', 'Finn and Gale', 'No'),
      checked('On night 2', 'Gale and Finn', 'Yes'),
    ),
    1,
  );
  assert.equal(
    results(
      checked('On night 2', 'Finn and Gale', 'No'),
      checked('On night 1', 'Finn and Gale', 'Yes'),
      checked('On night 2', 'Finn and Ines', 'Yes'),
    ),
    0,
  );
});

void test('ballots are what everyone saw, beside what was said and never in it', () => {
  const t = new Talk().say(1, 'Alex', 'I will vote for Bo');
  const said = t.night(2);
  assert.deepEqual(said.edges, []);
  t.g.ballots = [
    {
      id: 'b1',
      by: seat('Dana'),
      target: seat('Cyrus'),
      votes: { [seat('Alex')]: true },
      threshold: 5,
      count: 3,
    },
    { id: 'b2', by: seat('Edda'), target: seat('Bo'), votes: {}, threshold: 5 },
  ];
  const { acts, ...rest } = t.night(2);
  assert.deepEqual(acts, [
    { by: seat('Dana'), target: seat('Cyrus'), count: 3, threshold: 5 },
    { by: seat('Edda'), target: seat('Bo'), threshold: 5 },
  ]);
  assert.deepEqual({ ...rest, acts: [] }, said);
});

void test('the graph says who took which side, and nothing about anyone', () => {
  const p = new Talk()
    .say(1, 'Alex', 'Bo is evil')
    .say(1, 'Cyrus', 'Bo is not evil')
    .night(2);
  assert.deepEqual(Object.keys(p).sort(), [
    'acts',
    'audience',
    'comparisons',
    'controversies',
    'edges',
    'night',
    'version',
    'watermark',
  ]);
  assert.deepEqual(Object.keys(p.edges[0]).sort(), [
    'days',
    'events',
    'side',
    'speaker',
    'subject',
    'weight',
  ]);
  // A thousand statements of twenty players take no time to speak of.
  const names = Array.from({ length: 20 }, (_, i) => 'Player' + (i + 1));
  const busy = new Talk(names);
  const many: Observation[] = [];
  for (let i = 0; i < 1280; i++)
    many.push({
      event: `e${i}#0`,
      source: 'e' + i,
      seq: i,
      speaker: 's' + ((i % 20) + 1),
      audience: busy.g.players.map((x) => x.id),
      day: 1 + (i % 3),
      class: i % 7 < 3 ? 'accusation' : 'defense',
      subject: 's' + ((i % 19) + 1),
      predicate: 'evil',
      targets: [],
      polarity: i % 7 < 3 ? 'affirm' : 'deny',
      modality: 'stated',
      confidence: 1,
      parser: 'x',
    });
  const from = performance.now();
  busy.night(4, many);
  assert.ok(performance.now() - from < 200);
});
