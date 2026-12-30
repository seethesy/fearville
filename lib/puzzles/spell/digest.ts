/** The first `count` primes, whose roots give SHA-256 its constants. */
function primes(count: number) {
  const found: number[] = [];
  for (let n = 2; found.length < count; n++)
    if (found.every((prime) => n % prime)) found.push(n);
  return found;
}
/** The first 32 bits of the part of a number after its point. */
const fraction = (value: number) => ((value % 1) * 2 ** 32) | 0;
const ROUNDS = primes(64).map((prime) => fraction(Math.cbrt(prime)));
const START = primes(8).map((prime) => fraction(Math.sqrt(prime)));
const turn = (word: number, by: number) => (word >>> by) | (word << (32 - by));

/** SHA-256 of plain ASCII text, in hex. */
export function sha256(text: string) {
  const size = ((text.length + 8) >> 6) + 1;
  const data = new Int32Array(size * 16);
  for (let i = 0; i < text.length; i++)
    data[i >> 2] |= text.charCodeAt(i) << (24 - (i % 4) * 8);
  data[text.length >> 2] |= 0x80 << (24 - (text.length % 4) * 8);
  data[size * 16 - 1] = text.length * 8;
  const state = [...START];
  const w = new Int32Array(64);
  for (let block = 0; block < data.length; block += 16) {
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = data[block + i];
      else {
        const x = w[i - 15];
        const y = w[i - 2];
        w[i] =
          w[i - 16] +
          (turn(x, 7) ^ turn(x, 18) ^ (x >>> 3)) +
          w[i - 7] +
          (turn(y, 17) ^ turn(y, 19) ^ (y >>> 10));
      }
      const first =
        (h +
          (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) +
          ((e & f) ^ (~e & g)) +
          ROUNDS[i] +
          w[i]) |
        0;
      const second =
        ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) +
          ((a & b) ^ (a & c) ^ (b & c))) |
        0;
      [h, g, f, e, d, c, b, a] = [
        g,
        f,
        e,
        (d + first) | 0,
        c,
        b,
        a,
        (first + second) | 0,
      ];
    }
    [a, b, c, d, e, f, g, h].forEach((word, i) => {
      state[i] = (state[i] + word) | 0;
    });
  }
  return state
    .map((word) => (word >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

/**
 * What stands for a word on the page until it is cast. It cannot be turned
 * back into the word, and with the attempt's own salt the same word has
 * another digest in every attempt, so nothing learned in one tells of another.
 */
export const digestOf = (salt: string, word: string) =>
  sha256(`${salt}:${word}`).slice(0, 16);
