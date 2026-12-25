// Where liquid stands in a tilted vial: its surface stays level while the
// glass turns. Points are in the vial's own coordinates, x right and y down.
type Point = [number, number];

/** The area of a polygon. */
function area(points: Point[]) {
  let twice = 0;
  points.forEach(([x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    twice += x * nextY - nextX * y;
  });
  return Math.abs(twice) / 2;
}

/** The part of a polygon that lies at `level` or lower along `up`. */
function below(points: Point[], up: Point, level: number) {
  const above = ([x, y]: Point) => x * up[0] + y * up[1] - level;
  return points.flatMap((point, i): Point[] => {
    const next = points[(i + 1) % points.length];
    const a = above(point),
      b = above(next);
    const kept: Point[] = a <= 0 ? [point] : [];
    if (a * b < 0) {
      const t = a / (a - b);
      kept.push([
        point[0] + (next[0] - point[0]) * t,
        point[1] + (next[1] - point[1]) * t,
      ]);
    }
    return kept;
  });
}

/**
 * How high liquid of `volume` (its area in the drawing) stands in a vial
 * `width` wide that holds liquid from `floor` up to `rim`, turned by `tilt`
 * radians. The answer is measured straight up from the vial's own origin.
 */
export function liquidLevel(
  width: number,
  rim: number,
  floor: number,
  tilt: number,
  volume: number,
) {
  if (Math.abs(tilt) < 0.002) return volume / width - floor;
  const up: Point = [-Math.sin(tilt), -Math.cos(tilt)];
  const vial: Point[] = [
    [0, rim],
    [width, rim],
    [width, floor],
    [0, floor],
  ];
  const heights = vial.map(([x, y]) => x * up[0] + y * up[1]);
  let low = Math.min(...heights),
    high = Math.max(...heights);
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    if (area(below(vial, up, middle)) < volume) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
