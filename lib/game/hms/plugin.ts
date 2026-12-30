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
import { requireNoPendingDeath } from '../rules/night.ts';
import { automaticWinner } from '../rules/winner.ts';
import { celestialAction } from './actions.ts';
import { celestialClaims } from './claims.ts';
import { celestialDawn, celestialNight } from './phases.ts';
import { hmsTasks } from './tasks.ts';
import { choiceSpec } from './choices.ts';
import {
  approveQuestions,
  keepApproved,
  questionSheets,
  questionsWaiting,
} from './oracle.ts';
import { reach, reachedTonight, resolveAbility } from './abilities.ts';
import { horrorWaitNote } from './horror-wait.ts';
import { mediumReaches } from './medium.ts';
import {
  prevent,
  celestialShield,
  validateTriggers,
  afterKill,
} from './death.ts';
import { celestialSettled } from './settled.ts';
import { loverLost } from './star-crossed.ts';
import { eclipseFalls, eclipsedToday } from './solar-eclipse.ts';
import { hmsControls } from '../hms-view/controls.ts';

export const celestials: ScriptRules = {
  medium: {
    role: 'medium',
    woke: reachedTonight,
    reaches: mediumReaches,
    wake: reach,
  },
  setupChecks: hofSetupChecks,
  start(g, c) {
    const approved = g.hms?.oracle;
    hofStartState(g, c);
    keepApproved(g, approved);
  },
  tasks: hmsTasks,
  choice: choiceSpec,
  resolve: resolveAbility,
  prevent,
  shield: celestialShield,
  validateDeath: validateTriggers,
  afterKill,
  action: (g, actor, c, now) =>
    c.action === 'approveQuestions'
      ? approveQuestions(g, c, now)
      : celestialAction(g, actor, c, now),
  claims: celestialClaims,
  beginNight: celestialNight,
  left: loverLost,
  settled: celestialSettled,
  nightNote: horrorWaitNote,
  nightWaits: questionsWaiting,
  questionSheets,
  dawn: celestialDawn,
  endDiscovery(g, now) {
    if (!eclipsedToday(g)) return;
    eclipseFalls(g, { action: 'advance' }, now);
    requireNoPendingDeath(g);
  },
  roles: HMS_ROLES,
  deathMarks: true,
  hiddenRoles: true,
  poisonedFear: true,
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
