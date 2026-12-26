// Where a long role or curse name may break inside a narrow tile. The soft
// hyphens show only at a break, and readers never hear them (the tile's
// accessible name is the plain one).
const BREAKS: Record<string, string> = {
  Amnesiac: 'Amne-siac',
  Apothecary: 'Apothe-cary',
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
  Librarian: 'Libra-rian',
  Magistrate: 'Magis-trate',
  Mortician: 'Morti-cian',
  Necromancer: 'Necro-mancer',
  Nightmare: 'Night-mare',
  Stargazer: 'Star-gazer',
  Supernova: 'Super-nova',
  Vigilante: 'Vigi-lante',
  Watchman: 'Watch-man',
};

export const splitName = (name: string) =>
  name.replace(/\p{L}+/gu, (word) =>
    BREAKS[word] ? BREAKS[word].replace('-', '\u00AD') : word,
  );
