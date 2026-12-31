// Voice in the app itself, before it is switched on for anyone: the compiled
// Worker, 21 browsers at one table of 20 players and their Storyteller, and a
// LiveKit server on this computer. Every microphone is a steady tone of its
// own, made here, and what a seat hears is read from the sound its page plays.
//
//   LIVEKIT_SERVER=/path/to/livekit-server \
//     node --experimental-strip-types scripts/voice-trial/table.mjs [folder]
//
// Run `npm run build` and the local migrations first, or keep a build from
// `buildWithDatabase` (scripts/local-worker.mjs). Pictures of the pages go to
// `folder` when one is named. It needs no account and sends nothing outside
// this computer. docs/voice.md says what it proves and what it cannot.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { MOTION_OFF_KEY } from '../../lib/motion.ts';
import { OPENED_KEY } from '../../lib/first-paint.ts';
import { discoveryGame } from '../../tests/online-table.ts';
import { closeNightChoices } from '../../tests/wait-for.ts';
import {
  builtDatabase,
  migrateDatabase,
  startLocalWorker,
} from '../local-worker.mjs';
import { hearing } from './hearing.mjs';
import { KEY, SECRET, startService, URL_LOCAL } from './service.mjs';

const path = process.env.LIVEKIT_SERVER;
if (!path || !existsSync(path)) {
  console.error('Set LIVEKIT_SERVER to a livekit-server program.');
  process.exit(1);
}
const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const LOG = '/tmp/voice-table-service.log';
writeFileSync(LOG, '');
const began = Date.now();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const names = (seats) => seats.join(', ') || 'nobody';
/** One thing the exercise shows. Each step starts where the last one ended. */
async function step(name, run) {
  const start = Date.now();
  const shown = await run().catch(async (error) => {
    console.log(`FAIL  ${name}: ${error.message.slice(0, 600)}`);
    for (const id of pictures ? ['host', 'p1'] : [])
      await seats[id].page.screenshot({
        path: join(pictures, `fail-${id}.png`),
      });
    throw error;
  });
  const took = ((Date.now() - start) / 1000).toFixed(1);
  console.log(`pass  ${name}: ${shown} (${took} s)`);
}

let service = await startService(path, { revoke: true, log: LOG });
Object.assign(process.env, {
  VOICE_URL: URL_LOCAL,
  VOICE_API_KEY: KEY,
  VOICE_API_SECRET: SECRET,
});
const logDir = '/tmp/voice-table';
const worker = await startLocalWorker({
  logDir,
  template: builtDatabase() ?? (await migrateDatabase({ logDir })),
});
const sql = async (text) => {
  const response = await fetch(worker.sql, { method: 'POST', body: text });
  const answer = await response.text();
  assert.ok(response.ok, answer);
  return JSON.parse(answer);
};

// ---- The table --------------------------------------------------------------
const CODE = 'VOICE1';
const game = discoveryGame(CODE, 20, 3_000);
const tokens = {};
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
await sql(
  [
    `INSERT INTO sessions(code,state,version,created) VALUES (${quote(CODE)},${quote(JSON.stringify(game))},0,1)`,
    ...['host', ...game.players.map((p) => p.id)].map((id) => {
      tokens[id] = randomUUID() + randomUUID();
      const hash = createHash('sha256').update(tokens[id]).digest('hex');
      return `INSERT INTO members(token_hash,code,player,host,expires) VALUES ('${hash}',${quote(CODE)},${quote(id)},${Number(id === 'host')},${Date.now() + 3_600_000})`;
    }),
    `INSERT OR REPLACE INTO feature_flags(environment,key,value,updated_at,updated_by) VALUES ('local','online.voice','"on"',1,'voice-trial')`,
  ].join(';\n'),
);
async function api(seat, command) {
  const response = await fetch(worker.url + '/api/game', {
    method: command ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + tokens[seat],
      'Content-Type': 'application/json',
      'cf-connecting-ip': `voice-table-${randomUUID()}`,
    },
    ...(command && { body: JSON.stringify(command) }),
  });
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  return command ? data.game : data;
}
/** An action of the Storyteller, for the phase it is pressed in as in the app. */
async function host(command) {
  const { version, day, night, phase } = await api('host');
  return api('host', {
    ...command,
    version,
    phaseToken: `${day}:${night}:${phase}`,
  });
}

