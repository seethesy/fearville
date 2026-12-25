// Where a page's crash reports go. The Worker writes it into every document
// (app/layout.tsx) and the browser reads it back (./client.ts). None of it is
// secret: a DSN can only send reports.
import { BUILD_ID } from '../runtime/build.ts';
import { runtimeEnvironment } from '../runtime/config.ts';

export type CrashConfig = { dsn: string; environment: string; release: string };

/** The name of the `<meta>` that carries the configuration. */
export const CRASH_CONFIG_META = 'fearville-crash-reports';

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined;

/**
 * The configuration for the Worker's `values`, or null where `SENTRY_BROWSER_DSN`
 * is unset (local, CI and tests): such a page sends nothing.
 * `SENTRY_RELEASE` is the deployed commit, the release its source maps are
 * uploaded under.
 */
export function crashConfig(
  values: Record<string, unknown>,
): CrashConfig | null {
  const dsn = text(values.SENTRY_BROWSER_DSN);
  if (!dsn) return null;
  return {
    dsn,
    environment: text(values.SENTRY_ENVIRONMENT) ?? runtimeEnvironment(values),
    release: text(values.SENTRY_RELEASE) ?? BUILD_ID,
  };
}

/** Reads the `<meta>` content back; null for anything that is not one. */
export function parseCrashConfig(
  content: string | null | undefined,
): CrashConfig | null {
  try {
    const value = JSON.parse(content ?? '') as Record<string, unknown> | null;
    const dsn = text(value?.dsn);
    const environment = text(value?.environment);
    const release = text(value?.release);
    return dsn && environment && release ? { dsn, environment, release } : null;
  } catch {
    return null;
  }
}
