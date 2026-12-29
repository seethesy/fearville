import '../../app/styles/shell.css';
import '../../app/styles/scenes.css';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { Scene } from '@/components/scene';
import { MOON, PLACE_KEY, SCENE_MOTION, type Place } from '@/lib/scene';

const PLACES = Object.keys(MOON) as Place[];
const find = (selector: string) =>
  document.querySelector<HTMLElement>(`.scene ${selector}`)!;
const shown = () =>
  [...document.querySelectorAll<HTMLElement>('.scene-picture')].map(
    (el) => `${el.dataset.place}${el.dataset.leaving ? ' leaving' : ''}`,
  );
/** The middle of the moon, in picture pixels. */
const moon = () => {
  const box = find('.scene-moon').getBoundingClientRect();
  return Math.round(
    ((box.left + box.width / 2) * 390) / document.documentElement.clientWidth,
  );
};
/** The animations a script started on `el`: their lengths and what moves. */
const moves = (el: HTMLElement) =>
  el.getAnimations().flatMap((animation) => {
    const effect = animation.effect as KeyframeEffect;
    return effect.getTiming().iterations === Infinity
      ? []
      : [
          {
            duration: effect.getTiming().duration,
            moves: Object.keys(effect.getKeyframes()[0]).filter((key) =>
              ['opacity', 'transform'].includes(key),
            ),
          },
        ];
  });
const loops = () =>
  document
    .querySelector('.scene')!
    .getAnimations({ subtree: true })
    .filter(
      (animation) => animation.effect?.getTiming().iterations === Infinity,
    );

beforeEach(() => {
  localStorage.removeItem('fearville-motion');
  sessionStorage.clear();
});
afterEach(() => {
  localStorage.setItem('fearville-motion', 'off');
  document.documentElement.classList.remove('reduce-motion');
  Reflect.deleteProperty(document, 'hidden');
});

test('the first page of a session just stands in its place', async () => {
  await render(<Scene place="gate" />);
  expect(shown()).toEqual(['gate']);
  expect(moves(find('.scene-moon'))).toEqual([]);
  expect(moon()).toBe(195);
  expect(sessionStorage.getItem(PLACE_KEY)).toBe('gate');
  const scene = document.querySelector<HTMLElement>('.scene')!;
  expect(scene.getAttribute('aria-hidden')).toBe('true');
  expect(getComputedStyle(scene).pointerEvents).toBe('none');
});

test('changing places swaps the pictures while the moon travels, unfaded', async () => {
  const view = await render(<Scene place="gate" />);
  expect(moon()).toBe(MOON.gate[0]);
  await view.rerender(<Scene place="campfire" />);
  expect(shown()).toEqual(['gate leaving', 'campfire']);
  const [old, next] = document.querySelectorAll<HTMLElement>('.scene-picture');
  expect(moves(old)).toEqual([
    { duration: SCENE_MOTION.leave, moves: ['opacity'] },
  ]);
  expect(moves(find('.scene-moon'))).toEqual([
    { duration: SCENE_MOTION.moon, moves: ['transform'] },
  ]);
  // The new picture fades in as soon as its files are here.
  await expect
    .poll(() => moves(next))
    .toEqual([{ duration: SCENE_MOTION.arrive, moves: ['opacity'] }]);
  expect(next.hasAttribute('data-ready')).toBe(true);
  await expect.poll(shown).toEqual(['campfire']);
  await expect.poll(moon).toBe(MOON.campfire[0]);
});

test('a page that has just loaded starts from the place before it', async () => {
  sessionStorage.setItem(PLACE_KEY, 'far-hills');
  await render(<Scene place="signpost" />);
  expect(shown()).toEqual(['far-hills leaving', 'signpost']);
  expect(moves(find('.scene-moon'))).toHaveLength(1);
  expect(moon()).toBeGreaterThan(MOON.signpost[0]);
  await expect.poll(shown).toEqual(['signpost']);
  await expect.poll(moon).toBe(MOON.signpost[0]);
});

