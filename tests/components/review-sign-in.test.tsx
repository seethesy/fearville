import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountPanel } from '@/components/account-panel';

const signedOut = {
  account: null,
  providers: { google: true, apple: true },
  connections: [],
  seats: [],
  pending: { requests: 0, invites: 0 },
};
const reviewer = {
  ...signedOut,
  account: {
    id: 'review-signin',
    name: 'App Reviewer',
    email: '',
    handle: 'app_reviewer',
    handleChangedAt: null,
  },
};
function server(reviewSignIn: boolean) {
  let signedIn = false;
  const sent: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, init) => {
    if (url === '/api/accounts')
      return Response.json(
        signedIn ? reviewer : { ...signedOut, reviewSignIn },
      );
    if (url !== '/api/accounts/review') return Response.json({});
    const body = JSON.parse(init?.body as string) as { password: string };
    sent.push(body);
    signedIn = body.password === 'the right password';
    return signedIn
      ? Response.json({ ok: true })
      : Response.json(
          { error: 'Incorrect username or password.' },
          { status: 401 },
        );
  });
  return sent;
}
const form = page.getByText('App Review sign-in');

test('the App Review form says why it failed, then shows the signed-in account', async () => {
  const sent = server(true);
  await render(<AccountPanel />);
  await form.click();
  await page.getByLabelText('Username').fill('app-review');
  await page.getByLabelText('Password').fill('wrong');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('Incorrect username or password.');
  await page.getByLabelText('Password').fill('the right password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect.element(page.getByText('Signed in as')).toBeVisible();
  expect(sent.at(-1)).toEqual({
    username: 'app-review',
    password: 'the right password',
  });
});

test('without it on the server, no one is offered the form', async () => {
  server(false);
  await render(<AccountPanel />);
  await expect
    .element(page.getByRole('button', { name: 'Continue with Google' }))
    .toBeEnabled();
  await expect.element(form).not.toBeInTheDocument();
});
