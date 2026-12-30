import './scripts.ts';
export {
  isHms,
  isMoon,
  ST,
  hms,
  type Task,
  actsAs,
  team,
  isGood,
  TARGETING,
  TARGET_LIFE,
  targetLifeVerdict,
  targetCount,
  stActor,
  actorOf,
  ok,
  seats,
  livingNeighbors,
  seatNeighbors,
  duskNeighbors,
  evilDistance,
  nightmareRedirect,
  polestarShielded,
  usageHolder,
  werewolfCap,
  registersEvil,
} from './rules/shared.ts';
export { taskFor, hmsTasks } from './rules/tasks.ts';
export {
  type ChoiceSpec,
  choiceSpec,
  choiceTasks,
  nightChoiceDeadlineFor,
  afterNightChoice,
  choiceWindow,
  openChoiceWindow,
  choiceLapsed,
  nightChoicesReady,
  nightChoiceWindowDeadline,
  nightChoiceTimeLeft,
  ownWindowDeadline,
  validateChoice,
} from './rules/choices.ts';
export {
  hmsSetupIssues,
  hmsSetupChecks,
  applyStartState,
} from './rules/start.ts';
export {
  hmsBeginNight,
  visit,
  enqueueDeath,
  pendingDeath,
  requireNoPendingDeath,
} from './rules/night.ts';
export { suggestions, astrologistSuggestion } from './hms/suggestions.ts';
export { hmsResolve } from './rules/resolve.ts';
export { fateweaverFor, preventedBy, resolveDeath } from './rules/death.ts';
export { celestialDrunkOptions } from './hms/celestial.ts';
export { redGiantOptions } from './hms/death.ts';
export { hmsDawn, hmsWinHints } from './rules/dawn.ts';
export { hmsAction, scriptRoleOptions } from './rules/actions.ts';