test('Reduce motion shows every place as a still picture', async () => {
  document.documentElement.classList.add('reduce-motion');
  sessionStorage.setItem(PLACE_KEY, 'lake');
  const view = await render(<Scene place="gate" />);
  for (const place of PLACES) {
    await view.rerender(<Scene place={place} />);
    expect(shown()).toEqual([place]);
    expect(moon()).toBe(MOON[place][0]);
    expect(find('.scene-picture').children.length).toBeGreaterThan(2);
    await expect
      .poll(() => find('.scene-picture').hasAttribute('data-ready'))
      .toBe(true);
    expect(
      document.querySelector('.scene')!.getAnimations({ subtree: true }),
    ).toEqual([]);
  }
});

test('only the hill has clouds, in two layers that drift apart', async () => {
  const view = await render(<Scene place="hill" />);
  const loop = (layer: string) =>
    find(`.scene-clouds-${layer}`).getAnimations()[0].effect!.getTiming();
  expect(loop('far').duration).not.toBe(loop('near').duration);
  expect(loop('far').direction).not.toBe(loop('near').direction);
  for (const place of PLACES) {
    await view.rerender(<Scene place={place} />);
    await expect.poll(shown).toEqual([place]);
    expect(!!find('.scene-clouds')).toBe(place === 'hill');
  }
});

test('the loops move only transform and opacity, and wait while the page is hidden', async () => {
  const view = await render(<Scene place="gate" />);
  for (const place of PLACES) {
    await view.rerender(<Scene place={place} />);
    await expect.poll(shown).toEqual([place]);
    expect(loops().length).toBeGreaterThan(1);
    for (const loop of loops())
      for (const frame of (loop.effect as KeyframeEffect).getKeyframes())
        expect(
          Object.keys(frame).filter(
            (key) =>
              ![
                'offset',
                'computedOffset',
                'easing',
                'composite',
                'opacity',
                'transform',
              ].includes(key),
          ),
        ).toEqual([]);
  }
  const hide = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', {
      value: hidden,
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const states = () => [...new Set(loops().map((loop) => loop.playState))];
  hide(true);
  await expect.poll(states).toEqual(['paused']);
  hide(false);
  await expect.poll(states).toEqual(['running']);
});

test('a picture that fails to load leaves the night sky', async () => {
  await render(<Scene place="gate" />);
  find('.scene-picture img').dispatchEvent(new Event('error'));
  await expect.poll(() => find('.scene-picture').children.length).toBe(0);
  expect(getComputedStyle(find('.scene-sky')).backgroundImage).toContain(
    'gradient',
  );
});

/** What the fire's canvas shows: null until it has drawn. */
const fire = () => {
  const canvas = document.querySelector<HTMLCanvasElement>('.scene-blaze')!;
  return canvas.dataset.detail === undefined ? null : canvas.toDataURL();
};

test('the chapel burns, and its fire rests while the page is hidden', async () => {
  await render(<Scene place="evil" />);
  await expect.poll(fire).not.toBeNull();
  const canvas = document.querySelector<HTMLCanvasElement>('.scene-blaze')!;
  // Flames stand on the roof's ridge; the sky over them stays clear.
  const opaque = (x: number, y: number) =>
    canvas
      .getContext('2d')!
      .getImageData((x * canvas.width) / 390, (y * canvas.height) / 330, 1, 1)
      .data[3];
  expect(opaque(141, 245)).toBe(255);
  expect(opaque(330, 20)).toBe(0);
  const before = fire();
  await expect.poll(fire).not.toBe(before);

  const hide = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', {
      value: hidden,
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const frames = async (count: number) => {
    for (let i = 0; i < count; i++)
      await new Promise((drawn) => requestAnimationFrame(drawn));
  };
  hide(true);
  const resting = fire();
  await frames(12);
  expect(fire()).toBe(resting);
  hide(false);
  await expect.poll(fire).not.toBe(resting);
});

test('Reduce motion shows one finished picture of the fire', async () => {
  document.documentElement.classList.add('reduce-motion');
  await render(<Scene place="evil" />);
  await expect.poll(fire).not.toBeNull();
  const still = fire();
  for (let i = 0; i < 12; i++)
    await new Promise((drawn) => requestAnimationFrame(drawn));
  expect(fire()).toBe(still);
});
