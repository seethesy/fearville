// Shared motion values and switches for every animation in the app.
//
// Rules every animation follows (docs/design-standards.md, Animations):
// only transform and opacity move; Reduce motion shows the end state at
// once; a tap skips an announcement; nothing shows what the viewer's own
// view does not already hold; and an announcement plays once for its event,
// never again on a reconnect, a reload or after the Storyteller rewinds.
//
// Durations are in milliseconds. app/styles/motion.css mirrors the CSS ones
// as custom properties; keep the two in step.
export const MOTION = {
  /** A button pressing in under a finger. */
  press: 90,
  /** Colour and small state changes: a check, a chosen vote side. */
  quick: 150,
  /** A row opening or closing; Copy confirming in place. */
  expand: 220,
  /** A popup growing in, a bottom sheet sliding up, a short notice rising. */
  popup: 230,
  /** Moving between tabs (fade). */
  pageFade: 190,
  /** Going deeper or back (slide). */
  pageSlide: 300,
  /** The town gate opens and the view walks through, on the way into a table. */
  gate: 2700,
  /** How long a "done" state shows before the screen moves on. */
  done: 600,
  /** A phase's sign dropping in on its chains and lifting away. */
  phaseSign: 1800,
  /** A vote's lantern flaring as it lights. */
  flare: 500,
  /** The Doomed plank slamming onto a picture. */
  plank: 300,
  /** Night falling and the sun rising in the scene, with the title. */
  nightfall: 2400,
  sunrise: 3200,
  /** One death announcement, and its first stroke. */
  death: 4800,
  deathStroke: 1800,
  /** Added for each further death in the same announcement. */
  deathExtra: 520,
  /** Added when everyone is told something as they die. */
  deathNews: 2600,
  /** What one Comet found out, from the dark to the morning. */
  comet: 4200,
  /** First open of a session, and every later open. */
  ember: 2300,
  reopenFade: 200,
  /** Role reveal: the card rises in, then turns. */
  revealRise: 400,
  revealTurn: 600,
  /** Vote result: gap between answers, and the cap on the whole count. */
  voteStep: 430,
  voteMax: 5000,
  /** Game end: the whole entrance at about 12 players. */
  gameEnd: 2000,
  /** The longest an ability's mark plays on its sent card. */
  abilityMark: 1300,
  /** A puzzle piece gliding to its new place (a slide, a token). */
  glide: 320,
  /** An Escape block gliding from where the finger let go to its space. */
  slide: 130,
  /** The swoosh an Escape block leaves, and the longest puff of its dust. */
  slideSwoosh: 300,
  slideDust: 550,
  /** The ring that pulses out from a slot as a token lands. */
  glideRing: 420,
  /** A refused piece nudging toward what blocks it, and back. */
  nudge: 200,
  /** How long the blocker of a refused move stays outlined. */
  blockerOutline: 600,
  /**
   * Crack the Case: the red rule through one line of a clue, a rule wiped
   * away, a clue sliding a row and a long way down the list, and the street
   * after a wrong check.
   */
  clueLine: 190,
  clueWipe: 320,
  clueNear: 300,
  clueFar: 420,
  shake: 340,
  /** A puzzle's solved moment: the board dims, rings, then the Solved card. */
  solved: 1000,
  /**
   * Escape Fearville's ending (lib/rite/escape-ending.ts), from the moment
   * the block that cleared the way has landed. The board's centre glows; as
   * the glow goes the harp starts and the carriage runs.
   */
  endingGlow: 240,
  /** From the harp's start: the first ripple meets the frame, and the gap to each of the two after it. */
  endingRipple: 210,
  endingRippleGap: 170,
  /** From the harp's start: the carriage is off the screen (the last chime is at 910). */
  endingCarriage: 900,
  /** The whole ending, up to the result. */
  ending: 1600,
  /** The frame's light going out as the result arrives. */
  endingLightOut: 300,
} as const;

export const EASE = {
  out: 'cubic-bezier(.2,.7,.2,1)',
  inOut: 'cubic-bezier(.5,0,.2,1)',
  pop: 'cubic-bezier(.3,1.5,.5,1)',
  /** An Escape block: it gathers speed and stops hard. */
  stop: 'cubic-bezier(.3,0,.9,.6)',
} as const;

/** localStorage key that turns every animation off (the browser tests set it). */
export const MOTION_OFF_KEY = 'fearville-motion';

/** Animations are switched off for this browser (tests start past them). */
export function motionSwitchedOff() {
  try {
    return (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(MOTION_OFF_KEY) === 'off'
    );
  } catch {
    return false;
  }
}

/**
 * The viewer asked for less motion: the account's Reduce motion setting,
 * the system setting, or animations switched off for this browser.
 */
export function prefersReducedMotion() {
  if (typeof window === 'undefined') return false;
  const root = document.documentElement;
  return (
    root.classList.contains('reduce-motion') ||
    root.dataset.reducedMotion === 'true' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
    motionSwitchedOff()
  );
}

const SEEN_KEY = 'fearville-moments';
const SEEN_LIMIT = 200;
let memorySeen: string[] = [];

function readSeen(): string[] {
  try {
    const raw = window.sessionStorage.getItem(SEEN_KEY);
    const stored = raw ? (JSON.parse(raw) as string[]) : [];
    // A write that storage refused is still remembered for this page.
    return [...new Set([...stored, ...memorySeen])];
  } catch {
    return memorySeen;
  }
}

function writeSeen(list: string[]) {
  memorySeen = list.slice(-SEEN_LIMIT);
  try {
    window.sessionStorage.setItem(SEEN_KEY, JSON.stringify(memorySeen));
  } catch {
    /* Memory fallback. */
  }
}

/** Whether this tab has already played (or skipped past) a moment. */
export function momentSeen(key: string) {
  return typeof window !== 'undefined' && readSeen().includes(key);
}

/** Record a moment as played in this tab, so it never plays again here. */
export function markMomentSeen(key: string) {
  if (typeof window === 'undefined') return;
  const list = readSeen();
  if (!list.includes(key)) writeSeen([...list, key]);
}

// A view that catches up after the page was away (a reconnect, or a phone
// coming back from the background) brings events that already happened:
// they show their end state instead of playing late.
let catchingUpUntil = 0;

/**
 * Whether `key` names a live event this tab has not shown yet, and records it
 * as shown. `seen` is the caller's own record of the last key: the first key
 * it is given is the one the page loaded into, so it is past, and so is a key
 * that changes while the view catches up.
 */
export function newMoment(
  seen: { current: { key: string | null } | null },
  key: string | null,
) {
  const first = !seen.current;
  if (seen.current?.key === key) return false;
  seen.current = { key };
  if (!key) return false;
  const live = !first && !catchingUp() && !momentSeen(key);
  markMomentSeen(key);
  return live;
}

/** Views in the next `ms` are a catch-up, not live events. */
export function markCatchUp(ms: number) {
  catchingUpUntil = Date.now() + ms;
}

/** Events arriving now are a catch-up (or the page is hidden). */
export function catchingUp() {
  if (typeof document === 'undefined') return false;
  return document.hidden || Date.now() < catchingUpUntil;
}

if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) markCatchUp(1500);
  });
