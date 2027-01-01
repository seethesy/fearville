// App Review sign-in: Apple's reviewer needs a username and password, and
// accounts have only Google and Apple. Staging only, and off unless both
// Worker secrets are set. Never on in production or a local run.
import { runtimeEnvironment } from '../runtime/config.ts';

export const REVIEW_ACCOUNT = 'review-signin';
const REVIEW_HANDLE = 'app_reviewer';
const USERNAME_MIN = 3;
const PASSWORD_MIN = 16;
const LONGEST = 200;

export type ReviewLoginConfig = { username: string; password: string };

const secret = (values: Record<string, unknown>, key: string) => {
  const value = values[key];
  return typeof value === 'string' ? value.trim() : '';
};

/** The configured reviewer credentials, or null when the sign-in is off. */
export function reviewLoginConfig(
  values: Record<string, unknown>,
): ReviewLoginConfig | null {
  if (runtimeEnvironment(values) !== 'staging') return null;
  const username = secret(values, 'REVIEW_LOGIN_USERNAME');
  const password = secret(values, 'REVIEW_LOGIN_PASSWORD');
  return username.length >= USERNAME_MIN && password.length >= PASSWORD_MIN
    ? { username, password }
    : null;
}

/** Compares digests, so the time taken tells nothing about what matched. */
async function same(given: string, expected: string) {
  const [a, b] = await Promise.all(
    [given, expected].map(async (text) =>
      crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
    ),
  );
  const x = new Uint8Array(a),
    y = new Uint8Array(b);
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

/** Whether what was sent is exactly the configured username and password. */
export async function reviewCredentialsMatch(
  config: ReviewLoginConfig,
  username: unknown,
  password: unknown,
) {
  if (typeof username !== 'string' || typeof password !== 'string')
    return false;
  if (username.length > LONGEST || password.length > LONGEST) return false;
  // Both are compared every time: a wrong username takes as long as a wrong
  // password.
  const [user, pass] = await Promise.all([
    same(username, config.username),
    same(password, config.password),
  ]);
  return user && pass;
}

/**
 * The reviewer's synthetic player account. Running it again changes nothing,
 * and brings the account back after a reviewer deleted it. Its `.invalid`
 * address can never match the admin allowlist.
 */
export function reviewAccountStatements(now: number) {
  return [
    `INSERT INTO accounts(id,name,email,handle,created) VALUES ('${REVIEW_ACCOUNT}','App Reviewer','${REVIEW_ACCOUNT}@example.invalid','${REVIEW_HANDLE}',${now}) ON CONFLICT(id) DO NOTHING;`,
    `INSERT INTO account_profiles(account,lobby_name) VALUES ('${REVIEW_ACCOUNT}','App Reviewer') ON CONFLICT(account) DO NOTHING;`,
    `INSERT INTO account_settings(account) VALUES ('${REVIEW_ACCOUNT}') ON CONFLICT(account) DO NOTHING;`,
  ];
}
