import {
  HEADING,
  made,
  recolored,
  VERSE,
  type Pen,
  type Picture,
} from './canvas.ts';
import { clamp, mix, TAU } from './math.ts';

/*
 * The drawings of the cauldron scene. They are rendered once, kept in
 * public/puzzle-room/spell/, and a scene asks for those of its own letters.
 * One that does not load is painted here instead, plainer but readable.
 */
const FOLDER = '/puzzle-room/spell/';
const SHARED = [
  'table-lit',
  'table-dark',
  'parchment',
  'runes',
  'fire',
  'burst',
  'smoke',
  'steam',
  'brew',
  'stone-blank',
  'tile-blank',
] as const;
type Shared = (typeof SHARED)[number];
type Lettered = `stone-${string}` | `tile-${string}` | `given-${string}`;
export type PictureName = Shared | Lettered;
/** The names of one letter's drawings. */
const lettered = (letter: string): Lettered[] => [
  `stone-${letter}`,
  `stone-${letter}-lit`,
  `tile-${letter}`,
  `given-${letter}`,
];

/** The pictures of a scene, finished; every name has one. */
export type Pictures = {
  of: (name: PictureName) => Picture;
  /** The blank tile, white hot. */
  hot: Picture;
  /** Drawings that did not load and are painted instead. */
  missing: PictureName[];
};

/** A slow or broken connection holds the puzzle up no longer than this. */
const PATIENCE_MS = 8000;
const asked = new Map<string, Promise<HTMLImageElement | null>>();
/** Each drawing is asked for once a page; a failed one again next time. */
function load(name: string) {
  let pending = asked.get(name);
  if (!pending) {
    pending = new Promise<HTMLImageElement | null>((done) => {
      const image = new Image();
      const late = setTimeout(() => done(null), PATIENCE_MS);
      image.onload = () => {
        clearTimeout(late);
        done(image);
      };
      image.onerror = () => {
        clearTimeout(late);
        done(null);
      };
      image.src = `${FOLDER}${name}.webp`;
    }).then((image) => {
      if (!image) asked.delete(name);
      return image;
    });
    asked.set(name, pending);
  }
  return pending;
}

// ── Stand-ins ───────────────────────────────────────────────────────────────
function standInLetter(pen: Pen, letter: string, size: number, color: string) {
  pen.font = `400 ${size}px '${HEADING}'`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = color;
  pen.fillText(letter.toUpperCase(), 0, size * 0.04);
}
function standInStone(letter: string, lit: boolean) {
  return made(90, 90, (pen) => {
    pen.translate(45, 45);
    const stone = pen.createRadialGradient(-10, -14, 4, 0, 0, 37);
    stone.addColorStop(0, '#a39a92');
    stone.addColorStop(1, '#5a524d');
    pen.fillStyle = stone;
    pen.beginPath();
    pen.arc(0, 0, 36, 0, TAU);
    pen.fill();
    if (letter) standInLetter(pen, letter, 48, lit ? '#ffb65a' : '#17100c');
  });
}
function standInTile(letter: string, lit: boolean) {
  return made(43, 43, (pen) => {
    pen.fillStyle = '#6d655f';
    pen.fillRect(2, 2, 39, 38);
    pen.strokeStyle = '#2c2622';
    pen.strokeRect(2.5, 2.5, 38, 37);
    pen.translate(21.5, 21);
    if (letter) standInLetter(pen, letter, 27, lit ? '#ffc466' : '#140c08');
  });
}
function standInTable(dark: boolean) {
  return made(
    390,
    844,
    (pen) => {
      pen.fillStyle = dark ? '#0b0706' : '#2a1a10';
      pen.fillRect(0, 0, 390, 844);
      pen.fillStyle = dark ? '#15110f' : '#4b4643';
      pen.beginPath();
      pen.ellipse(195, 681, 166, 154, 0, 0, TAU);
      pen.fill();
      pen.fillStyle = '#120804';
      pen.beginPath();
      pen.ellipse(195, 681, 137, 125, 0, 0, TAU);
      pen.fill();
    },
    1,
  );
}
function standIn(name: PictureName): Picture {
  const [kind, letter, lit] = name.split('-');
  if (kind === 'stone')
    return standInStone(letter === 'blank' ? '' : letter, !!lit);
  if (kind === 'tile')
    return standInTile(letter === 'blank' ? '' : letter, true);
  if (kind === 'given') return standInTile(letter, false);
  if (kind === 'table') return standInTable(letter === 'dark');
  if (name === 'parchment')
    return made(390, 176, (pen) => {
      pen.fillStyle = '#c79e69';
      pen.fillRect(20, 14, 350, 144);
    });
  if (name === 'brew')
    return made(
      256,
      256,
      (pen) => {
        const brew = pen.createRadialGradient(128, 128, 10, 128, 128, 128);
        brew.addColorStop(0, '#ff9a34');
        brew.addColorStop(1, '#4a1504');
        pen.fillStyle = brew;
        pen.fillRect(0, 0, 256, 256);
      },
      1,
    );
  // Runes, fire and smoke are only ever added light: without them, none.
  return made(816, 780, undefined, 1);
}