// ---- The seats --------------------------------------------------------------
const SEATS = ['host', ...game.players.map((p) => p.id)];
const tone = (seat) => 1010 + 70 * SEATS.indexOf(seat);
const TONES = SEATS.map(tone);
// Chromium plays 16 sounds at most, and each page takes two: what it hears and
// what listens to that. So the seats are spread over several browsers.
const browsers = await Promise.all(
  Array.from({ length: 4 }, () =>
    chromium.launch({
      executablePath: process.env.PW_CHROMIUM_EXECUTABLE || undefined,
      args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required'],
    }),
  ),
);
const contacted = new Set();
const problems = [];
class Seat {
  constructor(id) {
    this.id = id;
    /** The places this page was given, in order. */
    this.places = [];
  }
  async open() {
    const browser = browsers[SEATS.indexOf(this.id) % browsers.length];
    this.context = await browser.newContext({
      viewport:
        this.id === 'host'
          ? { width: 1280, height: 900 }
          : { width: 390, height: 844 },
      deviceScaleFactor: 2,
      extraHTTPHeaders: { 'cf-connecting-ip': `voice-table-${this.id}` },
    });
    await this.context.addCookies([
      { name: 'ct_session', value: tokens[this.id], url: worker.url },
    ]);
    await this.context.addInitScript(
      ({ off, opened }) => {
        localStorage.setItem(off, 'off');
        sessionStorage.setItem(opened, '1');
      },
      { off: MOTION_OFF_KEY, opened: OPENED_KEY },
    );
    await this.context.addInitScript(hearing, tone(this.id));
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(15_000);
    // A new seat meets a queue of tutorials; each is skipped when in the way.
    const skip = this.page.getByRole('button', { name: 'Skip', exact: true });
    const tutorial = this.page.getByRole('dialog').filter({ has: skip });
    await this.page.addLocatorHandler(
      tutorial,
      async () => {
        for (let queued = 0; queued < 12; queued++)
          if (await skip.first().isVisible())
            await skip
              .first()
              .press('Enter', { timeout: 1_000 })
              .catch(() => undefined);
      },
      { noWaitAfter: true },
    );
    this.page.on('request', (r) => contacted.add(new URL(r.url()).origin));
    this.page.on('pageerror', (e) => problems.push(`${this.id}: ${e.message}`));
    this.page.on('websocket', (socket) => {
      contacted.add(new URL(socket.url()).origin);
      if (!socket.url().includes('/api/table/socket')) return;
      socket.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string' || !payload.startsWith('{')) return;
        const frame = JSON.parse(payload);
        if (frame.type === 'voice' && frame.pass) this.places.push(frame);
      });
    });
    await this.load();
  }
  /** The table's Messages tab, where voice stands. */
  async load() {
    await this.page.goto(worker.url + '/table');
    await this.page
      .getByRole('tab', { name: /^Messages/ })
      .click({ timeout: 40_000 });
    await this.button('Join voice').waitFor();
  }
  button = (name) =>
    this.page
      .getByRole('region', { name: 'Village Square' })
      .getByRole('button', { name, exact: true })
      .first();
  press = (name) => this.button(name).click();
  /** The same button in voice's bar, which every other tab has. */
  bar = (name) =>
    this.page
      .getByRole('region', { name: 'Voice', exact: true })
      .getByRole('button', { name, exact: true });
  tab = (name) => this.page.getByRole('tab', { name }).click();
  status = () =>
    this.page
      .getByRole('region', { name: 'Voice', exact: true })
      .locator('output')
      .last()
      .innerText();
  async says(pattern, limit = 15_000) {
    const start = Date.now();
    let text = '';
    while (Date.now() - start < limit) {
      text = await this.status().catch(() => '');
      if (pattern.test(text)) return text;
      await wait(50);
    }
    const why = await this.page
      .getByRole('region', { name: 'Village Square' })
      .getByRole('alert')
      .allInnerTexts();
    throw new Error(
      `${this.id} reads “${text}” ${why.join(' ')}, not ${pattern}.`,
    );
  }
  async join() {
    await this.press('Join voice');
    await this.says(/You are listening/);
  }
  async micOn() {
    await this.press('Turn microphone on');
    await this.says(/can hear you/);
  }
  micOff = () => this.press('Turn microphone off');
  /** The newest pass to the seat's own conversation. */
  pass = () => this.places.findLast((x) => x.channel !== 'broadcast').pass;
  /** Microphones this page holds open. */
  mics = () => this.page.evaluate(() => window.hearing.mics());
  async hears() {
    const heard = await this.page.evaluate(
      (tones) => window.hearing.hears(tones),
      TONES,
    );
    return heard.map((frequency) => SEATS[TONES.indexOf(frequency)]);
  }
}
const seats = Object.fromEntries(SEATS.map((id) => [id, new Seat(id)]));
const all = Object.values(seats);
/** Waits until each named seat hears exactly these. Resolves with how long. */
async function until(expected, limit = 15_000) {
  const start = Date.now();
  await Promise.all(
    Object.entries(expected).map(async ([id, wanted]) => {
      for (;;) {
        const heard = await seats[id].hears();
        if (heard.join() === wanted.join()) return;
        if (Date.now() - start > limit)
          throw new Error(`${id} hears ${names(heard)}, not ${names(wanted)}`);
        await wait(60);
      }
    }),
  );
  return Date.now() - start;
}
/** Everyone in `who` hears the others of `speakers`. */
const among = (who, speakers) =>
  Object.fromEntries(who.map((id) => [id, speakers.filter((x) => x !== id)]));
