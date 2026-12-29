// The marks of both games, for dealt boards and campaign stages alike. A mark
// is known by its glyph and its colour, and never by one alone. The order
// decides which marks a stage has, so a new one goes last.

export const SOUL_MARKS = [
  { mark: 'moon', color: 'cyan' },
  { mark: 'star', color: 'violet' },
  { mark: 'sun', color: 'gold' },
  { mark: 'eye', color: 'rose' },
  { mark: 'leaf', color: 'green' },
  { mark: 'diamond', color: 'blue' },
  { mark: 'flame', color: 'orange' },
] as const;

export const SEAL_SIGILS = [
  { sigil: 'moon', color: 'cyan' },
  { sigil: 'star', color: 'violet' },
  { sigil: 'sun', color: 'gold' },
  { sigil: 'eye', color: 'rose' },
  { sigil: 'leaf', color: 'green' },
] as const;
