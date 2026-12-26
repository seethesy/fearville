// The sheet that announces or corrects the winners: who stands under each
// side, and which Travelers win beside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { role } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { controlValues } from '../app/table/page/pending.ts';
import {
  travelersOf,
  winnersChanged,
  winnersOf,
} from '../app/table/page/winners-form.ts';

const host = { id: 'host', host: true };

function sheet(g: ReturnType<typeof buildFixture>) {
  const v = view(g, host, 1, 1_000);
  const control = v.controls.find((c) => c.action === 'end')!;
  return { players: v.players, control, values: controlValues(control) };
}
const table = () => {
  const g = buildFixture('discussion', 1_000);
  // The Drifter wins by being alive at the end.
  g.players[0].role = 'drifter';
  g.players[0].shown = 'drifter';
  g.players[0].alive = true;
  return g;
};
const teams = (ids: { role?: string | null }[]) => [
  ...new Set(ids.map((p) => role(p.role ?? '')?.team)),
];

void test('no side is chosen for the Storyteller, and nobody stands under it', () => {
  const { control, values, players } = sheet(table());
  assert.equal(values.winner, '');
  assert.deepEqual(winnersOf(control, values, players), []);
  assert.equal(winnersChanged(control, values), false);
});

void test('a side brings its own players and the Travelers who win, and no one else', () => {
  const { control, values, players } = sheet(table());
  const [traveler] = travelersOf(control, players);
  assert.equal(traveler.field.value, true, 'by the rules');
  const good = winnersOf(control, { ...values, winner: 'good' }, players);
  assert.equal(good.at(-1)!.id, traveler.player.id);
  assert.ok(
    teams(good.slice(0, -1)).every((t) =>
      ['townsfolk', 'outsider'].includes(t!),
    ),
  );
  const evil = winnersOf(
    control,
    { ...values, winner: 'evil', [traveler.field.key]: false },
    players,
  );
  assert.ok(evil.length);
  assert.ok(teams(evil).every((t) => ['minion', 'demon'].includes(t!)));
});

void test('after the end the sheet holds the result, and only a change can be sent', () => {
  const g = table();
  execute(g, host, { action: 'end', winner: 'evil' }, 2_000);
  const { control, values } = sheet(g);
  assert.equal(values.winner, 'evil');
  assert.equal(winnersChanged(control, values), false);
  assert.equal(winnersChanged(control, { ...values, winner: 'good' }), true);
});
