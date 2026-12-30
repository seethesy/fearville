import { CLOSING, KINDS, LINES, NOT_WITH, OWN, type Kind } from './bank.ts';

let lines: Map<string, string[]> | undefined;
/** The lines each word may take, closing lines left out. A word that is not
 * here is never dealt as one of the shorter words of a puzzle. */
export function linesOfWords(): ReadonlyMap<string, readonly string[]> {
  if (lines) return lines;
  const found = new Map<string, Set<string>>();
  const add = (word: string, line: string) => {
    const known = found.get(word) ?? new Set();
    found.set(word, known.add(line));
  };
  for (const [kind, words] of Object.entries(KINDS) as [Kind, string][])
    for (const line of LINES[kind]) {
      const refused = new Set((NOT_WITH[line] ?? '').split(' '));
      for (const word of words.split(/\s+/))
        if (!refused.has(word)) add(word, line);
    }
  for (const [word, line] of Object.entries(OWN)) add(word, line);
  lines = new Map([...found].map(([word, set]) => [word, [...set]]));
  return lines;
}

/** Each line with the words it may take, in order. Closing lines take any
 * word, so they stand without a list. */
export function pairings(): [line: string, words: string[]][] {
  const words = new Map<string, string[]>();
  for (const [word, taken] of linesOfWords())
    for (const line of taken)
      words.set(line, [...(words.get(line) ?? []), word]);
  return [
    ...[...words].map(([line, list]): [string, string[]] => [
      line,
      list.toSorted(),
    ]),
    ...CLOSING.map((line): [string, string[]] => [line, []]),
  ].toSorted(([a], [b]) => (a < b ? -1 : 1));
}

/** The pairings of `now` that `read`, the kept record, does not hold. */
export function unread(
  now: [string, string[]][],
  read: string,
): [line: string, words: string[]][] {
  const known = new Map(
    read
      .split('\n')
      .filter((row) => row && !row.startsWith('#'))
      .map((row) => {
        const [line, words = ''] = row.split('\t');
        return [line, new Set(words.split(' '))] as const;
      }),
  );
  return now
    .map(([line, words]): [string, string[], boolean] => [
      line,
      words.filter((word) => !known.get(line)?.has(word)),
      !known.has(line),
    ])
    .filter(([, words, fresh]) => fresh || words.length)
    .map(([line, words]) => [line, words]);
}
