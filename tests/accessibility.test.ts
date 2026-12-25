// The accessibility scan's rules: what fails a screen, and that the allow-list
// stays honest. The scan itself runs in the browser suite.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  ALLOWED,
  SCREENS,
  judge,
  type AllowedFault,
  type Fault,
} from './browser/accessibility.ts';

const fault: Fault = {
  rule: 'button-name',
  impact: 'critical',
  target: '.vote > button',
  help: 'Buttons must have discernible text',
  matches: ['.vote button'],
};
const entry: AllowedFault = {
  screen: 'day vote',
  rule: 'button-name',
  selector: '.vote button',
  reason: 'Waiting for a new icon set.',
};

void test('a fault fails its screen by rule and element unless the allow-list names it there', () => {
  assert.deepEqual(judge('day vote', [fault], []), [
    'button-name (critical): Buttons must have discernible text — .vote > button',
  ]);
  assert.deepEqual(judge('day vote', [fault], [entry]), []);
  // The entry covers its own rule, element and screen only.
  for (const other of [
    { ...fault, rule: 'color-contrast' },
    { ...fault, matches: [] },
  ])
    assert.equal(judge('day vote', [fault, other], [entry]).length, 1);
  assert.equal(judge('notes', [fault], [entry]).length, 1);
});

void test('an allow-list entry that matches no fault on its screen fails', () => {
  assert.deepEqual(judge('day vote', [], [entry]), [
    'allow-list entry matches nothing, remove it: button-name — .vote button',
  ]);
  assert.deepEqual(judge('notes', [], [entry]), []);
});

void test('every allow-list entry names a scanned screen, a rule, a selector and a reason', () => {
  for (const item of ALLOWED) {
    assert.ok(SCREENS.includes(item.screen), `unknown screen: ${item.screen}`);
    for (const field of ['rule', 'selector', 'reason'] as const)
      assert.ok(
        item[field]?.trim(),
        `${field} missing: ${JSON.stringify(item)}`,
      );
  }
});

void test('one spec scans each key screen', () => {
  const specs = readdirSync('tests/browser')
    .filter((name) => name.endsWith('.spec.ts'))
    .map((name) => readFileSync(`tests/browser/${name}`, 'utf8'))
    .join('\n');
  const scanned = [
    ...specs.matchAll(/expectAccessible\(\w+, '([^']+)'\)/g),
  ].map((match) => match[1]);
  assert.deepEqual(scanned.toSorted(), [...SCREENS].toSorted());
});
