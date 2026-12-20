'use client';
import {
  createContext,
  useContext,
  useEffect,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { useAccount } from './hub/account-context';
import { tableMusic } from './hub/music';

const EffectsContext = createContext(true);
// Whether this device plays the table's music; undefined away from a table.
const MusicContext = createContext<boolean | undefined>(undefined);
/** At a table whose music plays on another device (the Storyteller's). */
export function useMusicElsewhere() {
  return useContext(MusicContext) === false;
}
export function useCosmeticMotion() {
  const { preferences } = useAccount();
  return useContext(EffectsContext) && !preferences.reducedMotion;
}

export function TableAtmosphere({
  night,
  music,
  children,
}: {
  night: boolean;
  /** This device plays the table's soundtrack (`playsTableMusic`). */
  music: boolean;
  children: ReactNode;
}) {
  const { preferences } = useAccount();
  const motion = !preferences.reducedMotion;
  // The soundtrack starts once the browser allows sound (at once after an
  // earlier tap, else on the first tap or key press here) and fades out on
  // leaving the table.
  useEffect(() => {
    tableMusic(music);
    return () => tableMusic(false);
  }, [music]);
  return (
    <MusicContext.Provider value={music}>
      <EffectsContext.Provider value={motion}>
        <div
          className={`cosmetic-table ${motion ? '' : 'cosmetic-motion-off'}`}
        >
          <div
            className={`table-atmosphere ${night ? 'atmosphere-night' : 'atmosphere-day'}`}
            aria-hidden="true"
          >
            <div className="fog-bank fog-bank-one" />
            <div className="fog-bank fog-bank-two" />
            {Array.from({ length: 12 }, (_, i) => (
              <i
                className="ambient-mote"
                key={i}
                style={
                  {
                    left: `${(i * 29 + 7) % 100}%`,
                    top: `${(i * 17 + 13) % 100}%`,
                    '--delay': `${-i * 1.7}s`,
                    '--duration': `${14 + (i % 5) * 3}s`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          {children}
        </div>
      </EffectsContext.Provider>
    </MusicContext.Provider>
  );
}
