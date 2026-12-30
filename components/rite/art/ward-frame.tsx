import { useId, useLayoutEffect, useRef } from 'react';

export function Barrier({
  aspect,
  progress,
  shares,
  still,
  reset,
}: {
  aspect: number;
  progress: number;
  shares: number;
  still: boolean;
  reset: boolean;
}) {
  const id = useId();
  const root = useRef<SVGSVGElement>(null);
  const value = useRef(progress);
  const bottom = 932 / aspect + 51;
  const path = `M500 17H959Q983 17 983 41V${bottom - 24}q0 24 -24 24H41q-24 0 -24 -24V41Q17 17 41 17Z`;
  useLayoutEffect(() => {
    const svg = root.current!;
    const rim = svg.querySelector('path')!;
    const length = rim.getTotalLength();
    const charges = svg.querySelectorAll<SVGPathElement>('.ward-charge');
    const stones = svg.querySelectorAll<SVGGElement>('.ward-jewel');
    const spark = svg.querySelector<SVGGElement>('.ward-spark')!;
    function place(node: SVGGElement, f: number) {
      const p = rim.getPointAtLength(length * f);
      node.setAttribute('transform', `translate(${p.x} ${p.y})`);
    }
    stones.forEach((stone, i) => place(stone, (i + 1) / shares));
    const from = value.current;
    const ms =
      still || from === progress
        ? 0
        : reset
          ? 330
          : progress === 1
            ? 620
            : progress > from
              ? 820
              : 600;
    const start = performance.now();
    let frame = 0;
    function draw(now: number) {
      const t = ms ? Math.max(0, Math.min(1, (now - start) / ms)) : 1;
      const f =
        from + (progress - from) * (reset ? t * t : t * t * (3 - 2 * t));
      value.current = f;
      charges.forEach((charge) => {
        charge.setAttribute('stroke-dasharray', f + ' 2');
        charge.style.opacity = f ? '1' : '0';
      });
      stones.forEach((stone, i) =>
        stone.setAttribute(
          'fill',
          f + 0.00001 >= (i + 1) / shares ? '#fff4b0' : '#684f38',
        ),
      );
      spark.style.opacity = t < 1 ? '1' : '0';
      if (t < 1) {
        place(spark, f);
        frame = requestAnimationFrame(draw);
      }
    }
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, [path, shares, progress, still, reset]);
  return (
    <svg
      className="seal-frame"
      aria-hidden
      viewBox={'0 0 1000 ' + (bottom + 17)}
      ref={root}
      preserveAspectRatio="none"
    >
      <defs>
        <filter id={id} x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <path d={path} fill="none" stroke="#160f1b" strokeWidth="17" />
      <path d={path} fill="none" stroke="#745534" strokeWidth="7" />
      <g fill="none" strokeLinecap="round">
        {['#ff990e', '#ffbf4c', '#fff5bc'].map((color, i) => (
          <path
            key={color}
            d={path}
            className="ward-charge"
            pathLength="1"
            stroke={color}
            strokeWidth={[23, 12, 5][i]}
            filter={i ? undefined : 'url(#' + id + ')'}
          />
        ))}
      </g>
      {Array.from({ length: shares }, (_, i) => (
        <g key={i} className="ward-jewel">
          <path
            d="M0 -16L16 0 0 16 -16 0Z"
            stroke="#ffd68d"
            strokeWidth="2.6"
            fill="#281e25"
          />
          <path d="M0 -10L9 0 0 10 -9 0Z" />
        </g>
      ))}
      <g className="ward-spark">
        <circle r="31" filter={'url(#' + id + ')'} fill="#ffc44c" />
        <path d="M-24 0L-5 -6 0 -28 5 -6 24 0 5 6 0 28 -5 6Z" fill="white" />
      </g>
    </svg>
  );
}
