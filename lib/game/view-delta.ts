// FEAR-85: the change between two table views of one viewer, sent over the
// socket instead of the whole view. Both views are already filtered for that
// viewer (lib/game/view.ts), so a change can only contain what the newer view
// shows them. Imports nothing, so unit tests and the browser load it directly.

type Json = unknown;
type Path = (string | number)[];

/**
 * One change: set a value, delete an object key, or replace `remove` items of
 * an array from `start` with `items`. Paths address nested objects by key and
 * arrays by index.
 */
export type DeltaOp =
  | { op: 'set'; path: Path; value: Json }
  | { op: 'del'; path: Path }
  | { op: 'splice'; path: Path; start: number; remove: number; items: Json[] };

function isObject(value: Json): value is Record<string, Json> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sameJson(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameJson(a[i], b[i])) return false;
    return true;
  }
  if (isObject(a)) {
    if (!isObject(b)) return false;
    const keys = Object.keys(a).filter((k) => a[k] !== undefined);
    if (keys.length !== Object.keys(b).filter((k) => b[k] !== undefined).length)
      return false;
    for (const key of keys)
      if (!(key in b) || !sameJson(a[key], b[key])) return false;
    return true;
  }
  return false;
}

function diffInto(a: Json, b: Json, path: Path, ops: DeltaOp[]) {
  if (sameJson(a, b)) return;
  if (isObject(a) && isObject(b)) {
    for (const key of Object.keys(b)) {
      if (b[key] === undefined) continue;
      if (!(key in a) || a[key] === undefined)
        ops.push({ op: 'set', path: [...path, key], value: b[key] });
      else diffInto(a[key], b[key], [...path, key], ops);
    }
    for (const key of Object.keys(a))
      if (a[key] !== undefined && (!(key in b) || b[key] === undefined))
        ops.push({ op: 'del', path: [...path, key] });
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length === b.length) {
      for (let i = 0; i < a.length; i++)
        diffInto(a[i], b[i], [...path, i], ops);
      return;
    }
    // Appends (chat, logs) and removals keep the unchanged ends.
    let start = 0;
    while (start < a.length && start < b.length && sameJson(a[start], b[start]))
      start++;
    let end = 0;
    while (
      end < a.length - start &&
      end < b.length - start &&
      sameJson(a[a.length - 1 - end], b[b.length - 1 - end])
    )
      end++;
    ops.push({
      op: 'splice',
      path,
      start,
      remove: a.length - start - end,
      items: b.slice(start, b.length - end),
    });
    return;
  }
  ops.push({ op: 'set', path, value: b });
}

/** The changes that turn view `a` into view `b`. */
export function diffView(a: Json, b: Json): DeltaOp[] {
  const ops: DeltaOp[] = [];
  diffInto(a, b, [], ops);
  return ops;
}

function shallowCopy(value: Json): Record<string, Json> | Json[] {
  if (Array.isArray(value)) return [...value];
  if (isObject(value)) return { ...value };
  throw Error('Cannot apply a view change here.');
}

/**
 * `base` with `ops` applied. Untouched objects and arrays are reused, so
 * memoized components that receive them skip re-rendering. `base` itself is
 * never modified. Throws on a change that does not fit `base`; the caller
 * then asks for a full view.
 */
export function applyDelta<T>(base: T, ops: DeltaOp[]): T {
  if (!ops.length) return base;
  const root: { value: Json } = { value: base };
  // Containers copied during this apply; they may be changed in place.
  const copied = new Set<Json>();
  for (const change of ops) {
    const path = ['value', ...change.path];
    const last = change.op === 'splice' ? path.length : path.length - 1;
    let parent: Record<string, Json> | Json[] = root;
    for (let i = 0; i < last; i++) {
      const key = path[i];
      const child = (parent as Record<string | number, Json>)[key];
      if (
        typeof key === 'number'
          ? !Array.isArray(parent) || key >= parent.length
          : !isObject(parent as Json)
      )
        throw Error('Cannot apply a view change here.');
      if (i === last - 1 && change.op === 'splice' && !Array.isArray(child))
        throw Error('Cannot apply a view change here.');
      const next = copied.has(child) ? child : shallowCopy(child);
      copied.add(next);
      (parent as Record<string | number, Json>)[key] = next;
      parent = next as Record<string, Json> | Json[];
    }
    if (change.op === 'splice') {
      const list = parent as Json[];
      if (change.start + change.remove > list.length)
        throw Error('Cannot apply a view change here.');
      list.splice(change.start, change.remove, ...change.items);
    } else {
      const key = path[last];
      if (Array.isArray(parent)) {
        if (typeof key !== 'number' || key >= parent.length)
          throw Error('Cannot apply a view change here.');
        if (change.op === 'del')
          throw Error('Cannot apply a view change here.');
        parent[key] = change.value;
      } else if (change.op === 'set') parent[key] = change.value;
      else delete parent[key];
    }
  }
  return root.value as T;
}
