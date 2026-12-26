'use client';
import { useSyncExternalStore } from 'react';
import { RulesReference } from '@/components/rules-reference';
import { useRemoteSwitches } from '@/components/remote-switches';
import { puzzleGamesOn } from '@/lib/flags/catalog';
import {
  REFERENCE_SCRIPTS,
  type ReferenceScript,
} from '@/lib/game/rules-reference';

/** localStorage: the script whose sign was chosen last on this device. */
const SCRIPT_KEY = 'fearville-rules-script';
function lastScript() {
  try {
    const id = window.localStorage.getItem(SCRIPT_KEY);
    return REFERENCE_SCRIPTS.find((script) => script.id === id)?.id;
  } catch {
    return undefined;
  }
}
function rememberScript(script: ReferenceScript) {
  try {
    window.localStorage.setItem(SCRIPT_KEY, script);
  } catch {
    /* The next visit starts on the first script. */
  }
}
const never = () => () => {};

/**
 * The public rules, starting on the script chosen last. Only the puzzle games
 * that are on have a guide.
 */
export function RulesBrowser() {
  const guides = puzzleGamesOn(useRemoteSwitches());
  const start = useSyncExternalStore(never, lastScript, () => undefined);
  return (
    <RulesReference
      start={start}
      onScript={rememberScript}
      riteGuides={guides}
    />
  );
}
