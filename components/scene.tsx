'use client';
/* oxlint-disable next/no-img-element -- Local drawn art, sized by the scene. */
import {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useReducedMotion } from '@/hooks/use-motion';
import {
  lastPlace,
  MOON,
  rememberPlace,
  SCENE_MOTION,
  type Place,
} from '@/lib/scene';
import { prefersReducedMotion } from '@/lib/motion';

// The drawn scene behind a page outside a table: one night sky and moon, and
// the picture of the place the page is in. Every measure is in the picture's
// own pixels (390 wide); app/styles/scenes.css turns them into page pixels.

const style = (values: Record<string, string | number>) =>
  values as CSSProperties;

/** One drawn file at its spot in the picture. */
function Art({
  src,
  at: [x, y, w, h],
  className = '',
}: {
  src: string;
  at: readonly [number, number, number, number];
  className?: string;
}) {
  return (
    <img
      className={`scene-at ${className}`}
      src={`/scenes/${src}`}
      alt=""
      decoding="async"
      draggable={false}
      style={style({ '--x': x, '--y': y, '--w': w, '--h': h })}
    />
  );
}

function Fog({
  top,
  height,
  slow = false,
}: {
  top: number;
  height: number;
  slow?: boolean;
}) {
  return (
    <i
      className={`scene-fog ${slow ? 'scene-fog-slow' : ''}`}
      style={style({ '--y': top, '--h': height })}
    />
  );
}

/** A lit lantern swinging from (x, y). */
function Lantern({ x, y, late = 0 }: { x: number; y: number; late?: number }) {
  return (
    <span
      className="scene-at scene-swing"
      style={style({
        '--x': x - 48,
        '--y': y,
        '--w': 96,
        '--h': 70,
        '--late': `${-late}s`,
      })}
    >
      <i className="scene-glow" />
      <Art src="lantern.svg" at={[37, 0, 22, 40]} />
    </span>
  );
}

const SPARKS = [
  [180, 300, -22, 0.2],
  [205, 290, 26, 0.9],
  [192, 280, -8, 1.5],
  [214, 306, 14, 2.1],
  [174, 310, -34, 1.2],
] as const;

function Fire() {
  return (
    <>
      <i
        className="scene-at scene-firelight"
        style={style({ '--x': 65, '--y': 186, '--w': 260, '--h': 240 })}
      />
      <svg
        className="scene-at scene-flames"
        viewBox="130 230 130 130"
        style={style({ '--x': 130, '--y': 230, '--w': 130, '--h': 130 })}
      >
        <path d="M195 250c6 20 30 32 30 60 0 20-13 32-30 32s-31-12-31-31c0-18 11-24 14-40 6 5 9 11 10 18 5-11 8-24 7-39Z" />
        <path d="M197 274c3 15 19 24 19 43 0 15-9 24-21 24s-22-9-22-22c0-12 8-17 10-28 4 4 6 8 7 13 4-8 7-18 7-30Z" />
        <path d="M196 300c1 10 11 14 11 26 0 9-6 15-12 15s-13-6-13-14c0-8 6-10 8-17 2 2 3 4 4 6 1-5 2-10 2-16Z" />
      </svg>
      {SPARKS.map(([x, y, drift, late]) => (
        <i
          key={x}
          className="scene-at scene-spark"
          style={style({
            '--x': x,
            '--y': y,
            '--w': 3.5,
            '--h': 3.5,
            '--drift': drift,
            '--late': `${-late}s`,
          })}
        />
      ))}
      <Art src="embers.webp" at={[125, 300, 140, 84]} />
    </>
  );
}

/** The parts of the gate's picture that move as it opens. */
export const GATE = {
  scene: '.scene[data-place="gate"]',
  left: '.scene-gate-left',
  right: '.scene-gate-right',
  light: '.scene-gate-light',
} as const;

/** Who sits in the lake's boat, and how far their level has come. */
export type Sailor = {
  /** Their framed picture (`PlayerAvatar`). */
  picture: ReactNode;
  /** From 0 to 1; leave it out when it is private. */
  progress?: number;
};

// The way to the next level, as light around the moon: from the water on the
// left over the top to the water on the right.
const RING = { x: 195, y: 240, r: 157, from: 146, sweep: 248 };
function LevelRing({ progress }: { progress: number }) {
  const { x, y, r, from, sweep } = RING;
  const at = (part: number) => {
    const angle = ((from + sweep * part) * Math.PI) / 180;
    return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
  };
  const arc = `M${at(0).join(' ')}A${r} ${r} 0 1 1 ${at(1).join(' ')}`;
  const [endX, endY] = at(progress);
  return (
    <svg
      className="scene-at scene-ring"
      viewBox="0 0 390 500"
      style={style({ '--x': 0, '--y': 0, '--w': 390, '--h': 500 })}
    >
      <path d={arc} />
      <path d={arc} pathLength={1} strokeDasharray={`${progress} 2`} />
      <circle cx={endX} cy={endY} r={7} />
    </svg>
  );
}

