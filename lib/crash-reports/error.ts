// What a crash report says of the error itself: its name, the places in the
// code it passed through, and its message only when the text is known to come
// from the browser or from React.
//
// A message can hold game data: the app builds errors from what the server
// answers, a JSON error quotes the text it could not read, and "Cannot read
// properties of undefined (reading 'x')" names a key that may be a seat or a
// role. So a message is sent when it matches a pattern below, without the
// parts that vary with data. Any other message stays in the browser.

export type CrashError = { name: string; message?: string; stack: string };

/** The error the staging tools throw to test reporting. */
export const TEST_CRASH = 'Test crash from the staging tools.';

// `$1` in the text stands for a piece of the app's own source code.
const TYPE_ERROR: [RegExp, string][] = [
  [
    /^Cannot (read|set) properties of (undefined|null)\b/,
    'Cannot $1 properties of $2',
  ],
  [/^can't access property .*(undefined|null)$/, "can't access property of $1"],
  [/^(undefined|null) is not an object\b/, '$1 is not an object'],
  [
    /^([\w$.()[\] ]{1,80}) is not (a function|a constructor|iterable)$/,
    '$1 is not $2',
  ],
  [/^([\w$.]{1,80}) is (undefined|null)$/, '$1 is $2'],
  [/^Assignment to constant variable/, 'Assignment to constant variable'],
  [
    /^Converting circular structure to JSON/,
    'Converting circular structure to JSON',
  ],
  [/^(Failed to fetch|Load failed)$/, '$1'],
  [
    /^(?:Failed to fetch|error loading) dynamically imported module|^Importing a module script failed/,
    'Failed to fetch dynamically imported module',
  ],
  [
    /^NetworkError when attempting to fetch resource/,
    'NetworkError when attempting to fetch resource',
  ],
];
const MESSAGES: Record<string, [RegExp, string][]> = {
  TypeError: TYPE_ERROR,
  ReferenceError: [
    [/^([\w$]{1,80}) is not defined$/, '$1 is not defined'],
    [/^Can't find variable: ([\w$]{1,80})$/, '$1 is not defined'],
    [
      /^Cannot access '([\w$]{1,80})' before initialization/,
      'Cannot access $1 before initialization',
    ],
  ],
  RangeError: [
    [
      /^(Maximum call stack size exceeded|Invalid array length|Invalid string length|Invalid time value|Invalid count value)/,
      '$1',
    ],
  ],
  InternalError: [[/^too much recursion/, 'too much recursion']],
};
// Whatever the error is called.
const ANY: [RegExp, string][] = [
  [/^Minified React error #(\d+);/, 'Minified React error #$1'],
  [
    /^An error occurred in the Server Components render/,
    'An error occurred in the Server Components render',
  ],
  [
    /^Failed to execute '(\w{1,40})' on '(\w{1,40})'/,
    "Failed to execute '$1' on '$2'",
  ],
];

/** The part of `message` that cannot hold game data, or undefined. */
export function safeMessage(name: string, message: string) {
  if (message === TEST_CRASH) return message;
  const known = Object.hasOwn(MESSAGES, name) ? MESSAGES[name] : [];
  for (const [pattern, text] of [...known, ...ANY]) {
    const found = pattern.exec(message);
    if (found) return text.replace(/\$(\d)/g, (_, n) => found[Number(n)] ?? '');
  }
  return undefined;
}

/** Whatever was thrown, as a report may tell it. */
export function crashError(thrown: unknown): CrashError {
  if (!(thrown instanceof Error))
    return {
      name: 'NotAnError',
      message: `A value that is not an Error was thrown (${typeof thrown})`,
      stack: '',
    };
  const name = /^[A-Za-z_$][\w$]{0,60}$/.test(thrown.name)
    ? thrown.name
    : 'Error';
  const text = String(thrown.message);
  const message = safeMessage(name, text);
  // Chrome opens the stack with the message; only the frames after it stay.
  const stack = String(thrown.stack ?? '');
  const at = text ? stack.indexOf(text) : -1;
  return {
    name,
    ...(message && { message }),
    stack: at < 0 ? stack : stack.slice(at + text.length),
  };
}
