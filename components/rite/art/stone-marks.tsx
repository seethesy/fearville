import { useId, memo } from 'react';
import { SOUL_MARKS } from '@/lib/puzzles/boards/marks';

// All marks and their stone settings use a 100-unit square.
const paths = [
  'M65 78A30 30 0 1 1 51 20A30 30 0 0 0 65 78Z M69 24L72 32 80 35 72 38 69 46 66 38 58 35 66 32Z',
  'M50 12L59 40 86 50 59 59 50 88 41 59 14 50 41 40Z M24 24L29 29 M71 71L76 76M24 76L29 71M71 29L76 24',
  'M69 50A19 19 0 1 1 31 50A19 19 0 1 1 69 50 M50 14V23 M50 77V86 M14 50H23 M77 50H86 M25 25L31 31 M69 69L75 75M25 75L31 69M69 31L75 25',
  'M11 50Q50 4 89 50Q50 96 11 50ZM63 50A13 13 0 1 0 37 50A13 13 0 1 0 63 50 M50 14V20M50 80V86',
  'M29 70Q12 41 75 18Q85 85 29 70ZM21 81L61 39 M43 57L43 43M43 57L59 57',
  'M50 12L79 50 50 88 21 50Z M50 36L60 50 50 64 40 50Z',
  'M47 14C48 43 18 41 27 66C35 89 70 86 75 61Q78 43 47 14ZM52 49Q32 73 51 80Q69 71 52 49Z',
];
function Rune({
  mark,
  transform,
  stroke = 'currentColor',
  width,
}: {
  mark: string;
  transform: string;
  stroke?: string;
  width: number;
}) {
  const index = SOUL_MARKS.findIndex((m) => m.mark === mark);
  return (
    <g transform={transform}>
      {index < 0 ? (
        <text x="50" y="72" fill={stroke} textAnchor="middle" fontSize="60">
          {mark[0]}
        </text>
      ) : (
        <path
          d={paths[index]}
          fill="none"
          stroke={stroke}
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </g>
  );
}
export function Sigil({ mark, color }: { mark: string; color: string }) {
  return (
    <svg
      className="seal-sigil"
      viewBox="0 0 100 100"
      aria-hidden="true"
      style={{ color: 'var(--sigil-' + color + ')' }}
    >
      <circle
        cx="50"
        cy="50"
        r="39"
        fill="#100d19"
        opacity=".42"
        stroke="#d7a867"
        strokeOpacity=".32"
        strokeWidth="1.5"
      />
      <Rune
        mark={mark}
        transform="translate(10 13) scale(.8)"
        stroke="#080811"
        width={9}
      />
      <Rune mark={mark} transform="translate(10 10) scale(.8)" width={5.4} />
    </svg>
  );
}
export const SoulMark = memo(function SoulMark({
  mark,
  grave,
}: {
  mark: string;
  grave: boolean;
}) {
  const id = useId();
  const paint = (name: string) => 'url(#' + id + name + ')';
  return (
    <g transform="translate(-50 -50)">
      <defs>
        <linearGradient id={id + 'slate'} x2=".3" y2="1">
          <stop stopColor="#8a9193" />
          <stop offset=".32" stopColor="#48505c" />
          <stop offset="1" stopColor="#212731" />
        </linearGradient>
        <linearGradient id={id + 'edge'} x2=".5" y2="1">
          <stop stopColor="#cad1c6" />
          <stop offset=".54" stopColor="#686f77" />
          <stop offset="1" stopColor="#31393e" />
        </linearGradient>
        <radialGradient id={id + 'h'}>
          <stop stopColor="currentColor" stopOpacity=".52" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + 'b'} cx=".42" cy=".27" r=".8">
          <stop stopColor="#fffeee" />
          <stop offset=".3" stopColor="currentColor" />
          <stop offset=".76" stopColor="currentColor" stopOpacity=".66" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".17" />
        </radialGradient>
        <filter id={id + 'glow'} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      {grave ? (
        <g>
          <ellipse
            cx="50"
            cy="86"
            rx="41"
            ry="7"
            fill="#080e14"
            opacity=".74"
          />
          <path
            d="M20 80V39Q23 12 54 12Q83 16 84 40V80Z"
            fill="#20262b"
            stroke="#10141d"
            strokeWidth="3"
          />
          <path
            d="M19 80V37C19 2 78 2 78 37V80Z"
            fill={paint('slate')}
            stroke={paint('edge')}
            strokeWidth="3"
          />
          <path
            d="M25 75V38C25 9 72 9 72 38V75Z"
            fill="#222a33"
            stroke="#171d23"
            strokeWidth="2"
          />
          <path
            d="M26 74V38C26 10 71 10 71 38V74"
            fill="none"
            stroke="currentColor"
            strokeOpacity=".56"
            strokeWidth="1.6"
          />
          <circle cx="49" cy="47" r="31" fill={paint('h')} opacity=".55" />
          <g filter={paint('glow')}>
            <Rune
              mark={mark}
              transform="translate(25 22) scale(.48)"
              width={11}
            />
          </g>
          <Rune mark={mark} transform="translate(25 22) scale(.48)" width={7} />
          <path
            d="M15 77H82L88 82V87H12V82Z"
            fill={paint('slate')}
            stroke="#121821"
            strokeWidth="2"
          />
          <path
            d="M16 78H81M12 82H85"
            fill="none"
            stroke={paint('edge')}
            strokeWidth="1.7"
          />
          <path
            d="M35 15L43 21 40 25 44 29M78 59L69 63 71 68 65 73"
            stroke="#151922"
            strokeWidth="2"
            fill="none"
          />
          <path
            d="M17 86L6 70 18 80 17 66 22 78 30 72 23 86M72 87L65 77 74 82 76 71 79 80 94 68 84 84 94 82 85 88"
            fill="#111f23"
            stroke="#506253"
            strokeWidth="1"
          />
          <path
            d="M31 82H64"
            stroke="currentColor"
            opacity=".7"
            strokeWidth="2"
          />
        </g>
      ) : (
        <g>
          <circle cx="50" cy="48" r="54" fill={paint('h')} />
          <ellipse cx="50" cy="88" rx="27" ry="5" fill="#071017" opacity=".5" />
          <path
            d="M20 65Q7 46 21 30M73 67Q95 47 77 24M21 77Q32 92 53 88"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity=".6"
          />
          <path
            d="M26 37C26 9 72 4 75 36Q76 45 82 50Q89 54 88 63Q84 59 72 57Q65 70 77 75Q60 83 53 73Q49 85 25 88Q38 80 31 68Q26 61 27 55Q17 56 12 65Q10 56 19 50Q26 45 26 37Z"
            fill={paint('b')}
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M30 35Q34 15 54 18"
            fill="none"
            stroke="white"
            strokeLinecap="round"
            strokeWidth="3"
            opacity=".8"
          />
          <g fill="#10232a">
            <ellipse cx="42" cy="36" rx="3.8" ry="6.4" />
            <ellipse cx="60" cy="36" rx="3.8" ry="6.4" />
          </g>
          <circle
            cx="51"
            cy="59"
            r="15"
            fill="#09131e"
            fillOpacity=".74"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <Rune
            mark={mark}
            transform="translate(36 44) scale(.3)"
            stroke="white"
            width={8}
          />
          <g fill="currentColor">
            <path d="M18 15l2 6 5 1-5 2-2 6-2-6-5-2 5-1Z" />
            <circle cx="82" cy="17" r="1.8" />
            <circle cx="84" cy="74" r="2" />
          </g>
        </g>
      )}
    </g>
  );
});
export function Studs() {
  return [2.25, 97.75].flatMap((left) =>
    [2.25, 97.75].map((top) => (
      <svg
        className="stone-stud"
        key={left + '-' + top}
        aria-hidden="true"
        viewBox="0 0 40 40"
        style={{ left: left + '%', top: top + '%' }}
      >
        <path
          d="M20 0L40 20 20 40 0 20Z"
          fill="#251f19"
          stroke="#090a0b"
          strokeWidth="3"
        />
        <path
          d="M20 1L39 20 20 39 1 20Z"
          fill="#7b5532"
          stroke="#efc682"
          strokeWidth="1.5"
        />
        <path
          d="M20 6L34 20 20 34 6 20Z"
          fill="#181e23"
          stroke="#221711"
          strokeWidth="3"
        />
        <path d="M20 9L26 20 20 31 14 20Z" fill="#e6b565" />
        <path d="M20 9L20 24 14 20Z" fill="#fff0bb" />
      </svg>
    )),
  );
}
export function stonePosition(x: number, y: number, columns: number) {
  const i = y * columns + x;
  return (
    8.2 +
    ((i * 7) % 5) * 16.75 +
    '% ' +
    (8.2 + ((i * 13 + y) % 6) * 16.75) +
    '%'
  );
}
