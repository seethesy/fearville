// A one-tap Storyteller control shows its pending state
// at once and keeps it until the ack; a rejected ack clears it and shows the
// server's error. The test sits between the page and the table socket so it
// can hold an action's frame (a slow round trip) or answer it with a
// rejection, without changing the server.
import { expect, test, type WebSocketRoute } from '@playwright/test';
import { controlTime, openFixture, passTime, skipTutorials } from './support';

type Mode = 'pass' | 'hold' | 'reject';

test('a one-tap action shows Sending… until its ack, and a rejection shows the error', async ({
  page,
}) => {
  await controlTime(page);
  await skipTutorials(page);
  let mode: Mode = 'pass';
  const held: { release?: () => void } = {};
  await page.routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        id?: string;
        command?: { action?: string };
      };
      if (frame.type === 'action' && frame.command?.action === 'advance') {
        if (mode === 'hold') {
          held.release = () => server.send(message);
          return;
        }
        if (mode === 'reject') {
          ws.send(
            JSON.stringify({
              type: 'ack',
              id: frame.id,
              ok: false,
              status: 400,
              error: 'Simulated rejection.',
            }),
          );
          return;
        }
      }
      server.send(message);
    });
  });

  // Sandbox Discovery: the day card's next action, which advances the
  // phase, is a one-tap control.
  await openFixture(page, 'discovery');
  const title = page.getByRole('heading', { level: 1 });
  const advance = page
    .locator('section.next-action')
    .getByRole('button')
    .first();
  await expect(advance).toHaveAccessibleName('Start discussion');
  await expect(advance).toBeEnabled();
  const before = (await title.textContent()) ?? '';

  // Pressed and Sending… immediately, still there while the ack waits.
  mode = 'hold';
  await advance.click();
  const sending = page.getByRole('button', { name: 'Sending…' });
  await expect(sending).toBeVisible();
  await expect(sending).toHaveAttribute('aria-busy', 'true');
  await expect(sending).toHaveClass(/action-pending/);
  await passTime(page, 1_000);
  await expect(sending).toBeVisible();
  await expect(title).toHaveText(before);
  expect(held.release, 'the advance frame was not held').toBeDefined();
  mode = 'pass';
  held.release!();
  await expect(title).not.toHaveText(before);
  await expect(sending).toHaveCount(0);

  // A rejected ack clears the pending state and shows the error.
  const after = (await title.textContent()) ?? '';
  await expect(advance).toBeEnabled();
  mode = 'reject';
  await advance.click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Simulated rejection.' }),
  ).toBeVisible();
  await expect(sending).toHaveCount(0);
  await expect(advance).toBeEnabled();
  await expect(title).toHaveText(after);
});