/** What `among` says is still true after a while. */
async function stays(expected, ms = 1_500) {
  await wait(ms);
  await until(expected, 0);
}
/** Whether the voice service lets a pass in, asked as a client would. */
const admits = (pass) =>
  new Promise((resolve) => {
    const socket = new WebSocket(
      `${URL_LOCAL}/rtc?access_token=${pass}&auto_subscribe=0&protocol=16&sdk=js`,
    );
    socket.addEventListener('open', () => {
      socket.close();
      resolve(true);
    });
    socket.addEventListener('error', () => resolve(false));
  });
/** The table takes a pass back within a moment of its end. */
async function ended(pass) {
  for (let tries = 0; await admits(pass); tries++) {
    assert.ok(tries < 20, 'an old pass still lets its holder in');
    await wait(100);
  }
}
/** A socket beside the seat's page, as a changed client would open. */
async function stranger(id) {
  const socket = new WebSocket(
    `${worker.url.replace('http', 'ws')}/api/table/socket?code=${CODE}`,
    { headers: { Authorization: 'Bearer ' + tokens[id] } },
  );
  const frames = [];
  socket.addEventListener('message', ({ data }) => {
    if (String(data).startsWith('{')) frames.push(JSON.parse(data));
  });
  const next = async (match) => {
    for (let i = 0; i < 400; i++) {
      const found = frames.find(match);
      if (found) return found;
      await wait(25);
    }
    throw new Error('No answer came.');
  };
  await next((f) => f.type === 'view');
  return {
    close: () => socket.close(),
    async ask(channel) {
      const request = randomUUID();
      const { transcript } = frames.find((f) => f.type === 'view').data.online;
      socket.send(
        JSON.stringify({ type: 'voice', id: request, transcript, channel }),
      );
      return next((f) => f.type === 'voice' && f.id === request);
    },
  };
}
/** What each kind of picture has in the middle of the page. */
const SUBJECTS = {
  region: 'Voice',
  dialog: /voice/i,
  button: 'Players’ voices',
};
const shoot = async (id, name, where = 'region') => {
  if (!pictures) return;
  const { page } = seats[id];
  await page
    .getByRole(where, { name: SUBJECTS[where], exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(pictures, `${name}.png`) });
};
const houseOf = async (id) =>
  (await api(id)).online.directory.houses.find((h) => h.owner.id === id);

