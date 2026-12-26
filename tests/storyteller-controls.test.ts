// The Storyteller's Controls tab: which rows can be used in the lobby and in
// play, the Timers dialog's 15-second steps, and a saved timer reaching
// every seat's clock when its phase starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, type Control } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { stepTimer, TIMER_MAX, TIMER_MIN } from '../lib/game/timer-format.ts';
import {
  controlRows,
  goBackQuestion,
  recentDecisions,
  timersControl,
} from '../app/table/page/controls-model.ts';

const host = { id: 'host', host: true };

function table() {
  const g = newGame('CTRLS', 'Host');
  g.players = Array.from({ length: 5 }, (_, i) =>
    newPlayer('Seat ' + i, i + 1),
  );
  return g;
}
const configureOf = (controls: Control[]) =>
  controls.find((c) => c.action === 'configure');
const reasons = (rows: { key: string; reason?: string }[]) =>
  Object.fromEntries(rows.map((r) => [r.key, r.reason ?? '']));

void test('a timer steps by 15 seconds and never leaves the allowed range', () => {
  assert.equal(stepTimer(60, 1), 75);
  assert.equal(stepTimer(60, -1), 45);
  assert.equal(stepTimer(15, -1), TIMER_MIN);
  assert.equal(stepTimer(TIMER_MIN, -1), TIMER_MIN);
  assert.equal(stepTimer(TIMER_MAX, 1), TIMER_MAX);
});

void test('Timers shows each timer as a stepper from the defaults and sends only the timers', () => {
  const g = table();
  g.bluffs = ['washerwoman'];
  const timers = timersControl(configureOf(view(g, host, 1, 0).controls))!;
  assert.equal(timers.title, 'Timers');
  assert.equal(timers.submitLabel, 'Save timers');
  const steppers = timers.fields.filter((f) => f.type === 'timer');
  assert.deepEqual(Object.fromEntries(steppers.map((f) => [f.key, f.value])), {
    nightChoice: 60,
    discovery: 180,
    discussion: 120,
    nomination: 60,
    defense: 60,
    voting: 60,
  });
  // Nothing but the timers and the phase token goes with them.
  for (const f of timers.fields.filter((f) => f.type !== 'timer'))
    assert.equal(f.key, 'phaseToken');
});

void test('saving the timers leaves the Horror masks and the Sinful Villager as they are', () => {
  const g = table();
  g.bluffs = ['washerwoman'];
  g.redHerring = g.players[1].id;
  const timers = timersControl(configureOf(view(g, host, 1, 0).controls))!;
  const values = Object.fromEntries(
    timers.fields.map((f) => [f.key, f.value ?? '']),
  );
  values.voting = stepTimer(Number(values.voting), 1);
  execute(g, host, { action: 'configure', ...values }, 1_000);
  assert.equal(g.timers.voting, 75);
  assert.deepEqual(g.bluffs, ['washerwoman']);
  assert.equal(g.redHerring, g.players[1].id);
});

void test('a Sandbox runs no timers, so Timers is off with its reason', () => {
  const g = buildFixture('discussion', Date.now());
  const v = view(g, host, 1, Date.now());
  assert.equal(timersControl(configureOf(v.controls)), null);
  assert.equal(reasons(controlRows(v).setup).timers, 'Off in a Sandbox');
});

void test('a saved timer reaches every seat’s clock when its phase starts', () => {
  const g = table();
  g.day = 1;
  g.phase = 'discovery';
  const timers = timersControl(configureOf(view(g, host, 1, 0).controls))!;
  const values = Object.fromEntries(
    timers.fields.map((f) => [f.key, f.value ?? '']),
  );
  values.discussion = stepTimer(Number(values.discussion), 1);
  execute(g, host, { action: 'configure', ...values }, 1_000);
  assert.equal(g.timers.discussion, 135);
  execute(g, host, { action: 'overridePhase', phase: 'discussion' }, 2_000);
  for (const a of [
    host,
    ...g.players.map((p) => ({ id: p.id, host: false })),
  ]) {
    const v = view(g, a, 2, 2_000);
    assert.equal(v.timerLength, 135);
    assert.equal(v.deadline, 2_000 + 135_000);
  }
});

