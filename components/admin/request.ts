/** Post one admin action and read its answer; a refusal throws its words. */
export async function adminRequest(body: Record<string, unknown>) {
  const r = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await r.json()) as {
    error?: string;
    output?: unknown;
    confirmationRequired?: boolean;
    confirmation?: string;
  };
  if (!r.ok) throw Error(data.error ?? 'Could not save.');
  return data;
}
