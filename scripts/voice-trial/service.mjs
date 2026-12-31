// The service half of the voice trial: a LiveKit server started for the trial
// alone, and a relay that loses packets or moves to another port on demand.
import { spawn } from 'node:child_process';
import { createSocket } from 'node:dgram';
import {
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 7880;
const MEDIA = 7882;
export const RELAY = { from: MEDIA, to: 7890 };
export const URL_LOCAL = `ws://127.0.0.1:${PORT}`;
// Made for this run and used by nothing else.
export const KEY = 'voice-trial';
export const SECRET = crypto.randomUUID() + crypto.randomUUID();

const STORE = 6390;
/** A store of the server's own, where it can keep what it must not forget. */
export async function startStore() {
  const child = spawn(
    'redis-server',
    ['--port', `${STORE}`, '--bind', '127.0.0.1', '--save', ''],
    {
      stdio: 'ignore',
    },
  );
  const failed = new Promise((resolve) =>
    child.once('error', () => resolve(true)),
  );
  const ready = new Promise((resolve) => setTimeout(resolve, 500, false));
  if (await Promise.race([failed, ready])) return null;
  return { stop: () => child.kill('SIGKILL') };
}
/**
 * Starts the server at `path`. `revoke` is its token_revocation setting and
 * `store` whether it keeps its records in the store above or in memory.
 */
export async function startService(path, { revoke, store = false, log }) {
  const folder = mkdtempSync(join(tmpdir(), 'voice-trial-'));
  const config = join(folder, 'livekit.yaml');
  writeFileSync(
    config,
    `port: ${PORT}
bind_addresses: ["127.0.0.1"]
rtc:
  tcp_port: 7881
  udp_port: ${MEDIA}
  use_external_ip: false
  node_ip: 127.0.0.1
  enable_loopback_candidate: true
keys:
  ${KEY}: ${SECRET}
token_revocation:
  enabled: ${revoke}
${store ? `redis:\n  address: 127.0.0.1:${STORE}\n` : ''}`,
    { mode: 0o600 },
  );
  const out = openSync(log, 'a');
  const child = spawn(path, ['--config', config], {
    stdio: ['ignore', out, out],
  });
  let gone = false;
  const ended = new Promise((resolve) => child.once('exit', resolve)).then(
    () => (gone = true),
  );
  // Nothing is left running, however the trial ends.
  const kill = () => child.kill('SIGKILL');
  process.once('exit', kill);
  for (let tries = 0; ; tries++) {
    if (
      await fetch(`http://127.0.0.1:${PORT}`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (tries > 50) throw new Error('The voice service did not start.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  // Another server may have answered in its place, on ports it holds.
  await new Promise((resolve) => setTimeout(resolve, 100));
  if (gone) throw new Error(`The voice service ended at once: see ${log}.`);
  return {
    /** Processor seconds this server has used since it started. */
    cpu() {
      const fields = readFileSync(`/proc/${child.pid}/stat`, 'utf8')
        .split(') ')[1]
        .split(' ');
      return (Number(fields[11]) + Number(fields[12])) / 100;
    },
    memory: () =>
      Number(
        /VmRSS:\s+(\d+)/.exec(
          readFileSync(`/proc/${child.pid}/status`, 'utf8'),
        )[1],
      ) / 1024,
    async stop() {
      process.off('exit', kill);
      kill();
      await ended;
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

/** Carries packets between browsers and the server, worse than they came. */
export async function startRelay() {
  const front = createSocket('udp4');
  const backs = new Map();
  const relay = { loss: 0, cut: false, moves: 0 };
  const dropped = () => relay.cut || Math.random() < relay.loss;
  const open = (from) => {
    const back = createSocket('udp4');
    back.on('message', (packet) => {
      if (!dropped()) front.send(packet, from.port, from.address);
    });
    backs.set(from.port, back);
    return back;
  };
  front.on('message', (packet, from) => {
    if (dropped()) return;
    (backs.get(from.port) ?? open(from)).send(packet, MEDIA, '127.0.0.1');
  });
  await new Promise((resolve) => front.bind(RELAY.to, '127.0.0.1', resolve));
  const closeBacks = () => {
    for (const back of backs.values()) back.close();
    backs.clear();
  };
  return Object.assign(relay, {
    /** Every client now reaches the server from a new address. */
    move() {
      closeBacks();
      relay.moves++;
    },
    stop() {
      closeBacks();
      front.close();
    },
  });
}
