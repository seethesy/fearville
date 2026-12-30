import type { SpellBoard } from '../../../../lib/puzzles/spell/board.ts';
import {
  againMoment,
  fillMoment,
  SECONDS,
  shuffleMoment,
  wordMoment,
  type FillMoment,
  type Moment,
  type ShuffleMoment,
} from '../../../../lib/puzzles/spell/moments.ts';
import { brewPainter, type Painter } from './brew.ts';
import { screen } from './canvas.ts';
import { drawScene } from './draw.ts';
import { Frame, type Cast, type Show } from './frame.ts';
import { clamp, type Point } from './math.ts';
import * as casts from './moves/casts.ts';
import * as letters from './moves/letters.ts';
import * as pot from './moves/pot.ts';
import * as verse from './moves/verse.ts';
import * as words from './moves/words.ts';
import type { Pictures } from './pictures.ts';
import { FOOT, HEIGHTS, layTable, WIDTH, type Table } from './table.ts';

/** What an animation is told besides its time. */
type Data = {
  first: letters.Choice;
  join: letters.Choice;
  back: letters.Choice;
  embers: Cast;
  irons: Cast;
  fireflies: Cast;
  ring: Cast;
  last: Cast;
  quill: verse.Fill;
  burn: verse.Fill;
  seep: verse.Fill;
  carry: verse.Fill;
  wrong: Cast;
  glint: Cast;
  hop: Cast;
  coals: Cast;
  extra: Cast;
  stir: pot.Shuffle;
  dunk: pot.Shuffle;
  trade: pot.Shuffle;
  line: { row: number };
  open: null;
  win: null;
  concede: null;
};
/** Each animation with the seconds it was drawn in; `SECONDS` says how long
 * it takes, and its time runs faster or slower to fit. */
const MOVES: {
  [M in Moment]: [
    seconds: number,
    draw: (t: number, data: Data[M], frame: Frame) => void,
  ];
} = {
  first: [0.75, letters.breakCrust],
  join: [0.75, letters.pluck],
  back: [0.8, letters.crustOver],
  embers: [1.45, words.flyEmbers],
  irons: [2.2, words.brand],
  fireflies: [2.2, words.fireflies],
  ring: [2.3, words.fullRing],
  last: [2.3, words.lastLetter],
  quill: [1.6, verse.writeByQuill],
  burn: [1.5, verse.burnIn],
  seep: [1.4, verse.seepUp],
  carry: [1.8, verse.carry],
  wrong: [1.45, casts.brewObjects],
  glint: [0.9, casts.glint],
  hop: [1.05, casts.hop],
  coals: [1.3, casts.stirCoals],
  extra: [1.6, casts.drip],
  stir: [1.5, pot.stir],
  dunk: [1.45, pot.dunk],
  trade: [1.6, pot.trade],
  line: [1.15, verse.warmSweep],
  open: [2.6, pot.erupt],
  win: [3.8, pot.speakInto],
  concede: [3.2, pot.fireDies],
};
const WORD_MOMENTS: readonly Moment[] = [
  'embers',
  'irons',
  'fireflies',
  'ring',
  'last',
];

type Playing<M extends Moment = Moment> = {
  moment: M;
  data: Data[M];
  /** When it began, and how long it lasts, in milliseconds. */
  at: number;
  lasts: number;
};
type Waiting = {
  at: number;
  /** Changes what the scene shows and starts the moment. */
  begin: (at: number, late: boolean) => void;
};

export type CauldronSound = {
  play: (moment: Moment, variant?: number) => { stop(fadeMs?: number): void };
  /** The lightning between the last letter and the finger. */
  crackle: (on: boolean) => void;
};
/** A window onto the scene: how large it is, and where its corner lies. */
export type View = {
  width: number;
  height: number;
  /** Pixels of the page for one unit of the scene. */
  scale: number;
  left: number;
  table: Table;
};
const MOST_SCALE = 1.35;
export function viewOf(board: SpellBoard, width: number, height: number): View {
  const shown = clamp((height * WIDTH) / width, HEIGHTS.least, HEIGHTS.most);
  const scale = Math.min(width / WIDTH, height / shown, MOST_SCALE);
  return {
    width,
    height,
    scale,
    left: (width - WIDTH * scale) / 2,
    table: layTable(board, Math.min(HEIGHTS.most, height / scale)),
  };
}
/** Where a point of the scene is in the window. */
export const onPage = ({ left, height, scale }: View, [x, y]: Point): Point => [
  left + x * scale,
  height - (FOOT - y) * scale,
];
export const inScene = (
  { left, height, scale }: View,
  [x, y]: Point,
): Point => [(x - left) / scale, FOOT - (height - y) / scale];

