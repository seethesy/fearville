// Help tutorials and the rules reference match the December 2026
// release.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOST_TOUR } from '../lib/tutorials/content/host.ts';
import { TUTORIALS } from '../lib/tutorials/content.ts';
import { WHATS_NEW } from '../lib/tutorials/whats-new-entries.ts';
import { hasUnread, seenId } from '../lib/tutorials/whats-new.ts';
import { usingFearville } from '../lib/game/rules-reference.ts';

const step = (id: string, title: string) => {
  const tutorial = [...HOST_TOUR, ...TUTORIALS].find((t) => t.id === id);
  const found = tutorial?.steps.find((s) => s.title === title);
  assert.ok(found, `${id}: ${title}`);
  return found.body;
};

void test('the Storyteller tour describes Standard/Plus and setup picks', () => {
  const script = step('tour.lobby', 'Roles');
  assert.match(script, /Standard for 5–10 players and Plus for 8–20/);
  assert.match(script, /switch to Plus/);
  assert.match(script, /role preset/);
  assert.match(
    step('tour.lobby', 'Seats'),
    /tap it and then the player, or drag it/,
  );
  assert.doesNotMatch(step('tour.lobby', 'Seats'), /Shuffle/);
  const picks = step('tour.lobby', 'Setup picks');
  assert.match(picks, /stays empty until you choose it yourself/);
  assert.match(picks, /saves as you make it/);
  // tests/tutorials.test.ts forbids character and team names in tutorials.
  assert.match(picks, /targets, wards and masks/);
  assert.match(step('tour.lobby', 'Night Rite and vigils'), /off until/);
});

void test('section guides mention the avatars and the rating every game uses', () => {
  const look = step('section.cosmetic', 'Your appearance');
  assert.match(look, /four hand-drawn characters and a background/);
  const record = step('section.stats', 'Your record');
  assert.doesNotMatch(record, /ranked rating/);
  assert.match(record, /Elo rating/);
});

void test('Using Fearville covers setup picks, Abstain, night choices and saved seats', () => {
  const section = usingFearville()
    .map((step) => `${step.title} ${step.body}`)
    .join(' ');
  assert.match(section, /choose every setup pick themselves/);
  assert.match(section, /Yes, No or Abstain/);
  assert.match(section, /the vote dialog starts on Abstain/);
  assert.match(section, /appears in the Tonight card on your Game tab/);
  assert.match(section, /iPhone app, the Storyteller asks in Messages/);
  assert.doesNotMatch(section, /Save your Sign in/);
  assert.doesNotMatch(section, /Submit Yes or No/);
});

void test('no tutorial mentions a Fools team', () => {
  for (const t of [...HOST_TOUR, ...TUTORIALS])
    for (const s of t.steps)
      assert.doesNotMatch(`${s.title} ${s.body}`, /\bFools?\b/, t.id);
});

// The December release and the Horrors rosters in What's new.
void test('What’s new has the rosters entry above the 11 December release', () => {
  // Later releases (such as Divine Celestials) sit above these two.
  const latest = WHATS_NEW.find((e) => e.date === '2026-12-12' && !e.id)!;
  const december = WHATS_NEW.find((e) => e.date === '2026-12-11')!;
  assert.equal(WHATS_NEW.indexOf(december), WHATS_NEW.indexOf(latest) + 1);
  assert.ok(latest.date > december.date);
  assert.equal(
    hasUnread([seenId(december)], WHATS_NEW),
    true,
    'readers of 11 December see the dot again',
  );
  const text = (e: typeof latest) => e.points.join(' ');
  for (const words of [/no Fools team/, /Standard for 5–10/, /Abstain/])
    assert.match(text(december), words);
  for (const words of [/Gargoyle/, /masks/, /Rules page/, /rated/, /2:30/])
    assert.match(text(latest), words);
});

// What's new announces Divine Celestials.
void test('What’s new announces Divine Celestials', () => {
  const entry = WHATS_NEW.find((e) => e.id === '2026-12-12-b')!;
  const text = entry.points.join(' ');
  for (const words of [
    /Divine Celestials replaces Holy Moon and Stars/,
    /5–10 players and Divine Celestials Plus 8–20/,
    /curses/,
    /Quasar/,
    // The Standard and Plus revision.
    /18 roles and 30 roles/,
    /Supernova/,
  ])
    assert.match(text, words);
});
