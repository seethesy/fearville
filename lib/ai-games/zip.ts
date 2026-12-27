// A zip file made of files that are deflated already: a game's log is packed
// once, when the game ends, and a download only puts those bytes in a row.
// A thousand games cost the server no more than reading them.

/** A file ready to go into a zip. */
export type Packed = {
  /** CRC-32 of the file as it was. */
  crc: number;
  /** Its size as it was, in bytes. */
  size: number;
  /** The file, raw deflated. */
  data: Uint8Array;
};

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const through = async (
  bytes: Uint8Array,
  way: CompressionStream | DecompressionStream,
) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart]).stream().pipeThrough(way),
    ).arrayBuffer(),
  );
export async function pack(text: string): Promise<Packed> {
  const bytes = new TextEncoder().encode(text);
  return {
    crc: crc32(bytes),
    size: bytes.length,
    data: await through(bytes, new CompressionStream('deflate-raw')),
  };
}
export const unpack = async (data: Uint8Array): Promise<string> =>
  new TextDecoder().decode(
    await through(data, new DecompressionStream('deflate-raw')),
  );

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const VERSION = 20;
/** Names are UTF-8. */
const FLAGS = 0x0800;
const DEFLATED = 8;
/** The most files, and bytes, a zip of this kind can hold. */
export const MOST_FILES = 65_534;
const MOST_BYTES = 0xffff_fffe;

// What a file's own header and its line in the list have in common.
function common(v: DataView, at: number, p: Packed, name: number, when: Date) {
  v.setUint16(at, VERSION, true);
  v.setUint16(at + 2, FLAGS, true);
  v.setUint16(at + 4, DEFLATED, true);
  v.setUint16(
    at + 6,
    (when.getUTCHours() << 11) |
      (when.getUTCMinutes() << 5) |
      (when.getUTCSeconds() >> 1),
    true,
  );
  v.setUint16(
    at + 8,
    ((when.getUTCFullYear() - 1980) << 9) |
      ((when.getUTCMonth() + 1) << 5) |
      when.getUTCDate(),
    true,
  );
  v.setUint32(at + 10, p.crc, true);
  v.setUint32(at + 14, p.data.length, true);
  v.setUint32(at + 18, p.size, true);
  v.setUint16(at + 22, name, true);
}

/** The bytes of a zip, file by file. Nothing but the file at hand is held. */
export async function* zipped(
  files: AsyncIterable<{ name: string; packed: Packed }>,
  when: Date,
): AsyncGenerator<Uint8Array> {
  const list: Uint8Array[] = [];
  let at = 0;
  for await (const { name, packed } of files) {
    const label = new TextEncoder().encode(name);
    if (
      list.length >= MOST_FILES ||
      at + packed.data.length + 1024 > MOST_BYTES
    )
      throw new RangeError('This is more than one zip can hold.');
    const head = new Uint8Array(30 + label.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, LOCAL, true);
    common(h, 4, packed, label.length, when);
    head.set(label, 30);
    const line = new Uint8Array(46 + label.length);
    const l = new DataView(line.buffer);
    l.setUint32(0, CENTRAL, true);
    l.setUint16(4, VERSION, true);
    common(l, 6, packed, label.length, when);
    l.setUint32(42, at, true);
    line.set(label, 46);
    list.push(line);
    at += head.length + packed.data.length;
    yield head;
    yield packed.data;
  }
  const from = at;
  for (const line of list) {
    at += line.length;
    yield line;
  }
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, END, true);
  e.setUint16(8, list.length, true);
  e.setUint16(10, list.length, true);
  e.setUint32(12, at - from, true);
  e.setUint32(16, from, true);
  yield end;
}
