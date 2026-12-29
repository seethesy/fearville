// What the pages outside a table ask of a table by its code.
import type { TableFacts, TablePreview } from './game/preview';

export type { TablePreview };

/** The table this device is seated at, from `GET /api/session`. */
export type SeatedTable = TableFacts & {
  code: string;
  host: boolean;
  observer?: boolean;
  name: string;
  hostName: string;
  hostAvatar: string;
  hostBackdrop?: string;
  phase: string;
  day: number;
  night: number;
};

export const NO_CONNECTION =
  'The connection was lost. Check your internet and try again.';

/** Ask one of the app's routes; every failure is words for the person. */
export async function ask<T>(
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  let response: Response;
  let data: T & { error?: string };
  try {
    response = await fetch(
      path,
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : { cache: 'no-store' },
    );
    data = (await response.json()) as typeof data;
  } catch {
    throw Error(NO_CONNECTION);
  }
  if (!response.ok) throw Error(data.error || NO_CONNECTION);
  return data;
}

export const previewTable = (code: string) =>
  ask<TablePreview>('/api/session/preview?code=' + encodeURIComponent(code));

/** Join, create and the like; the answer sets this device's seat. */
export const sessionAction = (body: Record<string, unknown>) =>
  ask<{ code: string }>('/api/session', body);

/** Whose table it is, as a title. */
export const tableTitle = (hostName: string) => `${hostName}’s table`;
