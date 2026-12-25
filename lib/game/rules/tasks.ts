import { rulesFor } from '../engine/script.ts';
import type { Game } from '../types.ts';
export const hmsTasks = (g: Game) => rulesFor(g).tasks(g);
export { taskFor } from './shared.ts';
