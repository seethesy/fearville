// FEAR-36 AC2: the final rosters deal and play to the end at the largest
// table of each version, and no retired role appears anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  HOF_RETIRED_ROLES,
  scriptRoles,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { storytellerPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };
const retired = HOF_RETIRED_ROLES.map((r) => r.id);
let clock = 0;
const later = () => (clock += 1000);
const after = (g: Game) =>
  (clock = Math.max(clock, g.nightChoiceDeadline ?? 0) + 1000);

function table(script: RoleScript, n: number, seed: string): Game {
  clock = 0;
  const g = newGame('ROSTER', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  g.assignmentSeed = seed;
  return g;
}
// Confirms every pending death with the form's defaults.
function settle(g: Game) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    const control = view(g, host, 1, clock).controls.find(
      (x) => x.action === 'resolveDeath',
    )!;
    const base = Object.fromEntries(
      control.fields.map((f) => [f.key, f.value ?? '']),
    );
    execute(g, host, { ...base, action: 'resolveDeath', death: d.id }, later());
  }
}
// The Storyteller skips every night task (nobody chose), then calls dawn.
function quietNight(g: Game) {
  for (let i = 0; i < 80 && tasks(g).some((t) => !t.done); i++) {
    settle(g);
    execute(g, host, { action: 'nightSkip' }, after(g));
  }
  settle(g);
  execute(g, host, { action: 'dawn' }, after(g));
}

for (const [script, n] of [
  ['horrors', 10],
  ['horrorsPlus', 20],
] as const)
  void test(`AC2: ${script} at ${n} players deals and plays to the end`, () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const g = table(script, n, `${script}-${seed}`);
      execute(g, host, { action: 'randomAssign' }, later());
      execute(g, host, { ...storytellerPicks(g), action: 'start' }, later());
      assert.equal(g.phase, 'night', `${script} ${seed} starts`);
      // No retired role is dealt, offered as a Horror mask, or listed.
      for (const p of g.players) {
        assert.ok(!retired.includes(p.role), `${p.role} is retired`);
        assert.ok(role(p.role), `${p.role} is a known role`);
      }
      for (const b of g.bluffs ?? [])
        assert.ok(!retired.includes(b), `mask ${b} is retired`);
      assert.ok(scriptRoles(script).every((r) => !retired.includes(r.id)));
      if (script === 'horrors')
        assert.ok(g.players.every((p) => !role(p.role)!.plus));

      quietNight(g);
      execute(
        g,
        host,
        { action: 'overridePhase', phase: 'dayReview' },
        later(),
      );
      execute(g, host, { action: 'finishDay' }, later());
      assert.equal(g.phase, 'night', `${script} ${seed} reaches night 2`);
      quietNight(g);

      const horror = g.players.find((p) => role(p.role)!.team === 'demon')!;
      execute(
        g,
        host,
        { action: 'overridePhase', phase: 'dayReview' },
        later(),
      );
      execute(g, host, { action: 'execute', target: horror.id }, later());
      settle(g);
      execute(g, host, { action: 'finishDay' }, later());
      assert.equal(g.phase, 'ended', `${script} ${seed} ends`);
      assert.match(g.winner, /^Good/);
    }
  });
