// How wide a role's name is, worked out from its letters. The stylesheet
// makes a name smaller until its longest word fits its tile (`.fit-name` in
// app/styles/parts.css), so a tile has its final look in the first picture the
// browser paints, and follows a turned phone and the text size on its own.

/** Advance widths of the 700 weight of Manrope, in thousandths of an em. */
const WIDTHS: Record<string, number> = {
  a: 576,
  b: 616,
  c: 576,
  d: 617,
  e: 602,
  f: 378,
  g: 616,
  h: 626,
  i: 281,
  j: 289,
  k: 538,
  l: 281,
  m: 899,
  n: 626,
  o: 618,
  p: 616,
  q: 617,
  r: 399,
  s: 542,
  t: 433,
  u: 626,
  v: 553,
  w: 803,
  x: 554,
  y: 560,
  z: 534,
  A: 671,
  B: 631,
  C: 739,
  D: 701,
  E: 585,
  F: 524,
  G: 732,
  H: 722,
  I: 281,
  J: 501,
  K: 647,
  L: 534,
  M: 855,
  N: 718,
  O: 750,
  P: 639,
  Q: 750,
  R: 660,
  S: 658,
  T: 607,
  U: 720,
  V: 641,
  W: 976,
  X: 656,
  Y: 612,
  Z: 664,
  '’': 284,
  '-': 420,
  "'": 261,
};
/** Any other character counts as a wide one. */
const OTHER = 1000;
/** `.fit-name` sets its letters this much closer. */
const TIGHTER = 20;

/** The width of a name's longest word, in ems of its own font size. A line can
 * break after a hyphen, so each side of one is a word. */
export function longestWord(name: string): number {
  const widths = name.split(/\s+|(?<=-)/).map((word) => {
    let width = 0;
    for (const c of word) width += (WIDTHS[c] ?? OTHER) - TIGHTER;
    return width;
  });
  return Math.max(...widths) / 1000;
}
