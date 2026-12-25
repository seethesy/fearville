import { registerScripts, type ScriptRules } from './engine/script.ts';
import type { RoleScript } from './types.ts';
import { horrors } from './hof/plugin.ts';
import { celestials } from './hms/plugin.ts';

const scripts: Record<RoleScript, ScriptRules> = {
  horrors,
  horrorsPlus: horrors,
  holyMoonStars: celestials,
  celestialsPlus: celestials,
};
registerScripts((g) => scripts[g.script ?? 'horrors'] ?? horrors);
