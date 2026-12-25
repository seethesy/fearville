import { rulesFor } from '../engine/script.ts';
import type { Game, Command } from '../types.ts';
export function hmsSetupChecks(g: Game) {
  return rulesFor(g).setupChecks(g);
}
export function hmsSetupIssues(g: Game) {
  return hmsSetupChecks(g).map((c) => c.text);
}
export function applyStartState(g: Game, c: Command = { action: 'start' }) {
  rulesFor(g).start(g, c);
}
