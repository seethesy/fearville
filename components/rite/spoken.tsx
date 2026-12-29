'use client';
import { useCallback, useState } from 'react';

type Said = { text: string; times: number };

/**
 * Words for a screen reader alone. Everything told to `say` is spoken once,
 * also when it is the same as the last time. Render `<Spoken said={said} />`
 * where the words belong.
 */
export function useSpoken() {
  const [said, setSaid] = useState<Said>({ text: '', times: 0 });
  const say = useCallback(
    (text: string) => setSaid(({ times }) => ({ text, times: times + 1 })),
    [],
  );
  return { said, say };
}

/** The live region. It opens silent, whatever was said before it showed. */
export function Spoken({ said }: { said: Said }) {
  const [before] = useState(said);
  return (
    <output className="sr-only" aria-live="polite">
      {/* A new element each time, so the same words count as a change. */}
      {said !== before && <span key={said.times}>{said.text}</span>}
    </output>
  );
}
