// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: the Nightmare's redirect is applied when the ability
//      resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Death, then triggers: Priest self-revival, Celestial execution,
//      Nightmare execution, the Vengeful curse.
import { type Game, type Command } from '../types.ts';
import { hofSetupChecks, hofSetupIssues, hofStartState } from '../hof.ts';
// ---------------------------------------------------------------- setup

// Divine Celestials sets up like Horrors of Fearville: no
// Fools, curses the Storyteller places on Villagers, and Horror masks from
// 7 players. hofSetupIssues and hofStartState handle both scripts.
export function hmsSetupIssues(g: Game) {
  return hofSetupIssues(g);
}
export function hmsSetupChecks(g: Game) {
  return hofSetupChecks(g);
}
// Fill in hidden state once the Storyteller has placed every role.
export function applyStartState(g: Game, c: Command = { action: 'start' }) {
  hofStartState(g, c);
}
