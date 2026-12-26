'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { useAccount } from './hub/account-context';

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

/** What every part of a table asks about its device: motion and music. */
export function TableEffects({
  music,
  children,
}: {
  /** This device plays the soundtrack at this table (`playsTableMusic`). */
  music: boolean;
  children: ReactNode;
}) {
  const { preferences } = useAccount();
  const motion = !preferences.reducedMotion;
  return (
    <MusicContext.Provider value={music}>
      <EffectsContext.Provider value={motion}>
        <div
          className={`cosmetic-table ${motion ? '' : 'cosmetic-motion-off'}`}
        >
          {children}
        </div>
      </EffectsContext.Provider>
    </MusicContext.Provider>
  );
}
