import { HMS_ROLES } from '../types.ts';
import { celestialFields } from '../hms-view/night.ts';
import { celestialAnswer } from '../hms-view/answers.ts';
import {
  celestialDeathFields,
  celestialDeathNotes,
} from '../hms-view/death.ts';
import { curseNotes } from '../rules/fields.ts';
import type { ScriptRules } from '../engine/script.ts';
import { hofSetupChecks, hofStartState } from '../rules/setup.ts';
import { automaticWinner } from '../rules/winner.ts';
import { celestialAction } from './actions.ts';
import { celestialClaims } from './claims.ts';
import { celestialDawn, celestialNight } from './phases.ts';
import { hmsTasks } from './tasks.ts';
import { choiceSpec } from './choices.ts';
import { reach, reachedTonight, resolveAbility } from './abilities.ts';
import { mediumReaches } from './medium.ts';
import {
  prevent,
  celestialShield,
  validateTriggers,
  afterKill,
} from './death.ts';
import { hmsControls } from '../hms-view/controls.ts';

export const celestials: ScriptRules = {
  medium: {
    role: 'medium',
    woke: reachedTonight,
    reaches: mediumReaches,
    wake: reach,
  },
  setupChecks: hofSetupChecks,
  start: hofStartState,
  tasks: hmsTasks,
  choice: choiceSpec,
  resolve: resolveAbility,
  prevent,
  shield: celestialShield,
  validateDeath: validateTriggers,
  afterKill,
  action: celestialAction,
  claims: celestialClaims,
  beginNight: celestialNight,
  dawn: celestialDawn,
  roles: HMS_ROLES,
  deathMarks: true,
  hiddenRoles: true,
  poisonedFear: true,
  adjacentOnly: true,
  nightFields: celestialFields,
  nightAnswer: celestialAnswer,
  deathFields: celestialDeathFields,
  deathNotes: celestialDeathNotes,
  curseNotes,
  winner: automaticWinner,
  controls: hmsControls,
  editSeat(_g, p, c) {
    p.drunk = !!c.drunk;
    p.poisoned = !!c.poisoned;
  },
};
