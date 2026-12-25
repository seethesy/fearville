// The appearance report's reading of Playwright's results, and the container
// its captures run in.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readScreens, reportLines } from '../scripts/appearance-report.mjs';

const spec = (title: string, message?: string) => ({
  title,
  tests: [
    {
      results: [
        message
          ? {
              status: 'failed',
              errors: [{ message }],
              attachments: ['expected', 'actual', 'diff'].map((side) => ({
                name: `${title}-${side}.png`,
                path: `/results/${title}-${side}.png`,
              })),
            }
          : { status: 'passed', errors: [], attachments: [] },
      ],
    },
  ],
});
const report = {
  suites: [
    {
      specs: [
        spec('Home'),
        spec(
          'Lobby',
          'Error: expect(page).toHaveScreenshot(expected) failed\n\n  \u001b[31m3900 pixels (ratio 0.02 of all image pixels) are different.\u001b[39m',
        ),
        spec(
          'Notes',
          'Expected an image 390px by 500px, received 390px by 1000px. 39 pixels (ratio 0.01 of all image pixels) are different.',
        ),
      ],
      suites: [
        {
          specs: [
            spec('Play', "Error: A snapshot doesn't exist at play.png."),
            spec('Day vote', 'Error: expect(locator).toBeVisible() failed'),
          ],
        },
      ],
    },
  ],
};
const size = (file: string) => ({
  width: 390,
  height: file.includes('Notes-actual') ? 1000 : 500,
});

void test('each screen reads as unchanged, changed with its share of pixels, new or not captured', () => {
  const screens = readScreens(report, size);
  assert.deepEqual(
    screens.map(({ title, state }) => [title, state]),
    [
      ['Home', 'unchanged'],
      ['Lobby', 'changed'],
      ['Notes', 'changed'],
      ['Play', 'new'],
      ['Day vote', 'failed'],
    ],
  );
  assert.equal(screens[1].share, 0.02);
  assert.deepEqual(screens[1].images, {
    before: '/results/Lobby-expected.png',
    after: '/results/Lobby-actual.png',
    difference: '/results/Lobby-diff.png',
  });
  assert.deepEqual(reportLines(screens, { baseline: true }).slice(2), [
    "2 of 5 screens look different from `main`. Their before, after and difference pictures are in this run's `appearance-changes` artifact.",
    '',
    '| Screen | Result | Pixels that differ |',
    '| --- | --- | --- |',
    '| Home | Unchanged |  |',
    '| Lobby | **Changed** | 2.0% |',
    '| Notes | **Changed** | under 0.1%, page height 500 to 1000 px |',
    '| Play | No picture on `main` yet |  |',
    '| Day vote | Could not be captured |  |',
  ]);
});

void test('the report says so when nothing changed, there is no baseline or nothing was captured', () => {
  const same = readScreens({ suites: [{ specs: [spec('Home')] }] }, size);
  assert.match(
    reportLines(same, { baseline: true })[2],
    /^No screen looks different/,
  );
  assert.match(
    reportLines(same, { baseline: false })[2],
    /^There is no baseline from `main` yet/,
  );
  assert.match(
    reportLines(readScreens({}), { baseline: true })[2],
    /^No screen was captured/,
  );
});

void test('the captures run in the container of the installed Playwright version', () => {
  const { devDependencies } = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.match(
    readFileSync('.github/workflows/appearance.yml', 'utf8'),
    new RegExp(
      `mcr\\.microsoft\\.com/playwright:v${devDependencies['@playwright/test'].replaceAll('.', '\\.')}-`,
    ),
  );
});
