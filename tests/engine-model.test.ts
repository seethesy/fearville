// A few generated games per script, always the same ones (engine-model.ts).
// The long run with fresh seeds is `npm run test:model` (docs/testing.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { SCRIPTS, type RoleScript } from '../lib/game/types.ts';
import { runModel, type ModelRun } from './engine-model.ts';

const SHORT = { runs: 3, seed: 1, moves: 15, seats: 8 };

for (const [script, name] of Object.entries(SCRIPTS))
  void test(`${name}: generated games keep every promise from the lobby to a game end`, async () => {
    await runModel({ ...SHORT, script: script as RoleScript });
  });

// The model is only worth its time while it finds faults. Each planted one
// must fail with the command that replays it and a list of commands that ends
// in the fault.
const failure = (planted: ModelRun['planted'], path?: string) =>
  runModel({ ...SHORT, script: 'horrors', planted, path }).then(
    () => assert.fail('The planted fault was not found.'),
    (error: Error) => error.message,
  );
const REPLAY =
  /^Replay: npm run test:model -- --script horrors --seed 1 --moves 15 --seats 8 --path ([\d:]+)$/m;

void test('a role in another player’s view is found, and its path replays it', async () => {
  const planted: ModelRun['planted'] = {
    view: (g, actor, ...rest) => {
      const seen = view(g, actor, ...rest);
      return actor.host
        ? seen
        : { ...seen, hostName: `${seen.hostName} ${g.players[0].role}` };
    },
  };
  const message = await failure(planted);
  assert.match(message, /learns another player’s role.* at hostName\./);
  assert.match(message, /\d+\. Storyteller: .*"action":"assignRole"[^\n]*$/);
  const path = REPLAY.exec(message)?.[1];
  assert.ok(path);
  assert.equal(await failure(planted, path), message);
});

void test('an exception inside a command is found', async () => {
  const message = await failure({
    execute: (g, actor, command, now) => {
      if (command.action === 'nominate')
        return (undefined as unknown as { name: string }).name;
      return execute(g, actor, command, now);
    },
  });
  assert.match(message, /something else than a user error\.\nTypeError: /);
  assert.match(message, REPLAY);
  assert.match(message, /\d+\. P\d+ .*"action":"nominate"[^\n]*$/);
});
