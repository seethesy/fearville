// What a crash report may hold: the parts that can be decided without a
// browser. tests/browser/crash-reports.spec.ts covers when one is sent.
import assert from 'node:assert/strict';
import test from 'node:test';
import { crashConfig, parseCrashConfig } from '../lib/crash-reports/config.ts';
import { deviceOf } from '../lib/crash-reports/device.ts';
import {
  TEST_CRASH,
  crashError,
  safeMessage,
} from '../lib/crash-reports/error.ts';
import { sendCrash, type CrashReport } from '../lib/crash-reports/sentry.ts';
import { readConfig } from '../scripts/wrangler-config.mjs';

const DSN = 'https://key@o1.ingest.example.test/2';

void test('a page gets a configuration only where a DSN is set', () => {
  assert.equal(crashConfig({ ENVIRONMENT: 'local' }), null);
  assert.equal(
    crashConfig({ ENVIRONMENT: 'staging', SENTRY_BROWSER_DSN: '' }),
    null,
  );
  const config = crashConfig({
    ENVIRONMENT: 'staging',
    SENTRY_ENVIRONMENT: 'staging',
    SENTRY_BROWSER_DSN: DSN,
    SENTRY_RELEASE: 'abc123',
    BUILD_ID: 'abc123',
    APPLE_PRIVATE_KEY: 'secret',
  });
  assert.deepEqual(config, {
    dsn: DSN,
    environment: 'staging',
    release: 'abc123',
  });
  assert.deepEqual(parseCrashConfig(JSON.stringify(config)), config);
  for (const content of [null, undefined, '', 'null', '{}', '{"dsn":"x"}'])
    assert.equal(parseCrashConfig(content), null);
});

void test('staging and production send reports, local and tests do not', () => {
  const config = readConfig('wrangler.jsonc') as {
    vars: Record<string, unknown>;
    env: Record<string, { vars: Record<string, unknown> }>;
  };
  assert.equal(crashConfig(config.vars), null);
  for (const environment of ['staging', 'production']) {
    const sent = crashConfig(config.env[environment].vars);
    assert.equal(sent?.environment, environment);
    assert.match(sent.dsn, /^https:\/\/\w+@[\w.]+\.sentry\.io\/\d+$/);
  }
});

void test('a message is sent only when the browser or React wrote it, without the parts that hold data', () => {
  for (const [name, message, sent] of [
    [
      'TypeError',
      "Cannot read properties of undefined (reading 'vampire')",
      'Cannot read properties of undefined',
    ],
    [
      'TypeError',
      'can\'t access property "vampire", a is undefined',
      "can't access property of undefined",
    ],
    [
      'TypeError',
      "undefined is not an object (evaluating 'a.vampire')",
      'undefined is not an object',
    ],
    ['TypeError', 'e.map is not a function', 'e.map is not a function'],
    ['ReferenceError', 'boo is not defined', 'boo is not defined'],
    ['ReferenceError', "Can't find variable: boo", 'boo is not defined'],
    ['RangeError', 'Invalid time value', 'Invalid time value'],
    [
      'TypeError',
      'Failed to fetch dynamically imported module: https://x.test/a.js?seat=1',
      'Failed to fetch dynamically imported module',
    ],
    [
      'Error',
      'Minified React error #31; visit https://react.dev/errors/31?args[]=vampire',
      'Minified React error #31',
    ],
    [
      'SyntaxError',
      "Failed to execute 'querySelector' on 'Document': 'vampire' is not a valid selector.",
      "Failed to execute 'querySelector' on 'Document'",
    ],
    ['Error', TEST_CRASH, TEST_CRASH],
  ])
    assert.equal(safeMessage(name, message), sent, message);
  for (const [name, message] of [
    ['Error', 'Ann is the Vampire.'],
    ['Error', 'Ann is not a function'],
    ['TypeError', 'number 5 is not iterable (cannot read property x)'],
    ['SyntaxError', 'Unexpected token \'A\', "Ann drank" is not valid JSON'],
    ['constructor', 'Ann is the Vampire.'],
    ['Error', ''],
  ])
    assert.equal(safeMessage(name, message), undefined, message);
});

void test('a withheld message is not in the stack or the name either', () => {
  const error = new Error('Ann is\n    at Vampire (Night:1:1)');
  assert.deepEqual(Object.keys(crashError(error)), ['name', 'stack']);
  assert.doesNotMatch(crashError(error).stack, /Ann|Vampire/);
  assert.match(crashError(error).stack, /crash-reports\.test\.ts/);
  error.name = 'Ann the Vampire';
  assert.equal(crashError(error).name, 'Error');
  for (const thrown of ['Ann is the Vampire', { role: 'vampire' }, undefined])
    assert.doesNotMatch(JSON.stringify(crashError(thrown)), /ampire/);
});