void test('in the lobby setup opens and the game card is disabled', () => {
  const g = buildFixture('lobby', Date.now());
  const v = view(g, host, 1, Date.now());
  const { setup, play } = controlRows(v);
  assert.deepEqual(
    setup.map((r) => r.label),
    ['Script setup', 'Night Rite', 'Timers'],
  );
  assert.equal(reasons(setup).script, '');
  assert.equal(reasons(setup).rite, '');
  assert.equal(setup.find((r) => r.key === 'rite')?.state, 'On');
  assert.deepEqual(
    play.map((r) => r.label),
    [
      'Undo last decision',
      'Decision history',
      'Advance phase',
      'Announce winners',
    ],
  );
  for (const r of play) assert.equal(r.reason, 'Once the game starts');
});

void test('during a game setup is locked and the game controls are open', () => {
  const g = buildFixture('discussion', Date.now());
  const v = view(g, host, 1, Date.now());
  const { setup, play } = controlRows(v);
  assert.equal(reasons(setup).script, 'Set in the lobby');
  assert.equal(reasons(setup).rite, 'Set in the lobby');
  for (const r of play) assert.equal(r.reason, undefined, r.label);
  // The server's controls carry the same names.
  const titles = Object.fromEntries(v.controls.map((c) => [c.action, c.title]));
  assert.equal(titles.undo, 'Undo last decision');
  assert.equal(titles.rewind, 'Decision history');
  assert.equal(titles.overridePhase, 'Advance phase');
  assert.equal(titles.end, 'Announce winners');
});

void test('with the Night Rite off Controls has no Night Rite row, in the lobby or in play', () => {
  for (const id of ['lobby', 'voting-no-rite', 'night-2-no-rite'] as const) {
    const g = buildFixture(id, Date.now());
    if (g.rite) g.rite.config.enabled = false;
    const { setup } = controlRows(view(g, host, 1, Date.now()));
    assert.deepEqual(
      setup.map((r) => r.label),
      ['Script setup', 'Timers'],
      id,
    );
  }
});

void test('after the end the winner can be corrected and decisions taken back, and the phase stays', () => {
  const g = buildFixture('discussion', Date.now());
  execute(g, host, { action: 'end', winner: 'good' }, Date.now());
  const play = controlRows(view(g, host, 1, Date.now())).play;
  assert.deepEqual(reasons(play), {
    undo: '',
    history: '',
    advance: 'The game is over',
    winners: '',
  });
  assert.equal(play.at(-1)!.label, 'Correct the winner');
  // Nobody won a game that was canceled.
  g.winner = 'Canceled by administration';
  assert.equal(
    reasons(controlRows(view(g, host, 1, Date.now())).play).winners,
    'Nobody won this game',
  );
});

void test('Decision history lists decisions newest first and says how many going back loses', () => {
  const g = buildFixture('discussion', Date.now());
  const v = view(g, host, 1, Date.now());
  const rewind = v.controls.find((c) => c.action === 'rewind');
  const decisions = recentDecisions(rewind);
  assert.ok(decisions.length > 2);
  assert.deepEqual(
    decisions,
    g.history.toReversed().map(({ id, at, text }) => ({ id, at, text })),
  );
  const asks = (i: number) => goBackQuestion(decisions, decisions[i].id)!;
  assert.equal(asks(0).title, `Go back to before “${decisions[0].text}”?`);
  assert.match(asks(0).text, /^You lose this decision\. /);
  assert.match(
    asks(1).text,
    /^You lose this decision and the 1 decision after /,
  );
  assert.match(asks(2).text, /and the 2 decisions after it\. /);
  assert.equal(goBackQuestion(decisions, 'gone'), null);
});
