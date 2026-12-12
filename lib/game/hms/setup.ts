// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: the Nightmare's redirect is applied when the ability
//      resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Death, then triggers: Priest self-revival, Celestial execution,
//      Nightmare execution, the Vengeful curse.
import { type Game, type Command } from '../types.ts';
import { hofSetupIssues, hofStartState } from '../hof.ts';
// ---------------------------------------------------------------- setup

// Divine Celestials sets up like Horrors of Fearville since FEAR-88: no
// Fools, curses the Storyteller places on Villagers, and Horror masks from
// 7 players. hofSetupIssues and hofStartState handle both scripts.
export function hmsSetupIssues(g: Game) {
  return hofSetupIssues(g);
}
// Fill in hidden state after any (random or manual) deal.
export function applyStartState(g: Game, c: Command = { action: 'start' }) {
  hofStartState(g, c);
}