const PICTURES: Record<Place, (sailor?: Sailor) => ReactNode> = {
  // The two leaves hang in front of the town and behind the arch, half of the
  // crest on each. They stand closed; components/hub/play/gate-walk.tsx opens
  // them (`GATE`).
  gate: () => (
    <>
      <Art src="gate.webp" at={[0, 0, 390, 470]} />
      <div className="scene-gate">
        <i
          className="scene-at scene-gate-light"
          style={style({ '--x': 45, '--y': 100, '--w': 300, '--h': 300 })}
        />
        <Art
          className="scene-gate-left"
          src="gate-left.webp"
          at={[80, 132, 115, 222]}
        />
        <Art
          className="scene-gate-right"
          src="gate-right.webp"
          at={[195, 132, 115, 222]}
        />
      </div>
      <Art src="gate-arch.webp" at={[0, 0, 390, 350]} />
      <Fog top={268} height={90} />
      <Lantern x={68} y={186} />
      <Lantern x={322} y={186} late={2} />
      <Fog top={320} height={80} slow />
    </>
  ),
  hill: () => (
    <>
      <Art src="hill.svg" at={[0, 0, 390, 480]} />
      <Fog top={262} height={80} slow />
    </>
  ),
  campfire: () => (
    <>
      <Art src="camp.webp" at={[0, 0, 390, 480]} />
      <Fog top={222} height={80} />
      <Fire />
    </>
  ),
  // The street under the shop signs, which the Rules page hangs in front of it
  // (components/shop-signs.tsx).
  signpost: () => (
    <>
      <Art src="roofs.svg" at={[0, 0, 390, 346]} />
      <Fog top={262} height={84} />
    </>
  ),
  lake: (sailor) => (
    <>
      {sailor?.progress !== undefined && (
        <LevelRing progress={sailor.progress} />
      )}
      <Art src="shore.webp" at={[0, 0, 390, 656]} />
      <Fog top={338} height={92} />
      <Art className="scene-glint" src="glints-1.svg" at={[0, 300, 390, 250]} />
      <Art
        className="scene-glint scene-glint-late"
        src="glints-2.svg"
        at={[0, 300, 390, 250]}
      />
      <div className="scene-sail">
        <Art src="boat.webp" at={[48, 330, 308, 164]} />
        {sailor && (
          <>
            <div
              className="scene-at scene-sailor"
              style={style({ '--x': 98, '--y': 234, '--w': 194, '--h': 194 })}
            >
              {sailor.picture}
            </div>
            <Art src="boat-front.webp" at={[48, 330, 308, 164]} />
          </>
        )}
        <Lantern x={333} y={337} />
      </div>
      <Fog top={428} height={74} slow />
      <Art className="scene-sway" src="reeds.webp" at={[0, 375, 390, 195]} />
    </>
  ),
  'far-hills': () => (
    <>
      <Art src="shore.webp" at={[0, -110, 390, 656]} />
      <Fog top={180} height={90} />
      <Fog top={240} height={80} slow />
    </>
  ),
};

/**
 * One place's picture. It shows once all its files are here, so it never
 * builds up piece by piece: at once if they already were, else fading in.
 * `arriving` always fades it in; `leaving` fades it out and then calls
 * `onGone`. If a file fails, the whole picture goes and the night sky stays.
 */
function Picture({
  place,
  sailor,
  arriving,
  leaving,
  onGone,
}: {
  place: Place;
  sailor?: Sailor;
  arriving: boolean;
  leaving: boolean;
  onGone: () => void;
}) {
  const view = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<'at once' | 'late' | null>(null);
  const [failed, setFailed] = useState(false);
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useLayoutEffect(() => {
    const art = [...view.current!.querySelectorAll('img')];
    if (art.every((img) => img.complete)) {
      setReady('at once');
      return;
    }
    let live = true;
    void Promise.all(art.map((img) => img.decode())).then(
      () => live && setReady('late'),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);
  const fadeIn =
    !leaving && (ready === 'late' || (ready === 'at once' && arriving));
  useLayoutEffect(() => {
    if (!fadeIn || prefersReducedMotion()) return;
    const arrival = view.current!.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: SCENE_MOTION.arrive,
      easing: 'ease-out',
    });
    return () => arrival.cancel();
  }, [fadeIn]);
  useLayoutEffect(() => {
    if (!leaving) return;
    const exit = view.current!.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: SCENE_MOTION.leave,
      easing: 'ease-out',
      fill: 'forwards',
    });
    exit.onfinish = () => gone.current();
    return () => exit.cancel();
  }, [leaving]);
  return (
    <div
      ref={view}
      className="scene-stage scene-picture"
      data-place={place}
      data-ready={ready ? '' : undefined}
      data-leaving={leaving || undefined}
      onErrorCapture={() => setFailed(true)}
    >
      {!failed && (
        <>
          <i className="scene-side" />
          <i className="scene-side scene-side-right" />
          {PICTURES[place](sailor)}
        </>
      )}
    </div>
  );
}

