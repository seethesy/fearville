/** "Sam", "Sam and Ana", "Sam, Ana and Jo". */
export const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
