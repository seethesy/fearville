import { isWoken } from './shared.ts';
import { HOF_ROLES, HOF_RETIRED_ROLES } from '../types.ts';
import { candidate, healthy, requireThat } from '../engine/shared.ts';
import type { ScriptRules } from '../engine/script.ts';
import { automaticWinner } from '../rules/winner.ts';
import { travelerHints } from '../rules/traveler-wins.ts';
import { hofSetupChecks, hofStartState } from '../rules/setup.ts';
import { targetCount, clean } from '../rules/shared.ts';
import {
  hofTasks,
  hofChoiceSpec,
  hofResolve,
  hofBeginNight,
  bodyDoubleFor,
  wake,
  wokeTonight,
} from './night.ts';
import { hofAction, sphinxGlimpse } from './actions.ts';
import {
  hofDawn,
  hofFinish,
  hofGoals,
  guardianFor,
  bodyguardFor,
  hofAfterKill,
  validateHofTriggers,
  hofPrevented,
} from './death.ts';
import { crownJester, jesterOf } from './jester.ts';
import { hofClaims } from './claims.ts';
import { succubusSway, succubusVote, pardonedToday } from './votes.ts';
import { checkTarget } from '../rules/target.ts';
import { hofControls } from '../hof-view/controls.ts';
import { hofDeathFields, hofDeathNotes } from '../hof-view/death.ts';
import { hofNightFields } from '../hof-view/night.ts';
import { hofNightAnswer } from '../hof-view/answers.ts';

export const horrors: ScriptRules = {
  setupChecks: hofSetupChecks,
  start: hofStartState,
  retiredRoles: HOF_RETIRED_ROLES,
  tasks: hofTasks,
  beginNight: hofBeginNight,
  medium: {
    role: 'hofmedium',
    woke: wokeTonight,
    // The Medium's slot is the first of the night: nothing another player
    // chooses can still make the ability fail.
    reaches: (g, p, choice) =>
      healthy(p) ? g.players.find((q) => q.id === choice.target) : undefined,
    wake,
  },
  keepVisits: true,
  redirect: bodyDoubleFor,
  redirectedBy: 'Body Double',
  choice(g, t) {
    const p = g.players.find((q) => q.id === t.player);
    if (!p || p.departed) return null;
    return hofChoiceSpec(g, t, p, {
      count: targetCount(t.role, g, p),
      text: false,
      guesses: null,
      members: [],
      optional: false,
    });
  },
  resolve(g, t, c, now, ctx) {
    return hofResolve(g, t, c, { ...ctx, now });
  },
  prevent: hofPrevented,
  guardian: guardianFor,
  bodyguard: bodyguardFor,
  validateDeath: validateHofTriggers,
  afterKill: hofAfterKill,
  action: hofAction,
  dawn: hofDawn,
  // The clock cannot tell the table whether a pardon is possible.
  reviewSeconds: (g) =>
    g.director && g.script === 'horrorsPlus' && candidate(g).target ? 30 : 0,
  tally: succubusVote,
  sway: succubusSway,
  pardoned: pardonedToday,
  claims: hofClaims,
  finish: hofFinish,
  travelerGoals: hofGoals,
  jester: jesterOf,
  crownJester,
  winHints: travelerHints,
  winner: automaticWinner,
  roles: HOF_ROLES,
  detective: true,
  presets: true,
  automaticClues: true,
  woken: isWoken,
  glimpse: sphinxGlimpse,
  controls: hofControls,
  nightFields: hofNightFields,
  nightAnswer: hofNightAnswer,
  deathFields: hofDeathFields,
  deathNotes: hofDeathNotes,
  editSeat(g, p, c) {
    p.feared = !!c.feared;
    const charge = clean(c.charge);
    if (['executioner', 'guardian'].includes(p.role)) {
      requireThat(
        !charge || g.players.some((q) => q.id === charge && q.id !== p.id),
        'Choose another player.',
      );
      checkTarget(g, p, charge);
      p.charge = charge;
    } else delete p.charge;
  },
};