const watchHidden = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
};

/** The sky follows the page at about a fifth of its speed. Browsers with
    scroll timelines do it in CSS; this is for the others. */
function useSkyFollow(sky: React.RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    if (!on || CSS.supports('animation-timeline: scroll()')) return;
    let frame = 0;
    const follow = () => {
      frame = 0;
      const el = sky.current;
      el?.style.setProperty(
        'transform',
        `translateY(${Math.min(window.scrollY, el.offsetHeight) * 0.78}px)`,
      );
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(follow);
    };
    follow();
    window.addEventListener('scroll', onScroll, { passive: true });
    const el = sky.current;
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      el?.style.removeProperty('transform');
    };
  }, [sky, on]);
}

type Layer = { id: number; place: Place; arriving: boolean };

function SceneStage({ place, sailor }: { place: Place; sailor?: Sailor }) {
  const still = useReducedMotion();
  const hidden = useSyncExternalStore(
    watchHidden,
    () => document.hidden,
    () => false,
  );
  const sky = useRef<HTMLDivElement>(null);
  const moon = useRef<HTMLDivElement>(null);
  const before = useRef<Place | null>(null);
  // The pictures on show, oldest first: the last is this place, the others
  // are fading out.
  const [layers, setLayers] = useState<Layer[]>([
    { id: 0, place, arriving: false },
  ]);
  const current = layers[layers.length - 1];
  if (current.place !== place)
    setLayers([
      ...(still ? [] : layers),
      { id: current.id + 1, place, arriving: !still },
    ]);

  useLayoutEffect(() => {
    // A page that has just loaded starts from the page before it: that
    // place's picture leaves, and the moon sets off from its spot there.
    const from = before.current ? null : lastPlace();
    before.current = place;
    rememberPlace(place);
    const el = moon.current;
    if (!from || from === place || !el || prefersReducedMotion()) return;
    setLayers([
      { id: -1, place: from, arriving: false },
      { id: 0, place, arriving: true },
    ]);
    const travel = el.animate(
      [{ transform: moonAt(from) }, { transform: moonAt(place) }],
      { duration: SCENE_MOTION.moon, easing: 'cubic-bezier(.3,.75,.25,1)' },
    );
    travel.onfinish = () => travel.cancel();
  }, [place]);

  // A page the browser brings back whole is the tab's place again.
  useEffect(() => {
    const leave = () => rememberPlace(place);
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [place]);

  useSkyFollow(sky, !still);

  return (
    <div
      className="scene"
      aria-hidden="true"
      data-place={place}
      data-still={still || undefined}
      data-paused={hidden || undefined}
    >
      <div className="scene-sky" ref={sky}>
        <i className="scene-stars" />
        <i className="scene-stars scene-stars-late" />
        <div className="scene-stage">
          <div
            ref={moon}
            className="scene-moon"
            style={{ transform: moonAt(place) }}
          >
            <img
              src="/scenes/moon.webp"
              alt=""
              decoding="async"
              draggable={false}
              onError={(event) => {
                event.currentTarget.parentElement!.hidden = true;
              }}
            />
          </div>
        </div>
      </div>
      {layers.map((layer) => (
        <Picture
          key={layer.id}
          place={layer.place}
          sailor={sailor}
          arriving={layer.arriving}
          leaving={layer !== current}
          onGone={() =>
            setLayers((all) => all.filter(({ id }) => id !== layer.id))
          }
        />
      ))}
      <div className="scene-dim" />
    </div>
  );
}

/** The moon's transform in a place. */
function moonAt(place: Place) {
  const [x, y, size] = MOON[place];
  return `translate(calc(${x - 195} * var(--u)), calc(${y - 240} * var(--u))) scale(${size})`;
}

/** Decoration never takes a page down: a scene that throws is left out. */
class LeaveOut extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The scene of `place` behind the page. Put it beside the page's content,
    never inside an element that moves or makes its own layer. `sailor` sits
    in the lake's boat. */
export function Scene({ place, sailor }: { place: Place; sailor?: Sailor }) {
  return (
    <LeaveOut>
      <SceneStage place={place} sailor={sailor} />
    </LeaveOut>
  );
}
