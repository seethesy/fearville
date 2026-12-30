'use client';
/* oxlint-disable jsx-a11y/prefer-tag-over-role -- A group of buttons, and a fieldset cuts its content off in a column. */
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  loadSounds,
  playSound,
  soundHere,
  type SoundHandle,
} from '@/components/hub/sound';
import {
  Cauldron,
  viewOf,
  type CauldronSound,
  type View,
} from '@/components/rite/art/spell/cauldron';
import {
  loadPictures,
  type Pictures,
} from '@/components/rite/art/spell/pictures';
import { useReducedMotion } from '@/hooks/use-motion';
import { soundUrls } from '@/lib/sound/files';
import type { SpellView } from '@/lib/puzzles/spell/play';

/** Every moment of the scene has a sound of the same name. */
function cauldronSound(): CauldronSound {
  let crackling: SoundHandle | undefined;
  return {
    play: (moment, variant) =>
      playSound(`spell.${moment}`, undefined, { variant }),
    crackle(on) {
      crackling?.stop(on ? 0 : undefined);
      crackling = on
        ? playSound('spell.drag', undefined, { loop: true })
        : undefined;
    },
  };
}
/** The sound of the opening, which is worth a short wait for its file. */
const OPENING_WAIT_MS = 900;
export const openingHere = () =>
  Promise.race([
    soundHere('spell.open', 1),
    new Promise<void>((done) => setTimeout(done, OPENING_WAIT_MS)),
  ]);

/**
 * The scene on the page: it loads its drawings and sounds, keeps to the size
 * of its frame, and stands still while the page is out of sight. `begin` gets
 * each new scene; one replaces the last when Reduce motion changes.
 */
export function useScene(
  board: SpellView,
  show: () => ConstructorParameters<typeof Cauldron>[2],
  begin: (scene: Cauldron) => void,
) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Cauldron>(null);
  const [view, setView] = useState<View>();
  const [pictures, setPictures] = useState<Pictures>();
  const reduced = useReducedMotion();
  useEffect(() => {
    let here = true;
    loadSounds(soundUrls('spell.'));
    void loadPictures(board.letters.split('')).then(
      (loaded) => here && setPictures(loaded),
    );
    return () => {
      here = false;
    };
  }, [board]);
  const first = useEffectEvent(show);
  const started = useEffectEvent(begin);
  useEffect(() => {
    const window = frame.current;
    if (!pictures || !window || !canvas.current) return;
    const made = new Cauldron(
      canvas.current,
      pictures,
      first(),
      cauldronSound(),
      reduced,
    );
    let size = '';
    const fit = () => {
      const { clientWidth: width, clientHeight: height } = window;
      if (!width || !height || size === `${width}x${height}`) return;
      size = `${width}x${height}`;
      const next = viewOf(board, width, height);
      made.fit(next);
      setView(next);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(window);
    const away = () => {
      if (document.visibilityState === 'hidden') made.settle();
    };
    document.addEventListener('visibilitychange', away);
    scene.current = made;
    started(made);
    return () => {
      scene.current = null;
      observer.disconnect();
      document.removeEventListener('visibilitychange', away);
      made.destroy();
    };
  }, [board, pictures, reduced]);
  return { frame, canvas, scene, view };
}

/** The frame of the scene, with what lies over its canvas once it shows. */
export function SceneFrame({
  frame,
  canvas,
  view,
  children,
  ...props
}: Omit<ReturnType<typeof useScene>, 'scene'> & {
  children?: ReactNode;
} & Omit<ComponentProps<'div'>, 'ref' | 'className' | 'children'>) {
  return (
    <div
      role="group"
      aria-label="Cauldron"
      {...props}
      className="spell-scene"
      ref={frame}
    >
      {!view && <SceneWaiting />}
      <canvas ref={canvas} aria-hidden="true" />
      {view && children}
    </div>
  );
}
export function SceneWaiting() {
  return (
    <span className="spell-waiting" aria-hidden="true">
      <span className="loading-fill" />
      <span className="loading-fill" />
    </span>
  );
}
