// Notifications to the iPhone app, behind the `push` switch and the
// environment's push key (docs/mobile.md#push-notifications).
import { env } from 'cloudflare:workers';
import { readFlags } from '../flags/flags';
import { enabled } from '../flags/catalog.ts';
import type { Game } from '../game/types';
import { logTableFault } from '../http/response.ts';
import { APPLE_TEAM_ID, appleBundleID } from '../mobile/apple-app';
import { runtimeEnvironment } from '../runtime/config';
import { sendPush, type PushKey, type PushNote } from './apns.ts';
import {
  accountDevices,
  forgetDevice,
  rememberServer,
  tableDevices,
  type PushDevice,
} from './devices.ts';
import { newPrompts, PROMPT_TEXT } from './prompts.ts';

/** How long a call to the table is worth delivering. */
const CALL_LIFE = 10 * 60 * 1000;

function pushKey(): PushKey | null {
  const values = env as unknown as Record<string, unknown>;
  const text = (key: string) =>
    typeof values[key] === 'string' ? values[key].trim() : '';
  const keyID = text('APNS_KEY_ID'),
    privateKey = text('APNS_PRIVATE_KEY');
  if (!keyID || !privateKey) return null;
  return {
    keyID,
    privateKey,
    team: APPLE_TEAM_ID,
    topic: appleBundleID(runtimeEnvironment(values)),
    server: text('APNS_ENVIRONMENT') === 'sandbox' ? 'sandbox' : 'production',
  };
}

/** Whether this environment sends notifications: its key is set and the
 * switch is on. */
export const pushOn = async () =>
  !!pushKey() && enabled(await readFlags(), 'push');

/**
 * Calls the players a change of the table waits for. It runs beside the game:
 * it never throws, and a failure is logged without what was said or to whom.
 */
export async function callPlayers(before: Game, after: Game, code: string) {
  const prompts = newPrompts(before, after);
  if (!prompts.size) return;
  try {
    if (!(await pushOn())) return;
    const now = Date.now();
    const seats = await tableDevices(code, now);
    await deliver(
      seats.flatMap((device) => {
        const prompt = prompts.get(device.player);
        return prompt
          ? [
              {
                device,
                note: {
                  ...PROMPT_TEXT[prompt],
                  table: code,
                  replaces: `table-${code}`,
                  until: now + CALL_LIFE,
                },
              },
            ]
          : [];
      }),
      code,
    );
  } catch (error) {
    logTableFault(error, 'push.table', code);
  }
}

/** Tells a player that a friend invited them. Never throws. */
export async function callInvited(
  account: string,
  code: string,
  expires: number,
) {
  try {
    if (!(await pushOn())) return;
    const note = {
      ...PROMPT_TEXT.invite,
      table: code,
      replaces: `invite-${code}`,
      until: expires,
    };
    await deliver(
      (await accountDevices(account, Date.now())).map((device) => ({
        device,
        note,
      })),
      code,
    );
  } catch (error) {
    logTableFault(error, 'push.invite', code);
  }
}

async function deliver(
  calls: { device: PushDevice; note: PushNote }[],
  code: string,
) {
  const key = pushKey();
  if (!key) return;
  const refusals = new Set<string>();
  await Promise.all(
    calls.map(async ({ device, note }) => {
      try {
        const result = await sendPush(key, device, note);
        if (result.status === 'gone') await forgetDevice(device.token);
        else if (result.status === 'failed') refusals.add(result.reason);
        else if (result.server !== device.known)
          await rememberServer(device.token, result.server);
      } catch (error) {
        logTableFault(error, 'push.send', code);
      }
    }),
  );
  // Apple's own reasons, such as InvalidProviderToken: no token, no player.
  if (refusals.size)
    console.error({
      event: 'push_refused',
      table: code,
      reasons: [...refusals],
    });
}
