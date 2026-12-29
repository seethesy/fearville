// Draws the scenes behind the preset avatars: one function for each entry of
// AVATAR_BACKDROPS, on a 100 by 100 square. Every function takes the four tones
// of one avatar color: `b` base, `g` glow, `e` edge and `r` rim.
// `scripts/generate-avatar-backdrops.mjs` writes the pictures.

const rnd = (s) => () => (
  (s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0),
  ((s ^ (s >>> 13)) >>> 0) / 4294967296
);
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => {
  a = hexRgb(a);
  b = hexRgb(b);
  return (
    '#' +
    a
      .map((v, i) =>
        Math.round(v + (b[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
const skyG = (id, a, b, c) =>
  `<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><rect width="100" height="100" fill="url(#${id})"/>`;
const starsAt = (L, o = 0.9) =>
  L.map(
    ([x, y, q]) =>
      `<circle cx="${x}" cy="${y}" r="${q}" fill="#fff" opacity="${o}"/>`,
  ).join('');
const cloudAt = (x, y, s, f, l, o = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}"><path d="M-46 10Q-44 1-33 2-32-9-19-8-14-20 1-17 14-19 18-7 29-10 33 0 46-1 47 10z" fill="${f}"/><path d="M-33 2Q-32-9-19-8-14-20 1-17 14-19 18-7 29-10 33 0M-19-8q7 0 8 6M18-7q-7 0-8 5" fill="none" stroke="${l}" stroke-width="1.8" stroke-linecap="round"/></g>`;
const roseAt = (x, y, s, a, f, l, d) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M0-10Q5-12 8-7 13-4 10 1 12 7 6 8.5 2 12-3 9.5-9 10-9.5 4-13-1-8.5-5-6-11 0-10z" fill="${f}" stroke="${d}" stroke-width="1"/><path d="M-8.5-5Q-3-1 0-10M8-7Q6-2 10 1M6 8.5Q4 4-3 9.5M-9.5 4Q-4 5-3 9.5" fill="none" stroke="${d}" stroke-width="1.2" stroke-linecap="round"/><path d="M-5 0Q-5-5 0-5.5 5.5-5 5.5 0 5 5 0 5-4.5 4.5-5 0z" fill="${l}"/><path d="M-2.8.8Q-3.2-3 .4-3.2 3.6-2.8 3.3.4 2.6 3-.2 2.8-1.9 2.2-1.4.4-.6-1 .9-.4" fill="none" stroke="${d}" stroke-width="1.2" stroke-linecap="round"/><path d="M-7-6.2Q-4.5-9-1.2-8.7M8.7-4Q10-1.5 8.8.3" fill="none" stroke="${l}" stroke-width="1.2" stroke-linecap="round"/></g>`;
const leafAt = (x, y, a, s, f, d) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M0 0Q3-5.5 8-5 12-4 15 0 11 4 7 4.5 3 4.5 0 0z" fill="${f}"/><path d="M1 0H12M5-.2L7-3M8 0l2 2.5" stroke="${d}" stroke-width=".9" fill="none"/></g>`;
const thorn = (L, c) =>
  L.map(
    ([x, y, a]) =>
      `<path transform="translate(${x} ${y}) rotate(${a})" d="M-2 0Q0-1 .4-5 1.5-1.5 2.2 0z" fill="${c}"/>`,
  ).join('');
const fade = (id, e, o, y = 0.55) =>
  `<radialGradient id="${id}" cx=".5" cy="${y}" r=".75"><stop offset=".35" stop-color="${e}" stop-opacity="0"/><stop offset="1" stop-color="${e}" stop-opacity="${o}"/></radialGradient>`;
function moonrise(b, g, e, r) {
  const id = 'm';
  return `<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${e}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${g}"/></linearGradient></defs><rect width="100" height="100" fill="url(#${id})"/>
  ${[
    [14, 44, 1],
    [24, 30, 0.8],
    [80, 34, 1.1],
    [89, 52, 0.8],
    [70, 20, 0.7],
    [34, 16, 0.8],
    [10, 62, 0.8],
  ]
    .map(
      ([x, y, q]) =>
        `<circle cx="${x}" cy="${y}" r="${q}" fill="#fff" opacity=".9"/>`,
    )
    .join('')}
  <circle cx="74" cy="36" r="27" fill="${r}" opacity=".25"/><circle cx="74" cy="36" r="20" fill="${mix(r, '#fff8e4', 0.6)}"/><path d="M74 16a20 20 0 0 1 0 40 25 25 0 0 0 0-40" fill="${r}" opacity=".5"/><circle cx="68" cy="28" r="3.4" fill="${r}" opacity=".5"/><circle cx="80" cy="42" r="4" fill="${r}" opacity=".45"/>
  <path d="M0 78q14-12 27-6 14 6 25-3 15-10 27 0 10 6 21-3v34H0z" fill="${mix(e, b, 0.45)}"/><path d="M0 88q18-10 38-3t40-3 22 2v16H0z" fill="${e}"/>
  <path d="M8 90V62M8 73l-7-8M8 68l6-7M8 80l8-8M92 88V60M92 71l7-9M92 66l-6-6M92 79l-8-8" stroke="${mix(e, '#000000', 0.3)}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
}
function damask(b, g, e, r) {
  const id = 'd',
    l = mix(b, g, 0.55);
  return `<defs><pattern id="${id}" width="34" height="44" patternUnits="userSpaceOnUse" x="-1" y="4"><g fill="${l}"><path id="${id}p" d="M17 2q5 6 1 11 8-3 10 4-6-1-7 4 5-1 6 4-6 0-7 5 0 5-3 9-3-4-3-9-1-5-7-5 1-5 6-4-1-5-7-4 2-7 10-4-4-5 1-11z"/><circle cx="0" cy="22" r="2.6"/><circle cx="34" cy="22" r="2.6"/><path d="M0 28q3 6 0 12-3-6 0-12zM34 28q3 6 0 12-3-6 0-12zM0 4q3 6 0 12-3-6 0-12zM34 4q3 6 0 12-3-6 0-12z"/></g></pattern><radialGradient id="${id}g" cx=".5" cy=".6" r=".75"><stop offset=".25" stop-color="${e}" stop-opacity="0"/><stop offset="1" stop-color="${e}" stop-opacity=".95"/></radialGradient></defs><rect width="100" height="100" fill="${b}"/><rect width="100" height="100" fill="url(#${id})"/><rect width="100" height="100" fill="url(#${id}g)"/>`;
}
function glass(b, g, e, r) {
  // cut panes round a rose
  const R = rnd(b.length * 7 + 91),
    cx = 50,
    cy = 62,
    rings = [0, 17, 34, 54, 86],
    n = 12;
  let s = `<rect width="100" height="100" fill="${e}"/>`;
  const pt = (a, q) =>
    [(cx + Math.cos(a) * q).toFixed(1), (cy + Math.sin(a) * q).toFixed(1)].join(
      ' ',
    );
  for (let k = 1; k < 5; k++)
    for (let i = 0; i < n; i++) {
      const o = (k % 2) * 0.5,
        a = ((i + o) * 2 * Math.PI) / n,
        c = ((i + 1 + o) * 2 * Math.PI) / n,
        m = (a + c) / 2;
      const t = R();
      const f =
        k === 1
          ? mix(g, '#ffffff', 0.25 + t * 0.2)
          : mix(
              t < 0.5 ? mix(b, g, t * 1.7) : mix(b, e, (t - 0.5) * 1.15),
              g,
              k === 2 ? 0.22 : 0,
            );
      s += `<path d="M${pt(a, rings[k - 1] || 0.1)}L${pt(a, rings[k])}L${pt(m, rings[k] * 1.09)}L${pt(c, rings[k])}L${pt(c, rings[k - 1] || 0.1)}z" fill="${f}" stroke="${mix(e, '#000000', 0.45)}" stroke-width="2.2"/>`;
    }
  return s + `<path d="M0 0L100 74V0z" fill="#fff" opacity=".09"/>`;
}
function lake(b, g, e, r) {
  const id = 'l',
    p = mix(r, '#fff8e4', 0.45),
    R = rnd(57);
  return (
    skyG(id, e, b, mix(b, g, 0.8)) +
    starsAt([
      [14, 34, 1],
      [28, 20, 0.8],
      [43, 10, 0.9],
      [8, 47, 0.7],
      [92, 46, 0.8],
      [60, 13, 1.1],
      [73, 24, 0.8],
      [84, 33, 1],
      [66, 34, 0.6],
      [34, 38, 0.6],
      [52, 22, 0.6],
    ]) +
    `<rect y="52" width="100" height="12" fill="${mix(g, r, 0.4)}" opacity=".35"/><path d="M0 60l12-13 9 8 13-17 14 17 10-8 14 14 12-10 16 12v10H0z" fill="${mix(e, b, 0.42)}"/><path d="M34 38l5 12-5-3-4 4zM58 47l4 8-5-2zM12 47l3 7-4-2z" fill="${mix(b, g, 0.55)}" opacity=".5"/><rect y="62" width="100" height="38" fill="${mix(e, b, 0.7)}"/><path d="M0 62l12 11 9-7 13 14 14-14 10 7 14-12 12 9 16-8z" fill="${mix(e, b, 0.36)}" opacity=".75"/><path d="M0 62h100" stroke="${p}" stroke-width="1.1" opacity=".75"/>
  <g stroke="${p}" stroke-width="1.3" stroke-linecap="round">${[...Array(15)]
    .map((_, i) => {
      const y = 66 + i * 2.3,
        x = R() * 96,
        w = 4 + R() * 11 + i * 0.3;
      return `<path d="M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}" opacity="${(0.22 + R() * 0.4).toFixed(2)}"/>`;
    })
    .join('')}</g>
  <path d="M7 100q-2-22 1-38M13 100q0-16 4-30M3 100q-1-12-3-22M94 100q2-18-1-31M89 100q1-12-2-20" stroke="${e}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M8 64q-3-5 0-12 3 7 0 12zM17 72q-3-4 1-11 2 7-1 11zM93 70q-3-5 0-12 3 7 0 12z" fill="${e}"/>`
  );
}
function clouds(b, g, e, r) {
  const id = 'c',
    h = mix(g, '#ffffff', 0.35),
    d = mix(e, b, 0.5),
    m = mix(b, g, 0.05),
    n = mix(b, g, 0.45);
  return (
    skyG(id, e, mix(e, b, 0.85), mix(b, g, 0.4)) +
    starsAt([
      [52, 8, 1],
      [70, 18, 1.1],
      [84, 30, 0.9],
      [92, 42, 0.8],
      [60, 24, 0.7],
      [12, 50, 0.7],
      [30, 22, 1],
      [42, 16, 0.7],
      [20, 36, 0.8],
      [36, 32, 0.6],
    ]) +
    cloudAt(80, 40, 0.6, d, mix(b, g, 0.55), 0.95) +
    cloudAt(20, 50, 0.66, d, mix(b, g, 0.55), 0.95) +
    cloudAt(94, 60, 0.86, m, g) +
    cloudAt(4, 68, 0.9, m, g) +
    cloudAt(88, 82, 1.05, n, h) +
    cloudAt(10, 90, 1.05, n, h) +
    cloudAt(52, 101, 1.3, mix(b, g, 0.7), h)
  );
}
function candles(b, g, e, r) {
  const id = 'c',
    l = mix(b, g, 0.5),
    d = mix(b, e, 0.42);
  return `<defs><pattern id="${id}" width="25" height="28" patternUnits="userSpaceOnUse"><rect width="25" height="28" fill="${b}"/><rect width="12.5" height="28" fill="${d}"/><path d="M0 0v28M12.5 0v28" stroke="${l}" stroke-width="1.2"/><path d="M18.7 5q4 4 0 9-4-5 0-9zM18.7 14q5-3 5 2-3 3-5 1-2 2-5-1 0-5 5-2zM18.7 17v5" fill="${l}" stroke="${l}" stroke-width="1"/><circle cx="6.2" cy="24" r="1.3" fill="${l}"/><circle cx="6.2" cy="10" r="1.3" fill="${l}"/></pattern><radialGradient id="${id}c"><stop stop-color="${mix(r, '#fff3c0', 0.7)}" stop-opacity=".9"/><stop offset=".35" stop-color="${r}" stop-opacity=".45"/><stop offset="1" stop-color="${r}" stop-opacity="0"/></radialGradient><linearGradient id="${id}s" x2="0" y2="1"><stop stop-color="${e}" stop-opacity=".9"/><stop offset=".45" stop-color="${e}" stop-opacity=".12"/><stop offset="1" stop-color="${e}" stop-opacity=".7"/></linearGradient></defs><rect width="100" height="100" fill="url(#${id})"/><rect width="100" height="100" fill="url(#${id}s)"/>${[12, 88].map((x) => `<circle cx="${x}" cy="46" r="27" fill="url(#${id}c)"/><path d="M${x - 3} 56h6v11h-6z" fill="${mix('#fff3dc', r, 0.2)}"/><path d="M${x} 44q5 6 2.5 10-2.5 2.5-5 0Q-${0}${x - 5} 50 ${x} 44z" fill="#fff6cf"/><path d="M${x - 7} 67h14l-3 5h-8zM${x} 72v10M${x - 8} 82h16" fill="${e}" stroke="${mix(g, e, 0.2)}" stroke-width="1.6"/>`).join('')}`.replace(
    /Q-0/g,
    'Q',
  );
}
function trellis(b, g, e, r) {
  const id = 't',
    k = mix(e, '#000000', 0.35),
    i2 = mix(b, g, 0.35),
    f = mix(b, g, 0.72),
    l = mix(g, '#ffffff', 0.5),
    d = mix(e, '#000000', 0.1),
    v = mix(b, g, 0.12),
    P = [
      [25, 18],
      [75, 18],
      [50, -6],
      [0, 42],
      [100, 42],
      [25, 66],
      [75, 66],
      [0, 90],
      [100, 90],
      [50, 42],
    ];
  return `<defs>${fade(id, e, 0.6)}<radialGradient id="${id}b" cx=".5" cy=".5" r=".7"><stop stop-color="${mix(b, g, 0.12)}"/><stop offset="1" stop-color="${mix(b, e, 0.7)}"/></radialGradient></defs><rect width="100" height="100" fill="url(#${id}b)"/><rect width="100" height="100" fill="url(#${id})"/>
  <g stroke-linecap="round" fill="none"><path d="M-25 18L25 66 60 100M0-6L100 90M50-6L100 42M-25 66L10 100M125 18L75 66 40 100M100-6L0 90M50-6L0 42M125 66L90 100" stroke="${k}" stroke-width="4.2"/><path d="M-25 17L25 65 60 99M0-7L100 89M50-7L100 41M-25 65L10 99M125 17L75 65 40 99M100-7L0 89M50-7L0 41M125 65L90 99" stroke="${i2}" stroke-width="1.3"/>
  <path d="M4 100Q-2 78 10 66 24 54 12 34 6 20 22 14 38 10 48 0M96 100q6-22-6-34-14-12-2-32 6-14-10-20-16-4-26-14" stroke="${v}" stroke-width="2.6"/></g>
  ${thorn(
    [
      [5, 84, -80],
      [15, 60, 40],
      [17, 46, 95],
      [10, 27, -80],
      [34, 11, -10],
      [95, 84, 80],
      [85, 60, -40],
      [83, 46, -95],
      [90, 27, 80],
      [66, 11, 10],
    ],
    v,
  )}
  ${leafAt(20, 56, -150, 0.8, mix(v, g, 0.35), d)}${leafAt(80, 56, -30, 0.8, mix(v, g, 0.35), d)}${leafAt(12, 30, -20, 0.8, mix(v, g, 0.35), d)}${leafAt(88, 30, -160, 0.8, mix(v, g, 0.35), d)}${leafAt(34, 12, -40, 0.75, mix(v, g, 0.35), d)}${leafAt(66, 12, -140, 0.75, mix(v, g, 0.35), d)}${leafAt(8, 78, -30, 0.8, mix(v, g, 0.35), d)}${leafAt(92, 78, -150, 0.8, mix(v, g, 0.35), d)}
  ${[
    [25, 18, 0.98, 0],
    [75, 18, 0.98, 80],
    [2, 43, 1, 30],
    [98, 43, 1, 130],
    [23, 67, 0.78, 200],
    [77, 67, 0.78, 260],
    [3, 90, 0.92, 40],
    [97, 90, 0.92, 150],
    [50, 3, 0.68, 20],
  ]
    .map(([x, y, s, a]) => roseAt(x, y, s, a, f, l, d))
    .join('')}`;
}
function library(b, g, e, r) {
  const id = 'l',
    R = rnd(b.charCodeAt(1) * 3 + 19),
    k = mix(e, '#000000', 0.45),
    wood = mix(e, b, 0.45),
    wl = mix(b, g, 0.3),
    cols = [
      b,
      mix(b, g, 0.35),
      mix(b, e, 0.4),
      mix(b, g, 0.65),
      mix(b, e, 0.6),
      mix(g, r, 0.4),
      mix(b, '#ffffff', 0.12),
    ];
  let s = `<rect width="100" height="100" fill="${k}"/>`;
  [
    [20, 14],
    [42, 16],
    [64, 16],
    [86, 16],
    [108, 16],
  ].forEach(([y, h], row) => {
    let x = -1;
    while (x < 101) {
      const w = 3 + R() * 3.6,
        q = h * (0.66 + R() * 0.32),
        c = cols[Math.floor(R() * 7)],
        lean = R() < 0.1;
      const skip =
        (row === 0 && x > 40 && x < 58) ||
        (row === 1 && ((x > 0 && x < 11) || (x > 85 && x < 97))) ||
        (row === 3 && ((x > 4 && x < 15) || (x > 84 && x < 94)));
      if (skip) {
        x += w;
        continue;
      }
      s += `<g ${lean ? `transform="rotate(${8 + R() * 5} ${x} ${y})"` : ''}><rect x="${x.toFixed(1)}" y="${(y - q).toFixed(1)}" width="${(w - 0.5).toFixed(1)}" height="${q.toFixed(1)}" rx=".7" fill="${c}"/><path d="M${(x + 0.5).toFixed(1)} ${(y - q * 0.8).toFixed(1)}h${(w - 1.5).toFixed(1)}M${(x + 0.5).toFixed(1)} ${(y - q * 0.24).toFixed(1)}h${(w - 1.5).toFixed(1)}" stroke="${mix(r, '#ffe9a8', 0.3)}" stroke-width=".9" opacity="${(0.45 + R() * 0.5).toFixed(2)}"/><path d="M${(x + 0.9).toFixed(1)} ${(y - q + 0.8).toFixed(1)}v${(q - 1.5).toFixed(1)}" stroke="#fff" stroke-width=".6" opacity=".22"/></g>`;
      x += w + (lean ? 2.2 : 0);
    }
    s += `<rect x="-1" y="${y}" width="102" height="4.2" fill="${wood}"/><path d="M-1 ${y + 0.6}h102" stroke="${wl}" stroke-width="1.1"/><path d="M-1 ${y + 5}h102" stroke="#000" stroke-width="1.6" opacity=".35"/>`;
  });
  const bottle = (x, y) =>
      `<path d="M${x - 1.6} ${y - 13}h3.2v4q4 2 4 5.5T${x + 2.5} ${y}h-5q-3.1 0-3.1-3.5t4-5.5z" fill="${mix(g, r, 0.45)}" stroke="${mix(r, '#ffffff', 0.5)}" stroke-width=".9"/><path d="M${x - 4.2} ${y - 4.5}h8.4q.3 4.5-2.2 4.5h-4q-2.5 0-2.2-4.5z" fill="${mix(r, '#ffffff', 0.35)}"/><rect x="${x - 2}" y="${y - 15}" width="4" height="2.4" rx=".8" fill="${wl}"/>`,
    candle = (x, y) =>
      `<circle cx="${x}" cy="${y - 13}" r="17" fill="url(#${id})"/><rect x="${x - 2.3}" y="${y - 9}" width="4.6" height="9" fill="${mix('#fff3dc', r, 0.25)}"/><path d="M${x} ${y - 16.5}q3.2 3.8 1.5 6-1.5 1.5-3 0-1.7-2.2 1.5-6z" fill="#fff6cf"/>`,
    skull = (x, y) =>
      `<path d="M${x} ${y - 10}q5.5 0 5.5 5 0 2.2-1.7 3.2V${y}h-7.6v-1.8q-1.7-1-1.7-3.2 0-5 5.5-5z" fill="${mix('#f4ead6', r, 0.22)}"/><circle cx="${x - 2.2}" cy="${y - 4.7}" r="1.4" fill="${k}"/><circle cx="${x + 2.2}" cy="${y - 4.7}" r="1.4" fill="${k}"/><path d="M${x - 1.4} ${y - 1.5}v1.5M${x + 1.4} ${y - 1.5}v1.5M${x} ${y - 3.3}v1" stroke="${k}" stroke-width=".8"/>`;
  return (
    `<defs><radialGradient id="${id}"><stop stop-color="${mix(r, '#fff3c0', 0.7)}" stop-opacity=".85"/><stop offset=".4" stop-color="${r}" stop-opacity=".35"/><stop offset="1" stop-color="${r}" stop-opacity="0"/></radialGradient>${fade(id + 'f', e, 0.5, 0.5)}</defs>` +
    s +
    `<rect width="100" height="100" fill="url(#${id}f)"/>` +
    candle(5, 42) +
    bottle(91, 42) +
    skull(9.5, 86) +
    candle(89, 86) +
    skull(50, 20)
  );
}
function gate(b, g, e, r) {
  const id = 'g',
    k = mix(e, '#000000', 0.5),
    h = mix(b, g, 0.5),
    fog = mix(g, '#ffffff', 0.3);
  const bar = (x, t) =>
      `<path d="M${x} 104V${t}" stroke="${k}" stroke-width="2.8"/><path d="M${x - 0.7} 104V${t}" stroke="${h}" stroke-width=".7" opacity=".8"/><path d="M${x} ${t - 9}q3.6 4.5 2.6 7.5l-2.6 3-2.6-3q-1-3 2.6-7.5z" fill="${k}"/><path d="M${x - 3.4} ${t + 1.5}h6.8" stroke="${k}" stroke-width="2"/>`,
    scroll = (x, y, m, z = 1) =>
      `<path transform="translate(${x} ${y}) scale(${m * z} ${z})" d="M0 0Q9-1 9-8 8-13 3.5-12 .5-10 2.5-7.5 5-6.5 5-9M0 0Q9 1 9 8 8 13 3.5 12 .5 10 2.5 7.5 5 6.5 5 9" fill="none" stroke="${k}" stroke-width="2.1" stroke-linecap="round"/>`;
  return `<defs><radialGradient id="${id}l" cx=".5" cy=".48" r=".62"><stop stop-color="${mix(g, r, 0.6)}"/><stop offset=".45" stop-color="${mix(b, g, 0.55)}"/><stop offset="1" stop-color="${mix(b, e, 0.6)}"/></radialGradient><linearGradient id="${id}m" x2="0" y2="1"><stop stop-color="${fog}" stop-opacity=".7"/><stop offset="1" stop-color="${fog}" stop-opacity="0"/></linearGradient></defs><rect width="100" height="100" fill="url(#${id}l)"/>
   <path d="M12 100V56l-6-12M12 62l7-14M12 72l-9-8M86 100V50l7-13M86 60l-8-15M86 70l10-9" stroke="${mix(b, g, 0.12)}" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".7"/><path d="M-4 62q14-8 27-2t28-3 27 2 26-3v24H-4zM-4 82q16-8 30-2t28-2 24 1 26-3v28H-4z" fill="url(#${id}m)"/>
   ${bar(5, 40)}${bar(16, 32)}${bar(27, 25)}${bar(38, 20)}${bar(62, 20)}${bar(73, 25)}${bar(84, 32)}${bar(95, 40)}<path d="M50 104V14" stroke="${k}" stroke-width="3.6"/><path d="M50 2q5 6 3.5 10l-3.5 4-3.5-4Q45 8 50 2z" fill="${k}"/>
   <path d="M-2 47Q22 30 50 24 78 30 102 47M-2 78H102M-2 84H102" fill="none" stroke="${k}" stroke-width="2.6"/><path d="M-2 46Q22 29 50 23 78 29 102 46M-2 77.2H102" fill="none" stroke="${h}" stroke-width=".8" opacity=".85"/>${scroll(6.5, 62, 1, 0.85)}${scroll(93.5, 62, -1, 0.85)}${scroll(28.5, 60, -1, 0.85)}${scroll(71.5, 60, 1, 0.85)}<circle cx="21.5" cy="81" r="2.2" fill="${h}"/><circle cx="78.5" cy="81" r="2.2" fill="${h}"/>`;
}
function pines(b, g, e, r) {
  const id = 'p',
    P = (x, y, h, w, f) => {
      let d = `M${x} ${y - h}`;
      for (let i = 1; i <= 5; i++)
        d += `L${(x + w * (0.2 + i * 0.16)).toFixed(1)} ${(y - h + (h * i) / 5.4).toFixed(1)}L${(x + w * (0.05 + i * 0.09)).toFixed(1)} ${(y - h + (h * i) / 5.4 - 1).toFixed(1)}`;
      d += `L${x + 1.2} ${y - h * 0.07}V${y + 4}h-2.4V${y - h * 0.07}`;
      for (let i = 5; i >= 1; i--)
        d += `L${(x - w * (0.05 + i * 0.09)).toFixed(1)} ${(y - h + (h * i) / 5.4 - 1).toFixed(1)}L${(x - w * (0.2 + i * 0.16)).toFixed(1)} ${(y - h + (h * i) / 5.4).toFixed(1)}`;
      return `<path d="${d}z" fill="${f}"/>`;
    },
    mist = (y, o) =>
      `<path d="M-4 ${y}q14-7 28-1t28-2 26 1 26-2v18H-4z" fill="url(#${id}m)" opacity="${o}"/>`;
  return (
    `<defs><linearGradient id="${id}m" x2="0" y2="1"><stop stop-color="${mix(g, '#ffffff', 0.25)}" stop-opacity=".75"/><stop offset="1" stop-color="${g}" stop-opacity="0"/></linearGradient></defs>` +
    skyG(id, e, b, mix(g, r, 0.35)) +
    starsAt([
      [16, 30, 0.9],
      [30, 16, 0.8],
      [46, 9, 1],
      [62, 15, 0.8],
      [78, 26, 1],
      [90, 40, 0.7],
      [8, 46, 0.7],
      [55, 24, 0.6],
    ]) +
    [
      [8, 62, 30, 8],
      [20, 60, 24, 7],
      [31, 62, 30, 8],
      [44, 60, 22, 7],
      [57, 61, 28, 8],
      [69, 60, 24, 7],
      [81, 62, 32, 8],
      [93, 60, 26, 7],
    ]
      .map((q) => P(...q, mix(b, g, 0.4)))
      .join('') +
    mist(54, 0.8) +
    [
      [2, 80, 44, 12],
      [17, 78, 36, 11],
      [84, 79, 42, 12],
      [98, 80, 48, 12],
      [33, 78, 26, 9],
      [68, 78, 28, 9],
    ]
      .map((q) => P(...q, mix(e, b, 0.72)))
      .join('') +
    mist(70, 0.75) +
    [
      [9, 104, 56, 16],
      [92, 104, 60, 17],
      [27, 106, 38, 13],
      [74, 106, 36, 13],
    ]
      .map((q) => P(...q, mix(e, '#000000', 0.15)))
      .join('') +
    mist(90, 0.4)
  );
}

const DRAWINGS = {
  moonrise,
  damask,
  glass,
  lake,
  clouds,
  candles,
  trellis,
  library,
  gate,
  pines,
};

/** One scene in one color, as a complete SVG file. */
export function backdropSvg(id, { base, glow, edge, rim }) {
  const body = DRAWINGS[id](base, glow, edge, rim)
    .replace(/>\s+</g, '><')
    .trim();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><!-- GENERATED by scripts/generate-avatar-backdrops.mjs -->${body}</svg>\n`;
}
