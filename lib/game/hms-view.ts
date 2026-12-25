import './scripts.ts';
export { hmsNightFields } from './rules/night-fields.ts';
export { deathControl } from './rules/death-fields.ts';
import { rulesFor, type ScriptRules } from './engine/script.ts';
export const hmsControls: ScriptRules['controls'] = (g, ...args) =>
  rulesFor(g).controls(g, ...args);
