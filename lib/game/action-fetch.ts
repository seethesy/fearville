/** Posts a table action over HTTP with a request id and compact recaps. */
export async function tableActionFetch(input: string, init: RequestInit) {
  if (typeof init.body !== 'string') return fetch(input, init);
  const command = JSON.parse(init.body);
  const requestId =
    typeof command.requestId === 'string'
      ? command.requestId
      : crypto.randomUUID();
  return fetch(input, {
    ...init,
    body: JSON.stringify({ ...command, requestId, compactRecaps: true }),
  });
}