// ── Finishing ───────────────────────────────────────────────────────────────
type Change = Parameters<typeof recolored>[1];
const brighter =
  (by: number): Change =>
  (pixels, i) => {
    for (let c = i; c < i + 3; c++) pixels[c] = Math.min(255, pixels[c] * by);
  };
/** A carved letter stays dark while the stone around it lightens, so a letter
 * given at the start reads as given. */
const carved: Change = (pixels, i) => {
  const light = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
  const by = light < 34 ? 0.8 : 1.75;
  pixels[i] = Math.min(255, pixels[i] * by * 0.98);
  pixels[i + 1] = Math.min(255, pixels[i + 1] * by * 1.02);
  pixels[i + 2] = Math.min(255, pixels[i + 2] * by * 1.1);
};
const whiteHot: Change = (pixels, i) => {
  const light = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
  pixels[i] = Math.min(255, light * 2.3);
  pixels[i + 1] = light * 0.95;
  pixels[i + 2] = light * 0.28;
};
const unlit: Change = (pixels, i) => {
  pixels[i] *= 0.2;
  pixels[i + 1] *= 0.2;
  pixels[i + 2] *= 0.23;
};
/** A lit letter keeps its light in a dark room. */
const ember: Change = (pixels, i) => {
  const bright = clamp((pixels[i] - 120) / 90);
  const orange = clamp((pixels[i] - pixels[i + 2] - 60) / 70);
  const by = mix(0.2, 1, bright * orange);
  pixels[i] *= by;
  pixels[i + 1] *= by * (by < 0.5 ? 1.02 : 1);
  pixels[i + 2] *= by * (by < 0.5 ? 1.12 : 1);
};
/** The frames of a flame end hard at the floor; this lets them fade out. */
const footless = (sheet: Picture) =>
  made(
    sheet.width,
    sheet.height,
    (pen) => {
      pen.drawImage(sheet, 0, 0);
      for (let y = 0; y < sheet.height; y += 156) {
        const fade = pen.createLinearGradient(0, y + 126, 0, y + 147);
        fade.addColorStop(0, '#0000');
        fade.addColorStop(1, '#000');
        pen.fillStyle = fade;
        pen.fillRect(0, y + 126, sheet.width, 30);
      }
    },
    1,
  );

function finish(name: PictureName, picture: Picture, drawn: boolean): Picture {
  if (name === 'fire' || name === 'burst') return footless(picture);
  const lit = /^stone-.-lit$|^tile-.$/.test(name);
  if (!lit && !/^stone|^tile|^given|^parchment/.test(name)) return picture;
  const own: Picture =
    drawn && name === 'tile-blank'
      ? recolored(picture, brighter(1.35))
      : drawn && name.startsWith('given')
        ? recolored(picture, carved)
        : picture;
  own.night = recolored(own, lit ? ember : unlit);
  return own;
}
const finished = new Map<PictureName, Picture>();

/** The pictures for these letters, with the scene's lettering loaded too. */
export async function loadPictures(letters: readonly string[]) {
  const names: PictureName[] = [
    ...SHARED,
    ...new Set(letters.flatMap(lettered)),
  ];
  const [images] = await Promise.all([
    Promise.all(
      names.map(async (name) => finished.get(name) ?? (await load(name))),
    ),
    Promise.all(
      [`400 29px '${HEADING}'`, `700 19px '${VERSE}'`].map((font) =>
        document.fonts.load(font).catch(() => []),
      ),
    ),
  ]);
  const missing: PictureName[] = [];
  const all = new Map<PictureName, Picture>();
  names.forEach((name, i) => {
    const image = images[i];
    let picture = finished.get(name);
    if (!picture) {
      picture = finish(name, image ?? standIn(name), !!image);
      if (image) finished.set(name, picture);
      else missing.push(name);
    }
    all.set(name, picture);
  });
  return {
    of: (name) => all.get(name)!,
    hot: recolored(all.get('tile-blank')!, whiteHot),
    missing,
  } satisfies Pictures;
}
