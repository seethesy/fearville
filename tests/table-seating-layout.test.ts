import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimTargetRoom,
  claimTargetSize,
  lobbyChartSize,
  lobbySeatPosition,
} from '../components/table-seating-layout.ts';

// SeatChartZoom's Fit scale: the viewport width over the chart width. At a
// 390 px phone the lobby viewport is about 312 px wide.
const fitAt390 = (count: number) => Math.min(1, 312 / lobbyChartSize(count));

void test('FEAR-26: Claim target is at least 44 on-screen px in a 5-seat lobby', () => {
  const scale = fitAt390(5);
  assert.ok(claimTargetSize(5, scale) * scale >= 44);
});

void test('FEAR-26: Claim targets in 12 and 18-seat lobbies are 24 px or more and do not overlap', () => {
  for (const count of [12, 18]) {
    const scale = fitAt390(count);
    const size = claimTargetSize(count, scale);
    assert.ok(size * scale >= 24, `${count} seats: ${size * scale}px`);
    assert.ok(size * scale <= 44 || size === 76);
    // As large as the spacing allows, up to 44 on-screen px.
    assert.equal(size, Math.min(claimTargetRoom(count), 44 / scale));
    // No two squares of that size centred on seats overlap.
    const chart = lobbyChartSize(count);
    const seats = Array.from({ length: count }, (_, i) =>
      lobbySeatPosition(i, count),
    );
    for (let i = 0; i < count; i++)
      for (let j = i + 1; j < count; j++) {
        const dx = (Math.abs(seats[i].left - seats[j].left) * chart) / 100;
        const dy = (Math.abs(seats[i].top - seats[j].top) * chart) / 100;
        assert.ok(Math.max(dx, dy) >= size, `${count} seats: ${i}/${j}`);
      }
  }
});

void test('FEAR-26: the chart size and seat positions are unchanged', () => {
  assert.equal(lobbyChartSize(5), 480);
  assert.equal(lobbyChartSize(18), 864);
  assert.deepEqual(lobbySeatPosition(0, 4), { left: 50, top: 14 });
});
