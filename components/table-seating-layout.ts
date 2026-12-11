// Lobby seating chart geometry (FEAR-26). Seats sit on an ellipse inside a
// square chart; `SeatChartZoom` scales the whole chart, so sizes here are in
// unscaled chart pixels.
export const lobbyChartSize = (count: number) => Math.max(480, count * 48);

// Seat centre as a percentage of the chart, seat 1 at the top.
export function lobbySeatPosition(index: number, count: number) {
  const angle = (2 * Math.PI * index) / count - Math.PI / 2;
  return { left: 50 + 37 * Math.cos(angle), top: 50 + 36 * Math.sin(angle) };
}

// Largest square, in chart pixels, that can be centred on every seat without
// two squares overlapping: for each pair, the larger of the horizontal and
// vertical distance between their centres. Open seats share one layout, so
// their "Claim" circles are offset from the seat centre by the same amount
// and the same bound holds for squares centred on those circles.
export function claimTargetRoom(count: number) {
  const size = lobbyChartSize(count);
  const seats = Array.from({ length: count }, (_, i) =>
    lobbySeatPosition(i, count),
  );
  let room = Infinity;
  for (let i = 0; i < count; i++)
    for (let j = i + 1; j < count; j++)
      room = Math.min(
        room,
        (Math.max(
          Math.abs(seats[i].left - seats[j].left),
          Math.abs(seats[i].top - seats[j].top),
        ) *
          size) /
          100,
      );
  return Math.floor(room);
}

// The visible open-seat circle and the comfortable on-screen target.
export const OPEN_SEAT_CIRCLE = 76;
export const COMFORTABLE_TARGET = 44;

// Mirrors `.open-seat button::before` in app/globals.css: the whole circle
// at least, 44 on-screen px if there is room, never past `claimTargetRoom`.
export function claimTargetSize(count: number, scale: number) {
  return Math.min(
    claimTargetRoom(count),
    Math.max(OPEN_SEAT_CIRCLE, COMFORTABLE_TARGET / scale),
  );
}
