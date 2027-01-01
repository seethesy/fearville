import { database } from '@/db';
import { accountAuth, requirePlayerRequest } from '@/lib/accounts/service';
import { TABLE_LEFT, wasLeft } from '@/lib/game/closures';
import {
  NO_TABLE,
  previewTable,
  tableCode,
  type HeldSeat,
  type TablePreview,
} from '@/lib/game/preview';
import { read } from '@/lib/game/store';
import {
  errorResponse,
  hash,
  json,
  limited,
  tokenOf,
  UserError,
} from '@/lib/http';

/** What the table with this code is, before anyone takes a seat at it. */
export async function GET(r: Request) {
  try {
    await requirePlayerRequest(r);
    await limited(r, 'preview', 30);
    const code = tableCode(new URL(r.url).searchParams.get('code'));
    const table = code ? await openTable(code) : null;
    const preview = table && previewTable(table, await heldSeats(r, code));
    if (!preview)
      throw new UserError(
        !table && code && (await wasLeft(database(), code, Date.now()))
          ? TABLE_LEFT.error
          : NO_TABLE,
        404,
      );
    return json(preview satisfies TablePreview);
  } catch (e) {
    return errorResponse(e, r);
  }
}

/** The table, or null when there is none. A guess wakes no table object. */
async function openTable(code: string) {
  const known = await database()
    .prepare('SELECT code FROM sessions WHERE code=?')
    .bind(code)
    .first();
  if (!known) return null;
  try {
    return (await read(code)).game;
  } catch (e) {
    // Closed between the two reads.
    if (e instanceof Error && e.name === 'UserError') return null;
    throw e;
  }
}

/** The seats at this table that belong to whoever asks. */
async function heldSeats(r: Request, code: string) {
  const db = database();
  const token = tokenOf(r);
  const account = await accountAuth(r);
  const [device, saved] = await Promise.all([
    token && token.length <= 200
      ? db
          .prepare(
            'SELECT player,host FROM members WHERE token_hash=? AND code=? AND expires>?',
          )
          .bind(await hash(token), code, Date.now())
          .first<HeldSeat>()
      : null,
    account
      ? db
          .prepare(
            'SELECT player,host FROM account_seats WHERE account=? AND code=?',
          )
          .bind(account.id, code)
          .first<HeldSeat>()
      : null,
  ]);
  return [device, saved].filter((seat) => seat !== null);
}
