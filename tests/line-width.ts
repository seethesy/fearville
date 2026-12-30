// How wide a line of a verse is in Grenze Gotisch 700, as a multiple of the
// size of its letters. Measured in a browser from the font in public/fonts/; the
// widths of the letters add up to a line's own to within a tenth.
const LETTERS =
  'a446 b470 c370 d475 e425 f293 g448 h471 i253 j241 k475 l246 m719 n497 o481 p478 q471 r350 s382 t320 u494 v435 w671 x453 y436 z407 ' +
  "A619 B584 C472 D597 E545 F522 G539 H634 I382 J392 K603 L479 M907 N623 O575 P560 Q575 R618 S550 T477 U620 V538 W744 X505 Y505 Z569 ,235 .220 :220 '181 ?462 -318";
const WIDTHS = new Map([
  [' ', 0.163],
  ...LETTERS.split(' ').map((entry): [string, number] => [
    entry[0],
    Number(entry.slice(1)) / 1000,
  ]),
]);

export const lineWidth = (text: string) =>
  text.split('').reduce((sum, letter) => {
    const width = WIDTHS.get(letter);
    if (width === undefined) throw new Error(`No width for "${letter}".`);
    return sum + width;
  }, 0);