try {
  await step('21 browsers open the table and join voice', async () => {
    for (let i = 0; i < all.length; i += 7)
      await Promise.all(all.slice(i, i + 7).map((seat) => seat.open()));
    const start = Date.now();
    await Promise.all(all.map((seat) => seat.join()));
    const mics = await Promise.all(all.map((seat) => seat.mics()));
    assert.deepEqual(new Set(mics), new Set([0]), 'a microphone opened');
    return `all in within ${Date.now() - start} ms, every microphone off and unopened`;
  });

  await step('three speak at once in the Square', async () => {
    await Promise.all(['p1', 'p2', 'p3'].map((id) => seats[id].micOn()));
    const heard = among(SEATS, ['p1', 'p2', 'p3']);
    const took = await until(heard);
    await stays(heard);
    await shoot('p1', 'square-phone');
    return `all 21 seats hear them, and themselves not, within ${took} ms`;
  });

  const HOUSES = { p4: ['p5', 'p6'], p7: ['p8', 'p9'], p10: ['p11', 'p12'] };
  await step('someone who walks off in mid-sentence is cut off', async () => {
    // p1 is still speaking in the Square when they open their house.
    await seats.p1.press('Enter my house');
    const took = await until({ p2: ['p3'], p20: ['p2', 'p3'], p1: [] });
    await seats.p1.says(/listening in your house. Nobody can hear you/);
    assert.equal(await seats.p1.mics(), 0);
    await ended(seats.p1.places[0].pass);
    return `the Square hears the rest only, ${took} ms after the tap; the device is closed, and the Square’s pass from before is refused`;
  });

  await step('three houses speak at the same time', async () => {
    for (const [owner, guests] of Object.entries(HOUSES)) {
      await seats[owner].press('Enter my house');
      await seats[owner].press('Unlock the door');
      const { name } = await houseOf(owner);
      for (const id of guests) await seats[id].press(`Enter ${name}`);
      for (const id of guests) await seats[id].says(/listening in/);
      await seats[owner].press('Lock the door');
    }
    await Promise.all(
      Object.entries(HOUSES)
        .flatMap(([owner, guests]) => [owner, guests[0]])
        .map((id) => seats[id].micOn()),
    );
    const heard = {
      ...among(['p13', 'p20', 'host'], ['p2', 'p3']),
      p1: [],
    };
    for (const [owner, guests] of Object.entries(HOUSES))
      Object.assign(heard, among([owner, ...guests], [owner, guests[0]]));
    const took = await until(heard);
    await stays(heard);
    return `each hears its own room and no other, within ${took} ms`;
  });

  await step('a changed client cannot listen in on a house', async () => {
    const house = await houseOf('p7');
    const socket = await stranger('p13');
    const own = await stranger('p8');
    const answers = [
      await socket.ask('house:' + house.id),
      await socket.ask('broadcast'),
      await own.ask('house:' + house.id),
    ];
    socket.close();
    own.close();
    for (const answer of answers) {
      assert.equal(answer.ok, false);
      assert.equal('pass' in answer, false);
    }
    return `refused: “${answers[0].error}”, also for a member’s second connection`;
  });

  await step('the Storyteller enters a locked house in sight', async () => {
    const { name } = await houseOf('p4');
    await seats.host.press(`Enter ${name}`);
    const took = await until({ host: ['p4', 'p5'], p13: ['p2', 'p3'] });
    await seats.p6.page
      .getByRole('list', { name: /^In .*house/ })
      .getByText(/Storyteller/)
      .first()
      .waitFor();
    await seats.host.press('Leave house');
    await until({ host: ['p2', 'p3'] });
    return `hears it ${took} ms after the tap, listed inside for everyone there; hears the Square again after leaving`;
  });

  await step('the Storyteller speaks to everyone', async () => {
    const before = await seats.host.hears();
    await seats.host.press('Speak to everyone');
    const everyone = {
      p1: ['host'],
      p13: ['host', 'p2', 'p3'],
      p6: ['host', 'p4', 'p5'],
      p9: ['host', 'p7', 'p8'],
      p12: ['host', 'p10', 'p11'],
      host: before,
    };
    const took = await until(everyone);
    await stays(everyone);
    await seats.p6.page
      .getByText('The Storyteller is speaking to everyone.')
      .first()
      .waitFor();
    await shoot('p6', 'broadcast-house-phone');
    await shoot('host', 'broadcast-storyteller');
    const cast = ['host', 'p6'].map((id) => seats[id].places.at(-1));
    await seats.host.press('Stop speaking to everyone');
    const after = await until({ p1: [], p6: ['p4', 'p5'], p13: ['p2', 'p3'] });
    for (const { channel, pass } of cast) {
      assert.equal(channel, 'broadcast');
      await ended(pass);
    }
    return `heard in the Square and in four locked houses after ${took} ms, and gone ${after} ms after it ends; the Storyteller hears no house through it`;
  });

  await step('a muted player stays muted wherever they go', async () => {
    const { transcript } = (await api('host')).online;
    const old = seats.p2.pass();
    // By the Storyteller's own hand, on a phone.
    const { page } = seats.host;
    await page.setViewportSize({ width: 390, height: 844 });
    await seats.host.press('Players’ voices');
    const list = page.getByRole('dialog', { name: 'Players’ voices' });
    await list
      .getByRole('button', { name: 'Mute Player 2', exact: true })
      .click();
    const took = await until({ p13: ['p3'], p2: ['p3'] });
    await list.getByText('Muted', { exact: false }).first().waitFor();
    await shoot('host', 'mutes-phone', 'dialog');
    await list.getByRole('button', { name: 'Done' }).click();
    await shoot('host', 'controls-phone', 'button');
    await page.setViewportSize({ width: 1280, height: 900 });
    await seats.p2.says(/muted you/);
    assert.equal(await seats.p2.mics(), 0);
    assert.equal(
      await seats.p2.button('Turn microphone on').isDisabled(),
      true,
    );
    await seats.p2.press('Enter my house');
    await seats.p2.says(/your house. The Storyteller muted you/);
    await seats.p2.press('Leave house');
    await seats.p2.says(/Village Square. The Storyteller muted you/);
    await shoot('p2', 'muted-phone');
    await seats.p2.load();
    await seats.p2.join();
    await seats.p2.says(/muted you/);
    await ended(old);
    await host({ action: 'unmuteVoice', player: 'p2', transcript });
    await seats.p2.says(/listening in the Village Square. Nobody can hear you/);
    assert.equal(await seats.p2.mics(), 0);
    await stays({ p13: ['p3'] });
    return `silent ${took} ms after the mute, also in a house, back in the Square and after a reload; lifting it opens no microphone`;
  });

  await step(
    'a page that reloads comes back with its microphone off',
    async () => {
      const old = seats.p3.pass();
      await seats.p3.load();
      await until({ p13: [], p20: [] });
      await seats.p3.join();
      await stays({ p13: [], p20: [] });
      await ended(old);
      return 'and the pass from before is refused';
    },
  );

  await step('blocking and deafening stop the sound here only', async () => {
    await seats.p3.micOn();
    await until({ p13: ['p3'], p14: ['p3'] });
    // A full Square folds its people under one line.
    await seats.p13.page.getByText(/^In voice here \(\d+\)$/).click();
    await seats.p13.press('Adjust Player 3');
    await shoot('p13', 'adjust-phone');
    await seats.p13.press('Mute Player 3 for me');
    await seats.p14.press('Deafen');
    await until({ p13: [], p14: [], p15: ['p3'] });
    await seats.p13.press('Hear Player 3 again');
    await seats.p14.press('Deafen');
    await until({ p13: ['p3'], p14: ['p3'] });
    await seats.p3.micOff();
    await until({ p13: [], p14: [] });
    return 'the others go on hearing, and both hear again when they ask to';
  });

  await step('an open microphone stays in view on another tab', async () => {
    await seats.p15.micOn();
    await until({ p13: ['p15'] });
    await seats.p15.tab(/^Notes/);
    await seats.p15.page.mouse.wheel(0, 5_000);
    await wait(300);
    const off = seats.p15.bar('Turn microphone off');
    const { y, height } = await off.boundingBox();
    assert.ok(y >= 0 && y + height <= 844, `the button stands at ${y}`);
    await shoot('p15', 'bar-phone');
    await off.click();
    await until({ p13: [] });
    assert.equal(await seats.p15.mics(), 0);
    await seats.p15.tab(/^Messages/);
    return 'scrolled to the end of Notes, and turned off from there';
  });

  await step('hold to talk', async () => {
    const { page } = seats.p15;
    await seats.p15.press('Voice settings');
    await shoot('p15', 'settings-phone', 'dialog');
    await page.getByRole('checkbox', { name: 'Hold to talk' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    const button = seats.p15.button('Hold to talk');
    await button.hover();
    const start = Date.now();
    await page.mouse.down();
    await until({ p13: ['p15'] });
    const took = Date.now() - start;
    await page.mouse.up();
    const after = await until({ p13: [] });
    // The keyboard, with the key still down when the button loses focus.
    await button.focus();
    await page.keyboard.down('Space');
    await until({ p13: ['p15'] });
    await page.evaluate(() => document.activeElement.blur());
    await until({ p13: [] });
    assert.equal(await seats.p15.mics(), 0);
    await page.keyboard.up('Space');
    return `heard ${took} ms after the press and silent ${after} ms after the release; by keyboard too, and losing focus ends it`;
  });

  await step('closing one house ends its voice', async () => {
    const { transcript } = (await api('host')).online;
    const { id } = await houseOf('p10');
    const old = seats.p11.pass();
    await host({ action: 'closeHouse', house: id, transcript });
    const took = await until({ p10: [], p11: [], p12: [], p8: ['p7'] });
    for (const x of ['p10', 'p11', 'p12'])
      await seats[x].says(/listening in the Village Square/);
    assert.equal((await seats.p10.mics()) + (await seats.p11.mics()), 0);
    await ended(old);
    return `silent within ${took} ms, everyone back in the Square with the microphone off, the house’s pass refused; the next house speaks on`;
  });

  await step('the recall brings everyone back in silence', async () => {
    const { transcript } = (await api('host')).online;
    const old = seats.p4.pass();
    await host({ action: 'recallToSquare', transcript });
    const took = await until(among(SEATS, []));
    for (const x of ['p1', 'p4', 'p5', 'p7', 'p8'])
      await seats[x].says(/listening in the Village Square/);
    const mics = await Promise.all(all.map((seat) => seat.mics()));
    assert.deepEqual(new Set(mics), new Set([0]));
    await ended(old);
    return `nobody hears anyone ${took} ms later, no microphone is open, and a house’s pass is refused`;
  });

  await step('the voice service stops, and the table goes on', async () => {
    await seats.p1.micOn();
    await until({ p13: ['p1'] });
    await service.stop();
    await seats.p1.says(/^You are not in voice|^Joining voice/, 30_000);
    assert.equal(await seats.p1.mics(), 0);
    const box = seats.p1.page.getByRole('textbox', {
      name: 'Message the Village Square',
    });
    await box.fill('Written while voice is gone');
    await box.press('Enter');
    await seats.p13.page
      .getByRole('log')
      .getByText('Written while voice is gone')
      .first()
      .waitFor();
    await host({ action: 'advance' });
    assert.equal((await api('p1')).phase, 'discussion');
    await seats.p1.says(/^You are not in voice/, 40_000);
    await shoot('p1', 'service-gone-phone');
    service = await startService(path, { revoke: true, log: LOG });
    await Promise.all(
      all.map(async (seat) => {
        // Some come back by themselves. The rest ask, and the table asks the
        // service again every ten seconds at most.
        const start = Date.now();
        while (Date.now() - start < 60_000) {
          const text = await seat.says(/^You are (not in voice|listening)/);
          if (text.startsWith('You are listening')) return;
          await seat.press('Try again').catch(() => undefined);
          await wait(1_000);
        }
        throw new Error(`${seat.id} did not get back into voice.`);
      }),
    );
    return 'the microphone closes, writing and the day go on, and all 21 are back once it runs again, by themselves or with Try again';
  });

  await step(
    'Night silences everyone, and dawn wakes no microphone',
    async () => {
      await seats.p1.micOn();
      await until({ p13: ['p1'] });
      const old = seats.p1.pass();
      while ((await host({ action: 'advance' })).phase !== 'dayReview');
      await stays({ p13: ['p1'] }, 300);
      await host({ action: 'finishDay' });
      const took = await until(among(SEATS, []));
      await seats.p1.says(/closed for the night/);
      assert.equal(await seats.p1.mics(), 0);
      await ended(old);
      const socket = await stranger('p1');
      const answer = await socket.ask('square');
      socket.close();
      assert.equal(answer.ok, false);
      assert.equal(
        await seats.host.button('Speak to everyone').isDisabled(),
        true,
      );
      await shoot('p1', 'night-phone');
      await closeNightChoices(() => api('host'), sql);
      for (let i = 0; i < 40; i++)
        if (!(await host({ action: 'nightSkip' }).catch(() => null))) break;
      await host({ action: 'dawn' });
      for (const seat of all) await seat.says(/You are listening/, 30_000);
      await stays(among(SEATS, []), 500);
      const mics = await Promise.all(all.map((seat) => seat.mics()));
      assert.deepEqual(new Set(mics), new Set([0]));
      return `silent ${took} ms after nightfall, no pass at night; at dawn all 21 are back by themselves with every microphone off`;
    },
  );

  await step('the pages reach the app and the voice service only', async () => {
    const allowed = [worker.url, URL_LOCAL].flatMap((x) => [
      x.replace(/^ws/, 'http'),
      x.replace(/^http/, 'ws'),
    ]);
    const others = [...contacted].filter(
      (x) => !allowed.includes(x) && !/^(blob|data|null)/.test(x),
    );
    assert.deepEqual(others, []);
    assert.deepEqual(problems, []);
    return 'and no page reported an error';
  });

  await step('nothing of voice is kept once it is over', async () => {
    const places = all.flatMap((seat) => seat.places);
    await seats.p1.micOn();
    await until({ p13: ['p1'] });
    const ended = await host({ action: 'end', winner: 'good' });
    const recap = JSON.stringify(ended.recaps.at(-1));
    assert.equal(/"voice"|muted|speaker/.test(recap), false);
    const [{ results }] = await sql(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
    );
    const every = results.map(({ name }) => `SELECT * FROM "${name}"`);
    const database = async () => JSON.stringify(await sql(every.join(';')));
    const kept = await database();
    for (const { pass } of places)
      assert.equal(kept.includes(pass), false, 'the database holds a pass');
    // The end of a game takes the whole page, with voice's bar on it.
    const off = seats.p1.bar('Turn microphone off');
    await off.waitFor();
    await shoot('p1', 'ending-phone');
    await off.click();
    await until({ p13: [] });
    // The table knows a seat's id in voice for as long as the seat is in it.
    await Promise.all(
      all.map(({ page }) =>
        page.getByRole('button', { name: 'Leave voice' }).first().click(),
      ),
    );
    await wait(1_000);
    const after = (await database()) + worker.log();
    for (const { pass, speaker } of places)
      for (const word of [pass, speaker])
        assert.equal(after.includes(word), false, 'one is kept');
    return `${places.length} passes were given out; after everyone leaves, neither they nor the ids in them are in the recap, the database or the log`;
  });
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  await worker.stop();
  await service.stop();
}
console.log(`All passed in ${Math.round((Date.now() - began) / 1000)} s.`);
process.exit();
