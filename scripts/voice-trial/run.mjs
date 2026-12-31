// Runs the voice trial against a local LiveKit server with synthetic tones and
// writes docs/voice-trial.md:
//
//   LIVEKIT_SERVER=/path/to/livekit-server \
//     node --experimental-strip-types scripts/voice-trial/run.mjs [--only name]
//
// It needs no account and sends nothing outside this computer. Build the
// server from its published source (docs/voice-trial.md says how).
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { chromium } from 'playwright';
import { liveKit } from '../../lib/voice/provider.ts';
import { report } from './report.mjs';
import {
  KEY,
  RELAY,
  SECRET,
  startRelay,
  startService,
  startStore,
  URL_LOCAL,
} from './service.mjs';

const path = process.env.LIVEKIT_SERVER;
if (!path || !existsSync(path)) {
  console.error('Set LIVEKIT_SERVER to a livekit-server program.');
  process.exit(1);
}
const only = process.argv.includes('--only')
  ? process.argv[process.argv.indexOf('--only') + 1]
  : null;
const LOG = '/tmp/voice-trial-service.log';
writeFileSync(LOG, '');
const provider = liveKit({ url: URL_LOCAL, key: KEY, secret: SECRET });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (value, digits = 1) => Number(value.toFixed(digits));
const median = (values) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const bundle = await build({
  entryPoints: [here('page.js')],
  bundle: true,
  format: 'iife',
  write: false,
});
const site = createServer((_, response) =>
  response
    .writeHead(200, { 'Content-Type': 'text/html' })
    .end('<!doctype html><title>Voice trial</title>'),
);
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_EXECUTABLE || undefined,
  args: [
    '--no-proxy-server',
    '--autoplay-policy=no-user-gesture-required',
    '--use-fake-device-for-media-stream',
  ],
});
/** A page of its own browser profile, as a separate device would be. */
async function device({ microphone = false, relay = false } = {}) {
  const context = await browser.newContext({
    permissions: microphone ? ['microphone'] : [],
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${site.address().port}/`);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  if (relay) await page.evaluate((value) => window.trial.relay(value), RELAY);
  return page;
}
const TONES = Array.from({ length: 21 }, (_, seat) => 1010 + 70 * seat);
/** A group of people, each on one of three devices, each with its own tone. */
async function group(pages) {
  const people = new Map();
  const on = (seat) => pages[seat % pages.length];
  const call = (seat, name, ...args) =>
    on(seat).evaluate(
      ([method, values]) => window.trial[method](...values),
      [name, args],
    );
  return {
    people,
    async join(
      seat,
      room,
      { publish = true, listen = true, speak = publish, token } = {},
    ) {
      const speaker = crypto.randomUUID();
      const pass =
        token ??
        (await provider.pass({ room, speaker, publish, listen }, Date.now()));
      people.set(seat, { room, speaker, pass });
      return call(seat, 'join', {
        id: `${seat}`,
        url: URL_LOCAL,
        token: pass,
        frequency: speak ? TONES[seat] : 0,
      });
    },
    call: (seat, name, ...args) => call(seat, name, `${seat}`, ...args),
    async hears(seat) {
      const heard = await call(seat, 'hears', `${seat}`, TONES);
      return heard.map((frequency) => TONES.indexOf(frequency));
    },
    /** Waits until `seat` hears exactly these seats; null when it never does. */
    async until(seat, expected, limit = 8_000) {
      const start = Date.now();
      const wanted = expected.join();
      let heard;
      while (Date.now() - start < limit) {
        heard = await this.hears(seat);
        if (heard.join() === wanted) return Date.now() - start;
        await wait(40);
      }
      return null;
    },
    /** What a case takes for granted; without it, its result means nothing. */
    async settled(seat, expected) {
      if ((await this.until(seat, expected)) === null)
        throw new Error(
          `Seat ${seat} hears [${await this.hears(seat)}], not [${expected}].`,
        );
    },
    end: (seat) =>
      provider.end(people.get(seat).room, people.get(seat).speaker, Date.now()),
    leaveAll: () =>
      Promise.all(
        pages.map((page) => page.evaluate(() => window.trial.leaveAll())),
      ),
  };
}
const rows = [];
const measures = {};
const record = (area, name, passed, evidence) => {
  rows.push({ area, name, result: passed ? 'pass' : 'fail', evidence });
  console.log(`${passed ? 'pass' : 'FAIL'}  ${area}: ${name} - ${evidence}`);
};
/**
 * The service's own words for refusing, or null when it did not refuse. Any
 * other failure, such as a service that cannot be reached, ends the trial.
 */
const refusal = (promise) =>
  promise.then(
    () => null,
    (error) => {
      const said = String(error);
      const reason =
        /revoked|invalid[a-z ]*token|token[a-z -]*(?:expired|invalid)|signature|unauthorized|permission[a-z ]*|401/i.exec(
          said,
        );
      if (!reason) throw error;
      return reason[0].toLowerCase();
    },
  );
const said = (reason) =>
  reason ? [true, `Refused: "${reason}"`] : [false, 'The service allowed it'];
const seconds = (ms) => (ms === null ? 'never' : `${round(ms / 1000, 2)} s`);
/** Who hears whom, for everyone, twice, a second apart. */
async function matrix(table, expected) {
  const wrong = [];
  const levels = { expected: 0, other: -200 };
  for (let look = 0; look < 2; look++) {
    for (const [seat, seats] of expected) {
      (await table.call(seat, 'levels', TONES)).forEach((level, other) => {
        if (seats.includes(other))
          levels.expected = Math.min(levels.expected, level);
        else levels.other = Math.max(levels.other, level);
      });
      const heard = await table.hears(seat);
      if (heard.join() !== seats.join())
        wrong.push(`${seat} heard [${heard}], not [${seats}]`);
    }
    await wait(1_000);
  }
  return Object.assign(wrong, {
    margin: `The quietest expected tone measured ${Math.round(levels.expected)} dB and the loudest other ${Math.round(levels.other)} dB`,
  });
}
async function bandwidth(table, seats, span) {
  const before = await Promise.all(
    seats.map((seat) => table.call(seat, 'stats')),
  );
  const cpu = service.cpu();
  await wait(span);
  const after = await Promise.all(
    seats.map((seat) => table.call(seat, 'stats')),
  );
  const rate = (key) =>
    seats.map((_, i) => ((after[i][key] - before[i][key]) * 8) / span);
  const lost = after.reduce(
    (sum, row, i) => sum + row.lost - before[i].lost,
    0,
  );
  const received = after.reduce(
    (sum, row, i) => sum + row.received - before[i].received,
    0,
  );
  const concealed = after.reduce(
    (sum, row, i) => sum + row.concealed - before[i].concealed,
    0,
  );
  const samples = after.reduce(
    (sum, row, i) => sum + row.samples - before[i].samples,
    0,
  );
  return {
    up: rate('up'),
    down: rate('down'),
    cpu: (service.cpu() - cpu) / (span / 1000),
    memory: service.memory(),
    lost: lost / Math.max(1, lost + received),
    concealed: concealed / Math.max(1, samples),
  };
}

let service;
const cases = {
  async passes(table) {
    const area = 'Passes';
    record(
      area,
      'The service refuses an ended pass that has not run out',
      await provider.revokes(Date.now()),
      'Asked the service before and after ending an unused pass',
    );
    const room = crypto.randomUUID();
    const right = {
      room,
      speaker: crypto.randomUUID(),
      publish: true,
      listen: true,
    };
    const forged = liveKit({
      url: URL_LOCAL,
      key: KEY,
      secret: 'x'.repeat(48),
    });
    record(
      area,
      'A pass signed with another secret',
      ...said(
        await refusal(
          table.join(0, room, { token: await forged.pass(right, Date.now()) }),
        ),
      ),
    );
    record(
      area,
      'A pass that ran out',
      ...said(
        await refusal(
          table.join(0, room, {
            token: await provider.pass(right, Date.now() - 3_600_000),
          }),
        ),
      ),
    );
    record(
      area,
      'No pass',
      ...said(await refusal(table.join(0, room, { token: 'none' }))),
    );
    await table.join(1, room, { publish: false, listen: true });
    record(
      area,
      'A listen-only pass cannot publish',
      ...said(await refusal(table.call(1, 'speak', TONES[1]))),
    );
    await table.leaveAll();
  },
  async removal(table) {
    const area = 'Removal';
    const room = crypto.randomUUID();
    for (const seat of [0, 1, 2]) await table.join(seat, room);
    await table.settled(0, [1, 2]);
    await table.settled(2, [0, 1]);
    const start = Date.now();
    await table.end(2);
    const answered = Date.now() - start;
    const [silent, deaf] = await Promise.all([
      table.until(0, [1]),
      table.until(2, []),
    ]);
    record(
      area,
      'Others stop hearing a removed speaker',
      silent !== null,
      `${seconds(silent === null ? null : silent + answered)} after the request, heard in samples of 0.35 s that overlap`,
    );
    record(
      area,
      'A removed speaker stops hearing the room',
      deaf !== null,
      `${seconds(deaf === null ? null : deaf + answered)} after the request, heard the same way`,
    );
    const old = table.people.get(2).pass;
    const out = await refusal(table.join(5, room, { token: old }));
    record(
      area,
      'The old pass, still inside its minute, cannot come back',
      ...said(out),
    );
    await wait(1_500);
    record(
      area,
      'The room hears no one new after that attempt',
      (await table.hears(0)).join() === '1',
      `Seat 0 hears [${await table.hears(0)}]`,
    );
    // A speaker whose control connection drops just as the table removes it.
    await table.join(3, room);
    await table.settled(0, [1, 3]);
    await table.call(3, 'dropSignal');
    await table.end(3);
    const gone = await table.until(0, [1]);
    await wait(3_000);
    record(
      area,
      'A speaker removed while reconnecting stays out',
      gone !== null &&
        (await table.hears(0)).join() === '1' &&
        (await table.hears(3)).length === 0,
      `Gone after ${seconds(gone)}, still out 3 s later`,
    );
    await table.leaveAll();
  },
  async switching(table) {
    const area = 'Changing conversation';
    const [square, house] = [crypto.randomUUID(), crypto.randomUUID()];
    for (const seat of [0, 1]) await table.join(seat, square);
    for (const seat of [3, 4]) await table.join(seat, house);
    const gaps = [];
    const leaks = [];
    for (let turn = 0; turn < 5; turn++) {
      const seat = 2 + 3 * (turn + 1);
      await table.join(seat, square);
      await table.settled(0, [1, seat]);
      const start = Date.now();
      await table.end(seat);
      await table.join(seat, house);
      await table.settled(seat, [3, 4]);
      gaps.push(Date.now() - start);
      await table.settled(3, [4, seat]);
      if ((await table.hears(0)).join() !== '1') leaks.push(turn);
      await table.end(seat);
      await table.settled(3, [4]);
    }
    record(
      area,
      'Square to house and never both',
      leaks.length === 0,
      `5 moves; ${seconds(median(gaps))} median from leaving to hearing the house`,
    );
    await table.leaveAll();
  },
  async square(table) {
    const area = 'Full Square';
    const room = crypto.randomUUID();
    const joins = [];
    const speaking = [0, 7, 14];
    for (let seat = 0; seat < 21; seat++)
      joins.push(
        await table.join(seat, room, { speak: speaking.includes(seat) }),
      );
    await wait(1_500);
    const expected = TONES.map((_, seat) => [
      seat,
      speaking.filter((other) => other !== seat),
    ]);
    const wrong = await matrix(table, expected);
    record(
      area,
      '21 people, 3 speaking together',
      wrong.length === 0,
      wrong.length
        ? wrong.slice(0, 3).join('; ')
        : `Every listener heard exactly the other speakers, twice. ${wrong.margin}`,
    );
    const use = await bandwidth(table, [...TONES.keys()], 10_000);
    const listeners = TONES.map((_, seat) => seat).filter(
      (seat) => !speaking.includes(seat),
    );
    measures.square = {
      join: round(median(joins), 0),
      slowest: round(Math.max(...joins), 0),
      up: round(median(speaking.map((seat) => use.up[seat]))),
      idle: round(median(listeners.map((seat) => use.up[seat]))),
      down: round(median(listeners.map((seat) => use.down[seat]))),
      perStream: round(
        median(listeners.map((seat) => use.down[seat])) / speaking.length,
      ),
      cpu: round(use.cpu * 100),
      memory: round(use.memory, 0),
    };
    for (let seat = 0; seat < 21; seat++)
      if (!speaking.includes(seat))
        await table.call(seat, 'speak', TONES[seat]);
    await wait(4_000);
    // With 21 tones side by side, the filled-in packets of this one busy
    // computer smear each into the next, so only a missing voice counts here.
    const missing = [];
    for (let look = 0; look < 2; look++) {
      for (const seat of TONES.keys()) {
        const heard = await table.hears(seat);
        const absent = [...TONES.keys()].filter(
          (other) => other !== seat && !heard.includes(other),
        );
        if (absent.length)
          missing.push(`${seat} missed [${absent.join(', ')}]`);
      }
      await wait(1_000);
    }
    const full = await bandwidth(table, [...TONES.keys()], 10_000);
    record(
      area,
      '21 people all speaking at once',
      missing.length === 0,
      missing.length
        ? `${missing.length} of 42 checks: ${missing.slice(0, 2).join('; ')}`
        : 'Every listener heard all 20 others, twice',
    );
    measures.everyone = {
      down: round(median(full.down)),
      cpu: round(full.cpu * 100),
      memory: round(full.memory, 0),
      lost: round(full.lost * 100, 2),
      concealed: round(full.concealed * 100, 2),
    };
    await table.leaveAll();
  },
  async houses(table) {
    const area = 'Houses';
    const rooms = Array.from({ length: 6 }, () => crypto.randomUUID());
    for (let seat = 0; seat < 20; seat++)
      await table.join(seat, rooms[seat % 6]);
    await wait(2_500);
    const expected = Array.from({ length: 20 }, (_, seat) => [
      seat,
      [...Array(20).keys()].filter(
        (other) => other !== seat && other % 6 === seat % 6,
      ),
    ]);
    const wrong = await matrix(table, expected);
    record(
      area,
      '20 people in 6 houses, all speaking',
      wrong.length === 0,
      wrong.length
        ? wrong.slice(0, 3).join('; ')
        : `Everyone heard their own house and no other, twice. ${wrong.margin}`,
    );
    // The Storyteller speaks to every house and hears none of them.
    const broadcast = crypto.randomUUID();
    await table.join(20, broadcast, { listen: false });
    const heard = [];
    for (const seat of [0, 1, 2, 3, 4, 5]) {
      // The same person joins a second room, to listen only.
      const token = await provider.pass(
        {
          room: broadcast,
          speaker: crypto.randomUUID(),
          publish: false,
          listen: true,
        },
        Date.now(),
      );
      await table.call(seat, 'join2', URL_LOCAL, token);
    }
    await wait(2_000);
    for (const seat of [0, 1, 2, 3, 4, 5]) {
      const now = await table.hears(seat);
      heard.push(
        now.includes(20) && now.join() === [...expected[seat][1], 20].join(),
      );
    }
    record(
      area,
      'A Storyteller broadcast reaches every house',
      heard.every(Boolean),
      `${heard.filter(Boolean).length} of 6 houses heard it over their own voices`,
    );
    const teller = await table.hears(20);
    record(
      area,
      'The Storyteller hears no house',
      teller.length === 0,
      `Heard [${teller}]`,
    );
    const start = Date.now();
    await table.end(20);
    const quiet = await table.until(0, expected[0][1]);
    record(
      area,
      'Ending the broadcast silences it',
      quiet !== null,
      seconds(quiet === null ? null : Date.now() - start),
    );
    await table.leaveAll();
  },
  async network() {
    const area = 'Bad network';
    const relay = await startRelay();
    const page = await device({ relay: true });
    const table = await group([page]);
    const room = crypto.randomUUID();
    await table.join(0, room);
    await table.join(1, room);
    const base = await table.until(0, [1]);
    if (base === null) throw new Error('The relay carries no sound.');
    measures.loss = [];
    for (const loss of [0, 0.05, 0.1, 0.2]) {
      relay.loss = loss;
      await wait(2_000);
      const use = await bandwidth(table, [0, 1], 10_000);
      let heard = 0;
      for (let look = 0; look < 20; look++) {
        if ((await table.hears(0)).includes(1)) heard++;
        await wait(150);
      }
      measures.loss.push({
        loss: loss * 100,
        concealed: round(use.concealed * 100, 2),
        heard,
      });
    }
    relay.loss = 0;
    const last = measures.loss.at(-1);
    record(
      area,
      'Up to 20% of packets lost each way',
      measures.loss.every((row) => row.heard >= 19),
      `At 20% the tone was present in ${last.heard} of 20 samples and ${last.concealed}% of the sound was filled in`,
    );
    relay.move();
    await wait(300);
    const moved = await table.until(0, [1], 20_000);
    record(
      area,
      'The network address changes in a call',
      moved !== null,
      moved === null
        ? 'Not heard again'
        : `Heard again within ${seconds(moved + 300)}`,
    );
    relay.cut = true;
    await wait(8_000);
    const silent = (await table.hears(0)).length === 0;
    relay.cut = false;
    const back = await table.until(0, [1], 30_000);
    record(
      area,
      'No packets for 8 seconds, then back',
      silent && back !== null,
      `Silent during the cut, heard again ${seconds(back)} after it`,
    );
    // Removed while no packet can reach the speaker.
    relay.cut = true;
    await wait(500);
    await table.end(1);
    relay.cut = false;
    await wait(6_000);
    record(
      area,
      'Removed during a cut',
      (await table.hears(0)).length === 0 &&
        (await table.hears(1)).length === 0,
      'Neither side heard the other once packets flowed again',
    );
    relay.stop();
    await page.context().close();
  },
  async device(table) {
    const area = 'Device';
    const room = crypto.randomUUID();
    const refusing = await device();
    await table.join(0, room);
    const listen = await provider.pass(
      { room, speaker: crypto.randomUUID(), publish: true, listen: true },
      Date.now(),
    );
    const denied = await refusing.evaluate(
      async ([url, token]) => {
        const failed = await window.trial
          .join({ id: 'a', url, token, microphone: true })
          .then(
            () => '',
            (error) => error.name,
          );
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        return {
          failed,
          state: window.trial.state('a'),
          hears: window.trial.hears('a', [1010]).length,
        };
      },
      [URL_LOCAL, listen],
    );
    record(
      area,
      'Microphone permission denied',
      denied.failed === 'NotAllowedError' &&
        denied.state === 'connected' &&
        denied.hears === 1,
      `The browser answered ${denied.failed}; the person stayed connected and still heard the room`,
    );
    const phone = await device({ microphone: true });
    const allowed = await provider.pass(
      { room, speaker: crypto.randomUUID(), publish: true, listen: true },
      Date.now(),
    );
    await phone.evaluate(
      ([url, token]) =>
        window.trial.join({ id: 'b', url, token, microphone: true }),
      [URL_LOCAL, allowed],
    );
    const session = await phone.context().newCDPSession(phone);
    await session.send('Page.setWebLifecycleState', { state: 'frozen' });
    await wait(10_000);
    await session.send('Page.setWebLifecycleState', { state: 'active' });
    await wait(2_000);
    const after = await phone.evaluate(() => ({
      state: window.trial.state('b'),
      hears: window.trial.hears('b', [1010]).length,
    }));
    record(
      area,
      'Browser page frozen for 10 seconds, then resumed',
      after.state === 'connected' && after.hears === 1,
      `${after.state}, hearing the room again`,
    );
    await refusing.context().close();
    await phone.context().close();
    await table.leaveAll();
  },
};

const pages = [await device(), await device(), await device()];
const table = await group(pages);
service = await startService(path, { revoke: true, log: LOG });
for (const [name, run] of Object.entries(cases))
  if (!only || only === name) await run(table);
// The service disappears and comes back, as a restart or an outage does. It
// also renews the pass of everyone connected, for ten minutes at a time, so a
// removal has to outlast the restart.
async function outage(store) {
  const kept = store ? 'its records in Redis' : 'its records in memory';
  const room = crypto.randomUUID();
  for (const seat of [0, 1, 2]) await table.join(seat, room);
  await table.settled(0, [1, 2]);
  const renewed = await table.call(2, 'renewed');
  await table.end(2);
  await table.settled(0, [1]);
  await service.stop();
  await wait(600);
  const away = (await table.hears(0)).length === 0;
  service = await startService(path, { revoke: true, store, log: LOG });
  const start = Date.now();
  await table.join(3, room);
  const again = await table.until(3, [0, 1], 15_000);
  record(
    'Outage',
    `Restart in a call, ${kept}`,
    away && again !== null,
    again === null
      ? 'The earlier callers did not come back'
      : `Sound stops at once; everyone is heard again ${seconds(Date.now() - start)} after the restart`,
  );
  const out = await refusal(table.join(4, room, { token: renewed }));
  record('Outage', `Removed before the restart, ${kept}`, ...said(out));
  await table.leaveAll();
}
if (!only || only === 'outage') {
  await outage(false);
  await service.stop();
  const store = await startStore();
  service = await startService(path, {
    revoke: true,
    store: !!store,
    log: LOG,
  });
  if (store) await outage(true);
  await service.stop();
  store?.stop();
  service = await startService(path, { revoke: true, log: LOG });
}
if (!only) {
  const log = readFileSync(LOG, 'utf8');
  measures.log = {
    lines: log.split('\n').length,
    secret: log.includes(SECRET),
  };
  await service.stop();
  // The same server with the setting it ships with.
  service = await startService(path, { revoke: false, log: LOG });
  const kept = await provider.revokes(Date.now());
  const room = crypto.randomUUID();
  await table.join(0, room);
  await table.join(1, room);
  await table.settled(0, [1]);
  await table.end(1);
  await table.settled(0, []);
  const back = !(await refusal(
    table.join(1, room, { token: table.people.get(1).pass }),
  ));
  measures.shipped = {
    detected: !kept,
    back,
    heard: back && (await table.until(0, [1])) !== null,
  };
  console.log('with the setting it ships with', measures.shipped);
}
await service.stop();
await browser.close();
site.close();
if (!only) {
  writeFileSync(
    here('../../docs/voice-trial.md'),
    report({
      rows,
      measures,
      cpus: cpus().length,
      model: cpus()[0].model,
      date: new Date().toISOString().slice(0, 10),
    }),
  );
  console.log('wrote docs/voice-trial.md');
} else console.log(JSON.stringify(measures, null, 2));