/** The sharpness a screen may have, and what a phone that cannot keep up with
 * it goes down to, for good: motion matters more. */
const SHARPNESS = [2, 1.4, 1];
let sharpness = 0;
/** It is too slow once this many of the last frames came later than this many
 * milliseconds after the one before. */
const SLOW = { frames: 10, late: 8, ms: 30 };

/** Between moments the scene moves a little, at this pace. */
const IDLE_MS = 80;
/** A sound whose moment began longer ago than this is left out. */
const LATE_MS = 250;
/** How much of the drawing's width each side takes to fade. */
const SOFT = 0.07;
/** How far the finger is from its last stone before the lightning shows. */
const AWAY = 38;

/**
 * The live scene. What it shows changes the moment something happens, and the
 * animations play over that: whatever ends one early leaves the right picture.
 */
export class Cauldron {
  readonly show: Show;
  private readonly pen: CanvasRenderingContext2D;
  private brew?: Painter;
  private view?: View;
  private playing: Playing[] = [];
  private waiting: Waiting[] = [];
  private takers: number[] = [];
  private count = 0;
  private busyUntil = 0;
  private sounding = new Set<{ stop(fadeMs?: number): void }>();
  private crackling = false;
  private fill?: FillMoment;
  private shuffle?: ShuffleMoment;
  private frame = 0;
  /** When the last frames of what plays now were drawn. */
  private paced: number[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private readonly born = performance.now();
  private ended?: () => void;
  /** It has left the page. */
  gone = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly pictures: Pictures,
    show: Pick<Show, 'letters' | 'words'> & Partial<Show>,
    private readonly sound: CauldronSound,
    /** Reduce motion: every moment is over as it begins. */
    private readonly still: boolean,
  ) {
    this.pen = canvas.getContext('2d')!;
    this.show = {
      chosen: [],
      finger: null,
      unwritten: new Set(),
      gave: new Set(),
      solved: false,
      dead: false,
      empty: false,
      ...show,
    };
  }

