import '../../app/styles/scenes.css';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { Scene } from '@/components/scene';
import { moveSky, SKY_RETURN } from '@/components/sky-moves';
import { MOTION } from '@/lib/motion';

const SMOOTH = ['transform', 'opacity', 'filter'];

/** How a part is drawn now. */
const look = (el: Element) => {
  const { transform, opacity, filter } = getComputedStyle(el);
  if (opacity === '0') return 'out of sight';
  const m = new DOMMatrix(transform);
  return {
    matrix: [m.a, m.b, m.c, m.d, m.e, m.f].map((n) => Math.round(n * 100)),
    opacity: Number(opacity),
    filter: filter.replace('brightness(1) saturate(1)', 'none'),
  };
};

for (const [kind, place] of [
  ['dawn', 'day'],
  ['night', 'night'],
] as const)
  test(`${kind}: every part of the scene ends exactly where the still one draws it, before the page is back`, async () => {
    await render(<Scene place={place} />);
    const scene = document.querySelector('.scene')!;
    await expect
      .poll(() => scene.querySelector('.scene-picture[data-ready]'))
      .not.toBeNull();
    const moves = moveSky(scene, kind);
    const parts = [
      ...new Set(moves.map((m) => (m.effect as KeyframeEffect).target!)),
    ];
    expect(parts.length).toBe(kind === 'dawn' ? 8 + 1 : 1);
    const length = kind === 'dawn' ? MOTION.sunrise : MOTION.nightfall;
    const at = (ms: number) => {
      for (const move of moves) {
        move.pause();
        move.currentTime = ms;
      }
      return parts.map(look);
    };
    const start = at(0);
    const landed = at(length - 1);
    moves.forEach((move) => move.cancel());
    const still = parts.map(look);
    expect(landed).toEqual(still);
    expect(start).not.toEqual(still);
    // The page's own work cannot hold these up: the browser moves them.
    for (const move of moves) {
      const effect = move.effect as KeyframeEffect;
      for (const frame of effect.getKeyframes())
        for (const property of Object.keys(frame))
          expect([
            ...SMOOTH,
            'offset',
            'computedOffset',
            'easing',
            'composite',
          ]).toContain(property);
    }
    expect(SKY_RETURN[kind]).toBeLessThan(length);
  });

test('a scene without its picture has nothing to move', () => {
  expect(moveSky(document.createElement('div'), 'dawn')).toEqual([]);
});
