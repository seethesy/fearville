import { made, screen, type Pen } from './canvas.ts';
import { chance, clamp, CLOUD_SIDE, clouds, TAU } from './math.ts';
import { bubble, glow, ORANGE } from './effects.ts';
import type { Pictures } from './pictures.ts';
import { BREW } from './table.ts';

/** How the brew looks right now. */
export type Brew = {
  /** Rings on it: x, y and radius in its own half widths, and strength. */
  ripples: [number, number, number, number][];
  turn: number;
  /** Twisted towards the middle. */
  twist: number;
  /** Pulled in (below 0) or pushed out. */
  pull: number;
  boil: number;
  time: number;
  glow: number;
  /** From 0 to 1 it crusts over and goes out. */
  cold: number;
  dark: number;
};
export const calmBrew = (): Brew => ({
  ripples: [],
  turn: 0,
  twist: 0,
  pull: 0,
  boil: 0,
  time: 0,
  glow: 0,
  cold: 0,
  dark: 0,
});

const VERTEX =
  'attribute vec2 a;varying vec2 q;void main(){q=a;gl_Position=vec4(a,0.,1.);}';
const FRAGMENT = `precision highp float;
varying vec2 q;
uniform sampler2D picture, noise;
uniform vec4 ripples[12];
uniform float turn, glow, cold, twist, pull, boil, time, dark;
void main() {
  vec2 p = vec2(q.x, -q.y) * 1.03;
  float far = length(p);
  vec2 bend = vec2(0.);
  float light = 0.;
  for (int i = 0; i < 12; i++) {
    vec4 r = ripples[i];
    if (r.w == 0.) continue;
    vec2 d = p - r.xy;
    float l = length(d) + 1e-4;
    float x = (l - r.z) / .075;
    float w = exp(-x * x) * r.w;
    bend += d / l * w * cos(x * 2.1) * .085;
    light += w * -sin(x * 2.1 + .6) *
      (.55 + .45 * dot(d / l, normalize(vec2(-.5, -.85))));
  }
  if (boil > 0.) {
    vec2 n = texture2D(noise, p * .35 + vec2(time * .05, -time * .13)).rg - .5 +
      texture2D(noise, p * .6 - vec2(time * .09, time * .04)).rg - .5;
    bend += n * boil * .28;
  }
  vec2 u = p + bend;
  u *= 1. + pull * exp(-far * far * 3.);
  float a = turn + twist * exp(-far * 1.7);
  float c = cos(a), s = sin(a);
  u = mat2(c, s, -s, c) * u;
  vec3 t = texture2D(picture, u * .47 + .5).rgb;
  t = pow(t, vec3(1.12)) * .95 + vec3(.035, .012, .004);
  t += vec3(1., .55, .18) * max(light, 0.) * .75;
  t *= 1. - clamp(-light, 0., 1.) * .45;
  t += glow * (vec3(1., .5, .14) * exp(-far * far * 1.6) * .9 + t * .7);
  if (cold > 0.) {
    float n = texture2D(noise, u * .42 + .2).r * .75 +
      texture2D(noise, u * 1.1).r * .25;
    float k = smoothstep(0., .16, cold * 1.25 - n - .02 + far * .15);
    vec3 crust = vec3(.105, .09, .082) * (.55 + n * .9);
    float crack = 1. -
      smoothstep(.0, .05, abs(texture2D(noise, u * .7 + .4).r - .5));
    crust += vec3(.75, .2, .03) * crack * (1. - smoothstep(.55, 1., cold)) * 1.2;
    t = mix(t, crust, k);
  }
  t *= 1. - .62 * smoothstep(.66, 1.02, length(p - vec2(0., .07)));
  t *= 1. - dark;
  float edge = 1. - smoothstep(.965, 1.005, far);
  gl_FragColor = vec4(t * edge, edge);
}`;
const NUMBERS = [
  'turn',
  'glow',
  'cold',
  'twist',
  'pull',
  'boil',
  'time',
  'dark',
] as const;

const ACROSS = 276;
const DOWN = 252;
/** Brighter than the screen needs costs a phone its frame rate. */
const SHARPEST = 1.5;

export type Painter = (pen: Pen, brew: Brew) => void;

/** The brew from its picture alone, for a browser without WebGL. */
const plain =
  (pictures: Pictures): Painter =>
  (pen, brew) => {
    pen.save();
    pen.beginPath();
    pen.ellipse(BREW.x, BREW.y, BREW.across, BREW.down, 0, 0, TAU);
    pen.clip();
    pen.fillStyle = '#17100c';
    pen.fillRect(BREW.x - 140, BREW.y - 130, 280, 260);
    pen.translate(BREW.x, BREW.y);
    pen.scale(1, BREW.down / BREW.across);
    pen.rotate(-brew.turn);
    pen.globalAlpha = clamp(1 - brew.cold) * (1 - brew.dark);
    pen.drawImage(pictures.of('brew'), -145, -145, 290, 290);
    glow(pen, 0, 0, 150, ORANGE, brew.glow);
    pen.restore();
  };

function shaded(pictures: Pictures): Painter | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', {
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const corner = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  // Sides that are powers of two, so that both can be scaled and repeated.
  const picture = made(
    512,
    512,
    (pen) => pen.drawImage(pictures.of('brew'), 0, 0, 512, 512),
    1,
  );
  const noise = made(
    CLOUD_SIDE,
    CLOUD_SIDE,
    (pen) => {
      const image = pen.createImageData(CLOUD_SIDE, CLOUD_SIDE);
      const grain = clouds();
      grain.forEach((value, i) => {
        image.data[i * 4] = value * 255;
        image.data[i * 4 + 1] = grain[(i + 4137) % grain.length] * 255;
        image.data[i * 4 + 3] = 255;
      });
      pen.putImageData(image, 0, 0);
    },
    1,
  );
  [picture, noise].forEach((source, i) => {
    const wrap = i ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  });
  const place = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1i(place('picture'), 0);
  gl.uniform1i(place('noise'), 1);
  const rings = place('ripples');
  const numbers = NUMBERS.map((name) => [name, place(name)] as const);
  const fallback = plain(pictures);
  return (pen, brew) => {
    if (gl.isContextLost()) return fallback(pen, brew);
    const ratio = Math.min(SHARPEST, screen.ratio);
    const wide = Math.round(ACROSS * ratio);
    if (canvas.width !== wide) {
      canvas.width = wide;
      canvas.height = Math.round(DOWN * ratio);
    }
    const all = new Float32Array(48);
    brew.ripples.slice(-12).forEach((ring, i) => all.set(ring, i * 4));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform4fv(rings, all);
    for (const [name, at] of numbers) gl.uniform1f(at, brew[name]);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    pen.drawImage(canvas, BREW.x - ACROSS / 2, BREW.y - DOWN / 2, ACROSS, DOWN);
  };
}

/** Paints the brew: bent by its ripples where the browser can. */
export function brewPainter(pictures: Pictures): Painter {
  const paint = shaded(pictures) ?? plain(pictures);
  return (pen, brew) => {
    paint(pen, brew);
    pen.save();
    pen.globalAlpha = clamp(1 - brew.cold * 1.4) * (1 - brew.dark);
    for (let i = 0; i < 30; i++) {
      const angle = chance(i + 0.3) * TAU;
      const far = 0.88 + 0.07 * chance(i + 40);
      bubble(
        pen,
        BREW.x + BREW.across * far * Math.cos(angle),
        BREW.y + BREW.down * far * Math.sin(angle),
        1.2 + 3.4 * chance(i + 80) ** 2,
      );
    }
    pen.restore();
  };
}
