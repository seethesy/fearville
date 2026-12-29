// A role or curse name that may break inside a narrow tile. The soft hyphen
// is drawn by the stylesheet (`.soft-break`), so the text itself stays the
// plain name for screen readers and searches.
import { Fragment } from 'react';

const BREAKS: Record<string, string> = {
  Amnesiac: 'Amne-siac',
  Astrologist: 'Astro-logist',
  Astronaut: 'Astro-naut',
  Astrophage: 'Astro-phage',
  Carpenter: 'Carpen-ter',
  Celestial: 'Celes-tial',
  Constellation: 'Constel-lation',
  Detective: 'Detec-tive',
  Dreameater: 'Dream-eater',
  Executioner: 'Execu-tioner',
  Fractured: 'Frac-tured',
  Gravedigger: 'Grave-digger',
  Insomniac: 'Insom-niac',
  Lamplighter: 'Lamp-lighter',
  Librarian: 'Libra-rian',
  Magistrate: 'Magis-trate',
  Mortician: 'Morti-cian',
  Necromancer: 'Necro-mancer',
  Nightmare: 'Night-mare',
  Nightstalker: 'Night-stalker',
  Revenant: 'Reve-nant',
  Stargazer: 'Star-gazer',
  Supernova: 'Super-nova',
  Vigilante: 'Vigi-lante',
  Watchman: 'Watch-man',
};

export function SplitName({ name }: { name: string }) {
  return name.split(/(?<=\s)/).map((word, i) => (
    <Fragment key={i}>
      {(BREAKS[word.trim()] ?? word.trim()).split('-').map((part, j) => (
        <Fragment key={j}>
          {j > 0 && <span className="soft-break" />}
          {part}
        </Fragment>
      ))}
      {word.slice(word.trimEnd().length)}
    </Fragment>
  ));
}
