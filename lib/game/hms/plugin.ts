import { HMS_RETIRED_ROLES, HMS_ROLES } from '../types.ts';
import { celestialFields } from '../hms-view/night.ts';
import { celestialAnswer } from '../hms-view/answers.ts';
import {
  celestialDeathFields,
  celestialDeathNotes,
} from '../hms-view/death.ts';
import { curseNotes } from '../rules/fields.ts';
import type { ScriptRules } from '../engine/script.ts';
import { hofSetupChecks, hofStartState } from '../rules/setup.ts';
import { pendingDeath } from '../rules/night.ts';
import { automaticWinner } from '../rules/winner.ts';
import {
  finishTravelers,
  travelerGoals,
  travelerHints,
} from '../rules/traveler-wins.ts';
import { celestialAction } from './actions.ts';
import { celestialClaims } from './claims.ts';
import { celestialDawn, celestialNight } from './phases.ts';
import { hmsTasks } from './tasks.ts';
import { choiceSpec } from './choices.ts';
import { curseWarnings } from './curse-warnings.ts';
import {
  approveQuestions,
  keepApproved,
  questionSheets,
  questionsWaiting,
} from './oracle.ts';
import { reach, reachedTonight, resolveAbility } from './abilities.ts';
import { horrorWaitNote } from './horror-wait.ts';
import { mediumReaches } from './medium.ts';
import { prevent, validateTriggers, afterKill } from './death.ts';
import { celestialSettled } from './settled.ts';
import { isisPicks, isisWaits } from './isis.ts';
import { loverLost, missingLover } from './star-crossed.ts';
import { holderWaits } from './red-tulip.ts';
import { eclipseFalls, eclipsedToday } from './solar-eclipse.ts';
import { vayuNote, vayuRound, vayuSends } from './vayu.ts';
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
  lastChoice: vayuRound,
  redirect: vayuSends,
  redirectedBy: 'Vayu',
  tasks: hmsTasks,
  choice: choiceSpec,
  resolve: resolveAbility,
  prevent,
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
  nightNote: (g, p) =>
    [horrorWaitNote(g, p), vayuNote(g, p)].filter(Boolean).join(' '),
  nightWaits: (g) => questionsWaiting(g) || holderWaits(g) || missingLover(g),
  dawnWaits: (g) => holderWaits(g) || isisWaits(g),
  dawnPicks: isisPicks,
  questionSheets,
  curseWarnings,
  dawn: celestialDawn,
  endDiscovery(g, now) {
    for (const { id, name } of eclipsedToday(g)) {
      eclipseFalls(g, { action: 'advance', player: id }, now);
      if (pendingDeath(g))
        return `Choose “${name} dies now” first. Their death leaves you something to pick.`;
    }
    return '';
  },
  roles: HMS_ROLES,
  retiredRoles: HMS_RETIRED_ROLES,
  deathMarks: true,
  hiddenRoles: true,
  poisonedFear: true,
  nightFields: celestialFields,
  nightAnswer: celestialAnswer,
  deathFields: celestialDeathFields,
  deathNotes: celestialDeathNotes,
  curseNotes,
  // A goal here is met while the game runs, never by its end.
  finish: (g, now) => finishTravelers(g, now, travelerGoals(g)),
  travelerGoals: (g) => travelerGoals(g),
  winHints: travelerHints,
  winner: automaticWinner,
  controls: hmsControls,
  editSeat(_g, p, c) {
    p.drunk = !!c.drunk;
    p.poisoned = !!c.poisoned;
  },
};
