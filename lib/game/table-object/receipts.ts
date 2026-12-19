import type { TableMeta } from '../object-storage.ts';
import type { ActionAck } from '../socket-protocol.ts';

type Receipts = NonNullable<TableMeta['receipts']>;
type Receipt = Receipts[string][number];

/** The newest receipts kept for one seat. */
export const RECEIPTS_PER_SEAT = 100;
/**
 * The most a kept receipt holds of an action's summary or error. A retry is
 * answered from the receipt, so it reads the start of a long text (a chat
 * body) and an ellipsis.
 */
export const RECEIPT_TEXT = 240;
/**
 * The most all receipts take in the table's metadata row, as UTF-8 JSON. The
 * row holds little else and must stay under `PART_LIMIT`; this leaves it
 * more than half of that whatever is sent, by however many seats.
 */
export const RECEIPTS_BYTES = 400_000;

const encoder = new TextEncoder();
const size = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

function short(text: string) {
  if (text.length <= RECEIPT_TEXT) return text;
  let end = RECEIPT_TEXT;
  // Never leave half of a surrogate pair at the cut.
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  return text.slice(0, end) + '…';
}

/** What is kept of an acknowledgement: who it answers and how, in brief. */
export function receiptOf(ack: ActionAck): Receipt {
  return {
    type: 'ack',
    id: ack.id,
    ok: ack.ok,
    ...(ack.error === undefined ? {} : { error: short(ack.error) }),
    ...(ack.status === undefined ? {} : { status: ack.status }),
    ...(ack.summary === undefined ? {} : { summary: short(ack.summary) }),
    ...(ack.version === undefined ? {} : { version: ack.version }),
    ...(ack.committedAt === undefined ? {} : { committedAt: ack.committedAt }),
  };
}

// A receipt's size is worked out once: the same object is carried from one
// commit to the next. The count leaves room for the commit time a receipt
// is given after it is stored, and for the comma after it.
const STAMP = 32;
const sizes = new WeakMap<Receipt, number>();
function held(receipt: Receipt) {
  let bytes = sizes.get(receipt);
  if (bytes === undefined) {
    bytes = size(receipt) + (receipt.committedAt === undefined ? STAMP : 0) + 1;
    sizes.set(receipt, bytes);
  }
  return bytes;
}
/** A seat's receipts with its key and brackets; never less than it stores. */
const seatBytes = (seat: string, list: Receipt[]) =>
  list.reduce((sum, receipt) => sum + held(receipt), size(seat) + 4);

/**
 * The receipts with `ack` added for `seat`. Each seat keeps its newest
 * `RECEIPTS_PER_SEAT`; when all of them together pass `RECEIPTS_BYTES`, the
 * oldest receipt of the seat holding the most bytes goes, until they fit.
 * The receipt just added always stays.
 */
export function withReceipt(
  receipts: Receipts | undefined,
  seat: string,
  ack: ActionAck,
): Receipts {
  const next: Receipts = {
    ...receipts,
    [seat]: [...(receipts?.[seat] ?? []), receiptOf(ack)].slice(
      -RECEIPTS_PER_SEAT,
    ),
  };
  const bytes = new Map(
    Object.entries(next).map(([key, list]) => [key, seatBytes(key, list)]),
  );
  let total = 2;
  for (const seatTotal of bytes.values()) total += seatTotal;
  while (total > RECEIPTS_BYTES) {
    const [largest] = Object.keys(next)
      .filter((key) => next[key].length > (key === seat ? 1 : 0))
      .sort((a, b) => bytes.get(b)! - bytes.get(a)!);
    if (!largest) break;
    const dropped = held(next[largest][0]);
    next[largest] = next[largest].slice(1);
    bytes.set(largest, bytes.get(largest)! - dropped);
    total -= dropped;
    if (!next[largest].length) {
      total -= bytes.get(largest)!;
      bytes.delete(largest);
      delete next[largest];
    }
  }
  return next;
}