  fit(view: View) {
    this.view = view;
    const ratio = clamp(window.devicePixelRatio || 1, 1, SHARPNESS[sharpness]);
    this.canvas.width = Math.round(view.width * ratio);
    this.canvas.height = Math.round(view.height * ratio);
    screen.ratio = (this.canvas.width / view.width) * view.scale;
    this.brew ??= brewPainter(this.pictures);
    this.draw();
    this.schedule();
  }
  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.view = undefined;
    this.hush();
  }

  /** Whether the player may choose, cast and shuffle now. */
  get free() {
    const { solved, dead } = this.show;
    return !solved && !dead && performance.now() >= this.busyUntil;
  }
  /** Whether something waits for the end of what plays. */
  get ending() {
    return !!this.ended;
  }
  get table() {
    return this.view?.table;
  }

  // ── What happens ──────────────────────────────────────────────────────────
  open(onEnded: () => void) {
    this.show.empty = false;
    this.busy('open');
    this.after(onEnded, this.start('open', null, this.nearestCount()));
  }
  choose(stone: number) {
    const { chosen } = this.show;
    const index = chosen.length;
    const other = chosen.at(-1) ?? -1;
    chosen.push(stone);
    const data = { no: this.take([stone]), stone, other, index };
    if (index) this.start('join', data, index);
    else this.start('first', data);
  }
  takeBack() {
    const { chosen } = this.show;
    const stone = chosen.pop();
    if (stone === undefined) return;
    const index = chosen.length;
    const other = chosen.at(-1) ?? -1;
    this.start('back', { no: this.take([stone]), stone, other, index });
  }
  clear() {
    this.show.chosen = [];
    this.show.finger = null;
    this.wake();
  }
  finger(at: Point | null) {
    this.show.finger = at;
    this.wake();
  }

  /** The letters chosen are cast as a word that is not in the crossword, or
   * is there already. */
  cast(kind: 'wrong' | 'extra'): void;
  cast(kind: 'again', slot: number, times: number): void;
  cast(kind: 'wrong' | 'extra' | 'again', slot?: number, times = 1) {
    const data = this.release(slot);
    if (kind === 'extra') this.start('extra', data, data.word.length);
    else if (kind === 'wrong') this.start('wrong', data);
    else {
      const moment = againMoment(times);
      this.start(
        moment,
        data,
        moment === 'glint' ? undefined : data.word.length,
      );
    }
  }
  /** A word goes into the crossword, then its blank fills, and then its line
   * is swept when it is whole. After the last word comes the ending. */
  place(slot: number, onEnded?: () => void) {
    const { show } = this;
    const data = this.release(slot);
    const { word } = data;
    show.words[slot] = word;
    const last = !!onEnded;
    const row = this.table?.rowOf.get(slot);
    if (row !== undefined) show.unwritten.add(slot);
    const moment = wordMoment(word.length, show.letters.length, last);
    if (last) this.busyUntil = Infinity;
    let at = this.start(
      moment,
      data,
      moment === 'irons' || moment === 'last' ? word.length : undefined,
    );
    if (row !== undefined) {
      const fill = fillMoment(moment, this.fill);
      if (fill === 'quill' || fill === 'seep') this.fill = fill;
      at = this.later(
        at,
        fill,
        { slot },
        fill === 'quill' ? word.length : undefined,
        () => show.unwritten.delete(slot),
      );
      const whole = this.table!.verse[row].pieces.every(
        (piece) => piece.slot === undefined || show.words[piece.slot],
      );
      if (whole) {
        const swept = this.later(at, 'line', { row });
        if (last) at = swept;
      }
    }
    if (!onEnded) return;
    at = this.later(at, 'win', null, undefined, () => {
      show.solved = true;
      show.chosen = [];
    });
    this.after(onEnded, at);
  }
  /** `order` says for each stone where its next letter comes from. */
  shuffleTo(order: number[]) {
    const from = this.show.letters;
    this.show.letters = order.map((i) => from[i]);
    this.shuffle = shuffleMoment(this.shuffle);
    this.busy(this.shuffle);
    this.start(this.shuffle, { order, from });
  }
  /** The fire goes out, and the words that are missing show. */
  giveUp(answer: readonly string[], onEnded: () => void) {
    const { show } = this;
    this.settle();
    show.chosen = [];
    show.finger = null;
    answer.forEach((word, slot) => {
      if (show.words[slot]) return;
      show.words[slot] = word;
      show.gave.add(slot);
    });
    show.dead = true;
    this.after(onEnded, this.start('concede', null));
  }
  /** Ends whatever plays: the page is hidden, or the puzzle pauses. */
  settle() {
    const { waiting } = this;
    this.waiting = [];
    for (const { at, begin } of waiting) begin(at, true);
    this.playing = [];
    if (this.busyUntil !== Infinity) this.busyUntil = 0;
    this.show.finger = null;
    this.hush();
    const { ended } = this;
    this.ended = undefined;
    ended?.();
    this.wake();
  }

  // ── The queue ─────────────────────────────────────────────────────────────
  private take(stones: number[]) {
    const no = ++this.count;
    for (const stone of stones) this.takers[stone] = no;
    return no;
  }
  /** The chosen letters leave their stones as a word. */
  private release(slot?: number): Cast {
    const { show } = this;
    const stones = show.chosen;
    show.chosen = [];
    show.finger = null;
    return {
      no: this.take(stones),
      word: stones.map((i) => show.letters[i]).join(''),
      stones,
      slot,
    };
  }
  private lasts(moment: Moment) {
    return this.still ? 0 : SECONDS[moment] * 1000;
  }
  private busy(moment: Moment) {
    this.busyUntil = performance.now() + this.lasts(moment);
  }
  /** The opening has a sound for 20, 25 and up to 45 tiles. */
  private nearestCount() {
    const tiles = this.table?.tiles.length ?? 20;
    return clamp(Math.round((tiles - 15) / 5), 1, 6);
  }
  /** Starts a moment, and says when it ends. */
  private start<M extends Moment>(
    moment: M,
    data: Data[M],
    variant?: number,
    at = performance.now(),
    late = false,
  ) {
    const lasts = this.lasts(moment);
    if (!late) {
      const handle = this.sound.play(moment, variant);
      this.sounding.add(handle);
      setTimeout(() => this.sounding.delete(handle), lasts + 400);
    }
    if (lasts) this.playing.push({ moment, data, at, lasts } as Playing);
    this.wake();
    return at + lasts;
  }
  private later<M extends Moment>(
    at: number,
    moment: M,
    data: Data[M],
    variant?: number,
    change?: () => void,
  ) {
    const begin = (began: number, late: boolean) => {
      change?.();
      this.start(moment, data, variant, began, late);
    };
    if (this.still) begin(at, false);
    else this.waiting.push({ at, begin });
    this.wake();
    return at + this.lasts(moment);
  }
  private after(call: () => void, at: number) {
    this.ended = call;
    const begin = () => {
      if (this.ended !== call) return;
      this.ended = undefined;
      call();
    };
    if (this.still) queueMicrotask(begin);
    else this.waiting.push({ at, begin });
  }
  private advance(now: number) {
    const due = this.waiting
      .filter(({ at }) => at <= now)
      .toSorted((a, b) => a.at - b.at);
    this.waiting = this.waiting.filter(({ at }) => at > now);
    for (const { at, begin } of due) begin(at, now - at > LATE_MS);
    this.playing = this.playing.filter(({ at, lasts }) => now < at + lasts);
  }
  private hush() {
    for (const handle of this.sounding) handle.stop();
    this.sounding.clear();
    this.crackle(false);
  }
  private crackle(on: boolean) {
    if (on === this.crackling) return;
    this.crackling = on;
    this.sound.crackle(on);
  }

  // ── Drawing ───────────────────────────────────────────────────────────────
  private wake() {
    clearTimeout(this.timer);
    if (!this.view || this.frame) return;
    this.frame = requestAnimationFrame(this.tick);
  }
  private readonly tick = () => {
    this.frame = 0;
    if (!this.view) return;
    const now = performance.now();
    this.advance(now);
    if (this.tooSlow(now)) {
      sharpness++;
      this.fit(this.view);
      return;
    }
    this.draw();
    this.schedule();
  };
  /** Whether this browser cannot draw what plays as sharp as this in time. */
  private tooSlow(now: number) {
    if (this.playing.length) this.paced.push(now);
    else this.paced = [];
    const { paced } = this;
    if (paced.length <= SLOW.frames) return false;
    const late = paced.filter((at, i) => i && at - paced[i - 1] > SLOW.ms);
    paced.shift();
    if (late.length < SLOW.late || sharpness >= SHARPNESS.length - 1)
      return false;
    this.paced = [];
    return true;
  }
  private schedule() {
    clearTimeout(this.timer);
    if (this.frame) return;
    if (this.playing.length || this.waiting.length || this.crackling)
      this.wake();
    else if (!this.still) this.timer = setTimeout(() => this.wake(), IDLE_MS);
  }
  private draw() {
    const { view, pen, show, canvas } = this;
    if (!view || !this.brew) return;
    const now = performance.now();
    const flying = new Set(
      this.playing.flatMap(({ moment, data }) =>
        WORD_MOMENTS.includes(moment) ? [(data as Cast).slot!] : [],
      ),
    );
    const frame = new Frame(
      show,
      view.table,
      this.pictures,
      this.takers,
      flying,
    );
    let winning = false;
    for (const { moment, data, at, lasts } of this.playing) {
      const [own, move] = MOVES[moment];
      winning ||= moment === 'win';
      const t = (clamp((now - at) / lasts) * own) as number;
      (move as (t: number, data: unknown, frame: Frame) => void)(
        t,
        data,
        frame,
      );
    }
    // What the ending lights stays lit.
    if (show.solved && !winning) pot.speakInto(MOVES.win[0], null, frame);
    this.drawFinger(frame, now);
    const ratio = canvas.width / view.width;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.setTransform(
      ratio * view.scale,
      0,
      0,
      ratio * view.scale,
      ratio * view.left,
      ratio * (view.height - FOOT * view.scale),
    );
    drawScene(
      pen,
      frame,
      this.brew,
      this.still ? null : (now - this.born) / 1000,
    );
    if (view.left > 1) this.fadeSides(ratio * view.left);
  }
  /** The drawing is narrower than its frame: its sides fade into the page. */
  private fadeSides(side: number) {
    const { pen, canvas } = this;
    const reach = side + (canvas.width - 2 * side) * SOFT;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.save();
    pen.globalCompositeOperation = 'destination-out';
    for (const [from, to] of [
      [0, reach],
      [canvas.width, canvas.width - reach],
    ]) {
      const fade = pen.createLinearGradient(from, 0, to, 0);
      fade.addColorStop(side / reach, '#000');
      fade.addColorStop(1, '#0000');
      pen.fillStyle = fade;
      pen.fillRect(Math.min(from, to), 0, reach, canvas.height);
    }
    pen.restore();
  }
  private drawFinger(frame: Frame, now: number) {
    const { chosen, finger } = this.show;
    const from = chosen.length && frame.table.stones[chosen.at(-1)!];
    const away =
      !!from &&
      !!finger &&
      Math.hypot(finger[0] - from[0], finger[1] - from[1]) > AWAY;
    this.crackle(away);
    if (away)
      letters.crackle(this.still ? 0 : (now % 1e6) / 1000, from, finger, frame);
  }
}
