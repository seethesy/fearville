import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// A fresh module cache for each script. Reject loads of the other family
// and the composition root before any of their top-level code runs.
for (const [folder, name, script, other] of [
  ['hof', 'horrors', 'horrors', 'hms'],
  ['hms', 'celestials', 'holyMoonStars', 'hof'],
]) {
  void test(name + ' runs its rules in isolation', () => {
    const program = `
   import { registerHooks } from 'node:module';
   import { newGame } from './lib/game/types.ts';
   import { registerScripts } from './lib/game/engine/script.ts';
   registerHooks({load(url,ctx,next){
     if (url.includes('/game/${other}/') || url.includes('/game/${other}-view/') || url.endsWith('/game/scripts.ts')) throw Error(url);
     return next(url,ctx);
   }});
   const { ${name}: plugin } = await import('./lib/game/${folder}/plugin.ts');
   registerScripts(()=>plugin);
   const game = newGame('RULES','Host');
   game.script='${script}';
   if(!plugin.setupChecks(game).length) throw Error('Empty table passed setup');
   game.night=1;
   plugin.tasks(game);
   console.log(plugin.winner(game));
  `;
    assert.equal(
      execFileSync(
        process.execPath,
        ['--experimental-strip-types', '--input-type=module', '-e', program],
        { encoding: 'utf8' },
      ).trim(),
      'Good',
    );
  });
}
