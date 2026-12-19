import { UI_TEXT } from './registry.ts';

export type PublishedText = Record<string, { value: string; version: number }>;

/** How long one isolate serves the published text before reading it again. */
export const PUBLISHED_TEXT_MS = 30_000;

let cache: { at: number; text: PublishedText } | undefined;

/**
 * The newest published value of every UI text that has one. Every page
 * load asks for this, so an isolate keeps the answer for
 * `PUBLISHED_TEXT_MS`. A text change made through this isolate drops it at
 * once (`dropPublishedText`); another isolate serves the change within that
 * time.
 */
export async function publishedText(
  db: D1Database,
  now = Date.now(),
): Promise<PublishedText> {
  if (cache && now - cache.at < PUBLISHED_TEXT_MS) return cache.text;
  const rows = await db
    .prepare(
      'SELECT key,value,id FROM ui_text_versions WHERE id IN (SELECT MAX(id) FROM ui_text_versions GROUP BY key)',
    )
    .all<{ key: string; value: string; id: number }>();
  const text = Object.fromEntries(
    rows.results
      .filter((r) => Object.hasOwn(UI_TEXT, r.key))
      .map((r) => [r.key, { value: r.value, version: r.id }]),
  );
  cache = { at: now, text };
  return text;
}

/** Forget the kept answer, after a text was published, reverted or reset. */
export function dropPublishedText() {
  cache = undefined;
}
