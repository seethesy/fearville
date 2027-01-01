// What the accessibility scan (`expectAccessible` in support.ts) covers and
// how it judges what axe finds. Kept apart from Playwright so
// tests/accessibility.test.ts can check it.
import allowlist from './accessibility-allowlist.json' with { type: 'json' };

/** The key screens, each scanned once, at phone size, by the spec that opens it. */
export const SCREENS = [
  'home',
  'join',
  'play',
  'lobby player',
  'lobby storyteller',
  'setup',
  'night choice',
  'night tasks',
  'dawn',
  'day nomination',
  'appearance',
  'session recap',
  'table rules',
  'advanced rules',
  'day vote',
  'notes',
  'night rite',
  'player sheet',
  'night rite settings',
  'announce winners',
  'game end',
  'player ending',
  'messages',
  'help',
  'profile',
  'friend card',
  'history',
  'spellcaster',
  'support',
] as const;
export type Screen = (typeof SCREENS)[number];

/** A known fault the scan lets through until it is fixed. */
export type AllowedFault = {
  screen: Screen;
  /** The axe rule id, for example `color-contrast`. */
  rule: string;
  /** A CSS selector that matches the faulty elements and nothing else. */
  selector: string;
  /** Why the fault stands. */
  reason: string;
};
export const ALLOWED = allowlist as AllowedFault[];

/** One element that breaks one rule. */
export type Fault = {
  rule: string;
  impact: string;
  /** The selector axe gives for the element. */
  target: string;
  help: string;
  /** The allow-list selectors that match the element. */
  matches: string[];
};

/**
 * What must fail on a screen: every fault the allow-list does not name, and
 * every entry for the screen that no longer matches a fault.
 */
export function judge(
  screen: Screen,
  faults: Fault[],
  allowed: AllowedFault[] = ALLOWED,
) {
  const entries = allowed.filter((entry) => entry.screen === screen);
  const covers = (entry: AllowedFault, fault: Fault) =>
    entry.rule === fault.rule && fault.matches.includes(entry.selector);
  return [
    ...faults
      .filter((fault) => !entries.some((entry) => covers(entry, fault)))
      .map((f) => `${f.rule} (${f.impact}): ${f.help} — ${f.target}`),
    ...entries
      .filter((entry) => !faults.some((fault) => covers(entry, fault)))
      .map(
        (e) =>
          `allow-list entry matches nothing, remove it: ${e.rule} — ${e.selector}`,
      ),
  ];
}
