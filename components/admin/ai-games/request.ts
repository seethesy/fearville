/** A refusal by the server. Its words are for the admin. */
export class Refused extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'Refused';
    this.code = code;
  }
}
/** Asks the AI games' address, or posts `body` to it. */
export async function ask<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(
    '/api/admin/ai-games' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  );
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok)
    throw new Refused(data.error ?? 'Server error. Try again.', data.code);
  return data;
}
/** What to tell the admin when a request came to nothing. */
export const reason = (e: unknown) =>
  e instanceof Refused
    ? e.message
    : 'The server could not be reached. Try again.';