void test('the browser and the system come from the user agent', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  const kit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const phone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${kit}`;
  const chrome =
    'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  const ios = { name: 'iOS', version: '18.5' };
  for (const [agent, touch, browser, os] of [
    [
      `${phone} Version/18.5 Mobile/15E148 Safari/604.1`,
      5,
      { name: 'Safari', version: '18.5' },
      ios,
    ],
    // The iOS app's web view.
    [`${phone} Mobile/15E148`, 5, { name: 'WebKit', version: '605.1' }, ios],
    [
      `${phone} CriOS/140.0.7339.39 Mobile/15E148 Safari/604.1`,
      5,
      { name: 'Chrome', version: '140.0' },
      ios,
    ],
    [
      `${mac} ${kit} Version/18.5 Safari/605.1.15`,
      0,
      { name: 'Safari', version: '18.5' },
      { name: 'macOS' },
    ],
    [
      `${mac} ${kit} Version/18.5 Safari/605.1.15`,
      5,
      { name: 'Safari', version: '18.5' },
      { name: 'iOS' },
    ],
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Edg/140.0.0.0`,
      0,
      { name: 'Edge', version: '140.0' },
      { name: 'Windows' },
    ],
    [
      `Mozilla/5.0 (Linux; Android 10; K) ${chrome}`,
      5,
      { name: 'Chrome', version: '140.0' },
      { name: 'Android', version: '10' },
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:142.0) Gecko/20100101 Firefox/142.0',
      0,
      { name: 'Firefox', version: '142.0' },
      { name: 'Linux' },
    ],
    ['', 0, { name: 'Other' }, { name: 'Other' }],
  ] as const)
    assert.deepEqual(deviceOf(agent, touch), { browser, os }, agent);
});

void test('the envelope that leaves holds the report and nothing the SDK adds', async (t) => {
  const sent: { url: string; options: RequestInit }[] = [];
  t.mock.method(globalThis, 'fetch', (url: string, options: RequestInit) => {
    sent.push({ url, options });
    return Promise.resolve(new Response('{}'));
  });
  const report: CrashReport = {
    error: {
      name: 'TypeError',
      message: 'e.map is not a function',
      stack: [
        '',
        '    at Object.draw [as vampire] (https://fearville.test/assets/a.js?seat=7:3:14)',
        '    at Ann the Vampire (chrome-extension://abcdef/inject.js:1:2)',
        '    at https://fearville.test/table?code=1234#x:9:1',
      ].join('\n'),
    },
    source: 'error',
    origin: 'https://fearville.test',
    path: '/table',
    app: 'ios',
    browser: { name: 'WebKit', version: '605.1' },
    os: { name: 'iOS', version: '18.5' },
    table: { code: '1234', phase: 'night' },
  };
  sendCrash({ dsn: DSN, environment: 'staging', release: 'abc123' }, report);
  for (let i = 0; i < 100 && !sent.length; i++)
    await new Promise((resolve) => setTimeout(resolve, 5));

  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /^https:\/\/o1\.ingest\.example\.test\/api\/2\//);
  assert.equal(sent[0].options.credentials, 'omit');
  const [header, item, body] = (sent[0].options.body as string)
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  assert.equal(item.type, 'event');
  const { event_id, timestamp, sdk, ...event } = body;
  assert.ok(event_id && timestamp);
  // What asks Sentry not to store the address the report came from.
  assert.equal(
    (sdk as { settings: { infer_ip: string } }).settings.infer_ip,
    'never',
  );
  assert.deepEqual(event, {
    platform: 'javascript',
    level: 'error',
    release: 'abc123',
    environment: 'staging',
    exception: {
      values: [
        {
          type: 'TypeError',
          value: 'e.map is not a function',
          mechanism: { type: 'error', handled: false },
          stacktrace: {
            // Sentry lists the oldest call first.
            frames: [
              {
                filename: 'https://fearville.test/table',
                function: '?',
                in_app: true,
                lineno: 9,
                colno: 1,
              },
              {
                filename: '<elsewhere>',
                function: '?',
                in_app: false,
                lineno: 1,
                colno: 2,
              },
              {
                filename: 'https://fearville.test/assets/a.js',
                function: 'Object.draw',
                in_app: true,
                lineno: 3,
                colno: 14,
              },
            ],
          },
        },
      ],
    },
    contexts: { browser: report.browser, os: report.os },
    tags: { path: '/table', app: 'ios', table: '1234', phase: 'night' },
  });
  assert.doesNotMatch(JSON.stringify(header), /fearville\.test|1234/);
});
