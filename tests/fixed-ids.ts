/** Runs `build` with ids that depend only on `seed`, so it repeats exactly. */
export function fixedIds<T>(seed: number, build: () => T): T {
  const original = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  let n = 0;
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: () =>
      `${seed.toString(16).padStart(8, '0')}-0000-4000-8000-${(n++).toString(16).padStart(12, '0')}`,
  });
  try {
    return build();
  } finally {
    if (original) Object.defineProperty(crypto, 'randomUUID', original);
    else delete (crypto as { randomUUID?: unknown }).randomUUID;
  }
}
