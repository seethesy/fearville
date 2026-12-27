// The cards of messages the game writes (lib/game/message-card.ts): every
// private one has a card, the card says what its text says and no more, and
// nothing in it tells a player whether their ability worked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, tasks, tick } from '../lib/game/engine.ts';
import { glossaryTerm } from '../lib/game/glossary.ts';
import { abilityHints, namesAnswer } from '../lib/game/message-card.ts';
import { characterParts } from '../lib/game/rules/setup.ts';
import { recapOf } from '../lib/game/lobby.ts';
import {
  ALL_ROLES,
  curseDef,
  newGame,
  newPlayer,
  role,
  SCRIPTS,
  type CardPart,
  type Command,
  type Game,
  type Message,
  type Player,
  type RoleScript,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { hms, hmsResolve } from '../lib/game/hms.ts';
import { runModel } from './engine-model.ts';
import { night } from './night-answer.ts';

const HOST = { id: 'host', host: true };

/** Whether `text` names this player, role or curse as a whole word. */
const names = (text: string, name: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
    'u',
  ).test(text);

/** Everything a card names or says, apart from what a role's ability says. */
function said(m: Message) {
  const players: { name: string; role?: string }[] = [];
  const roles: string[] = [];
  const curses: string[] = [];
  const lines = [m.card!.title];
  for (const part of m.card!.parts) {
    if ('label' in part && part.label) lines.push(part.label);
    if ('text' in part) lines.push(part.text);
    if ('players' in part) players.push(...(part.players ?? []));
    if ('roles' in part) roles.push(...(part.roles ?? []));
    if (part.kind === 'role') roles.push(part.role);
    if (part.kind === 'curse') curses.push(part.curse);
  }
  roles.push(...players.flatMap((p) => p.role ?? []));
  return { players, roles, curses, words: lines.join('\n') };
}

/** Fails unless the card and the text of a message name the same things. */
function sameFacts(g: Game, m: Message) {
  assert.ok(m.card, `No card: ${m.text}`);
  const card = said(m);
  const at = `${JSON.stringify(m.card)}\nfor: ${m.text}`;
  for (const p of card.players)
    assert.ok(names(m.text, p.name), `${p.name} isn’t in the text. ${at}`);
  for (const id of card.roles)
    assert.ok(names(m.text, role(id)!.name), `${id} isn’t in the text. ${at}`);
  for (const id of card.curses)
    assert.ok(names(m.text, curseDef(id)!.name), `${id} isn’t in it. ${at}`);
  for (const part of m.card.parts)
    if ('side' in part && part.side)
      assert.match(m.text, new RegExp(`alignment is ${part.side}`), at);
  // The other way round: what the text names, the card shows. Abilities and
  // curse descriptions come from the role or the curse itself.
  let rest = m.text;
  for (const id of card.roles)
    rest = rest.replaceAll(role(id)!.description, '');
  for (const id of card.curses)
    rest = rest.replaceAll(curseDef(id)!.description, '');
  for (const p of g.players)
    if (names(rest, p.name))
      assert.ok(
        card.players.some((q) => q.name === p.name) ||
          names(card.words, p.name),
        `${p.name} is missing. ${at}`,
      );
  const shown = [...card.roles.map((id) => role(id)!.name), card.words];
  for (const r of ALL_ROLES)
    if (names(rest, r.name))
      assert.ok(
        shown.some((text) => names(text, r.name)),
        `${r.name} is missing. ${at}`,
      );
  if (/alignment is/.test(m.text))
    assert.ok(
      m.card.parts.some((part) => 'side' in part && part.side),
      `The alignment is missing. ${at}`,
    );
}

for (const [script, name] of Object.entries(SCRIPTS))
  void test(`${name}: every private message the game writes has a card with the same facts`, async () => {
    let cards = 0;
    const seen = new Set<string>();
    const check = (g: Game) => {
      for (const m of g.messages) {
        if (seen.has(m.id)) continue;
        seen.add(m.id);
        if (m.kind === 'chat' || m.to === 'all') {
          assert.equal(m.card, undefined);
          continue;
        }
        // Only the Storyteller's own words have no card.
        if (typed.has(m.text)) continue;
        sameFacts(g, m);
        cards++;
      }
    };
    const typed = new Set<string>();
    await runModel({
      script: script as RoleScript,
      runs: 4,
      seed: 7,
      moves: 4,
      seats: 10,
      planted: {
        execute: (g, actor, command, now) => {
          if (typeof command.info === 'string') typed.add(command.info.trim());
          const summary = execute(g, actor, command, now);
          check(g);
          return summary;
        },
        tick: (g, now) => {
          const changed = tick(g, now);
          check(g);
          return changed;
        },
      },
    });
    assert.ok(cards > 50, `Only ${cards} cards were made.`);
  });

/** Resolves seat 1's night task and checks every message it sent. */
function resolved(
  g: Game,
  c: Partial<Command>,
  prepare: (g: Game) => void = () => {},
) {
  prepare(g);
  const task = tasks(g).find((t) => t.player === g.players[0].id && !t.done)!;
  assert.ok(task, 'the task is open');
  hmsResolve(g, task, { action: 'night', ...c } as Command, 2);
  assert.ok(g.messages.length);
  for (const m of g.messages) sameFacts(g, m);
  return g.messages.map((m) => m.card!);
}

void test('messages a generated game rarely reaches have a card with the same facts', () => {
  const at = (seat: number, g: Game) => g.players[seat - 1].id;
  const dreamer = night('celestialsPlus', 'dreameater', 2).g;
  resolved(structuredClone(dreamer), {});
  resolved(dreamer, { g1player: at(2, dreamer), g1role: 'halo' });
  const wolf = night('celestialsPlus', 'werewolf', 3).g;
  const task = tasks(wolf).find((t) => t.role === 'werewolf')!;
  // A table saved between full moons still tells them how far off it is.
  wolf.night = 5;
  hmsResolve(wolf, task, { action: 'night' }, 2);
  sameFacts(wolf, wolf.messages[0]);
  assert.deepEqual(wolf.messages[0].card!.parts, [
    { kind: 'answer', label: 'You prepare for the full moon', text: '2/2' },
  ]);
  for (const curse of [
    'drunk',
    'sinful',
    'vengeful',
    'fractured',
    'amnesiac',
  ]) {
    const { g } = night('horrorsPlus', 'exorcist', 2);
    const cards = resolved(g, { target: at(2, g) }, () => {
      g.players[1].curse = curse as Player['curse'];
      if (curse === 'fractured') g.players[1].fractured = 'mayor';
    });
    // A hidden curse is lifted without a word to its holder.
    assert.equal(cards.length, curseDef(curse)!.hidden ? 1 : 2);
  }
});

void test('the Nightmare and the Horror are shown the haunted player and their role', () => {
  const { g } = night('celestialsPlus', 'dreameater', 2);
  const [first, second] = g.players;
  const horror = g.players.find((p) => p.role === 'supernova')!;
  first.role = first.shown = 'nightmare';
  const s = hms(g);
  s.nightmare = { player: first.id, bound: '' } as typeof s.nightmare;
  g.done = [];
  const haunt = structuredClone(g);
  const task = tasks(haunt).find((t) => t.role === 'nightmare');
  assert.ok(task);
  hmsResolve(haunt, task, { action: 'night', target: second.id }, 2);
  assert.equal(haunt.messages.length, 2);
  for (const m of haunt.messages) sameFacts(haunt, m);
  s.nightmare!.bound = second.id;
  const later = tasks(g).find((t) => t.role === 'nightmare')!;
  hmsResolve(g, later, { action: 'night', target: horror.id }, 2);
  sameFacts(g, g.messages[0]);
});

void test('Fools who sober up are shown their real role', () => {
  const { g } = night('celestialsPlus', 'halo', 2);
  g.players[1].role = 'dazed';
  execute(g, HOST, { action: 'soberFools' }, 2);
  const [m] = g.messages;
  sameFacts(g, m);
  assert.deepEqual(m.card!.parts.at(-1), { kind: 'role', role: 'dazed' });
});

const DEAL: [string, Partial<Player>, CardPart[]][] = [
  ['a role', {}, [{ kind: 'role', role: 'doctor', side: 'good' }]],
  // The Drunk curse and Sinful are hidden: the card is the usual one.
  [
    'a Drunk player’s',
    { curse: 'drunk' },
    [{ kind: 'role', role: 'doctor', side: 'good' }],
  ],
  [
    'a Sinful player’s',
    { curse: 'sinful' },
    [{ kind: 'role', role: 'doctor', side: 'good' }],
  ],
  [
    'an Amnesiac’s, which never names their role',
    { curse: 'amnesiac' },
    [{ kind: 'curse', curse: 'amnesiac', side: 'good' }],
  ],
  [
    'a Fractured player’s, in name order',
    { curse: 'fractured', fractured: 'apothecary' },
    [
      { kind: 'curse', curse: 'fractured', side: 'good' },
      { kind: 'role', role: 'apothecary' },
      { kind: 'role', role: 'doctor' },
    ],
  ],
];
for (const [whose, player, parts] of DEAL)
  void test(`the card at the start of the game: ${whose}`, () => {
    assert.deepEqual(
      characterParts({ ...newPlayer('Ana', 1), role: 'doctor', ...player }),
      parts,
    );
  });

void test('an Amnesiac’s results have only the answer: no role, no hint', () => {
  const { g } = night('horrorsPlus', 'detective', 2);
  const [me, a, b] = g.players;
  me.curse = 'amnesiac';
  const [card] = resolved(g, { target: a.id, target2: b.id, info: 'No' });
  assert.deepEqual(card, {
    title: 'Night 2',
    parts: [
      {
        kind: 'players',
        players: [a, b].map((p) => ({ id: p.id, name: p.name })),
      },
      { kind: 'answer', text: 'No' },
    ],
  });
});

void test('hints: at most two glossary terms, by role', () => {
  for (const r of ALL_ROLES) {
    const hints = abilityHints(r.id);
    assert.ok(hints.length <= 2);
    for (const id of hints) assert.ok(glossaryTerm(id), id);
  }
  assert.deepEqual(abilityHints('detective'), ['visit', 'fear']);
  assert.deepEqual(abilityHints('monster'), ['visit', 'save']);
  assert.deepEqual(abilityHints('doctor'), ['visit', 'save']);
  assert.deepEqual(abilityHints('sunspot'), ['visit', 'fear']);
  assert.deepEqual(abilityHints('mayor'), ['fear', 'mask']);
  assert.deepEqual(abilityHints('drifter'), []);
  assert.deepEqual(abilityHints('fractured'), []);
});

void test('names that aren’t one player each stay words', () => {
  const g = newGame('CARDS', 'Host');
  g.players = ['Ana', 'Bo', 'Bo'].map((name, i) => newPlayer(name, i + 1));
  const [ana] = g.players;
  assert.deepEqual(namesAnswer(g, 'Ana'), {
    kind: 'answer',
    text: 'Ana',
    players: [{ id: ana.id, name: 'Ana' }],
  });
  assert.deepEqual(namesAnswer(g, 'Ana, Bo'), {
    kind: 'answer',
    text: 'Ana, Bo',
  });
  assert.deepEqual(namesAnswer(g, 'an unseen visitor', 'Visited by'), {
    kind: 'answer',
    label: 'Visited by',
    text: 'An unseen visitor',
  });
  assert.deepEqual(namesAnswer(g, ''), { kind: 'answer', text: 'Nobody' });
});

void test('a card goes only to its reader, and a finished game’s recap keeps the text', () => {
  const { g } = night('horrorsPlus', 'detective', 2);
  const [me, a, b] = g.players;
  resolved(g, { target: a.id, target2: b.id, info: 'No' });
  const seen = (id: string) =>
    view(g, { id, host: false }, 1, 2).messages.map((m) => m.card);
  assert.equal(seen(me.id).length, 1);
  assert.ok(seen(me.id)[0]);
  for (const p of g.players.slice(1)) assert.deepEqual(seen(p.id), []);
  const [kept] = recapOf(g, 3).messages!;
  assert.equal(kept.text, g.messages[0].text);
  assert.equal(kept.card, undefined);
});
