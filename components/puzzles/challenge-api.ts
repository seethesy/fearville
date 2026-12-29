import { load, type PublicAccount } from '@/components/social/api';

/** How long a word to the server may take before it counts as lost. */
const PATIENCE_MS = 15_000;
const NO_ANSWER = 'No answer. Check your connection and try again.';

/** Changes a challenge. Rejects with what to tell the player. */
export async function act(body: Record<string, unknown>) {
  const response = await fetch('/api/puzzles/attempts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(PATIENCE_MS),
  }).catch(() => {
    throw Error(NO_ANSWER);
  });
  if (response.ok) return;
  const { error } = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  throw Error(error || NO_ANSWER);
}

export type Rival = PublicAccount & { challenged: boolean };

/** The player's friends, and who has been challenged on this result's board. */
export async function readRivals(attempt: string): Promise<Rival[]> {
  const [{ friends }, { challenged }] = await Promise.all([
    load<{ friends: PublicAccount[] }>('/api/social'),
    load<{ challenged: string[] }>(
      `/api/puzzles/attempts?challenged=${encodeURIComponent(attempt)}`,
    ),
  ]);
  return friends.map((friend) => ({
    ...friend,
    challenged: challenged.includes(friend.id),
  }));
}
