export type RuntimeEnvironment = 'local' | 'staging' | 'production';
export function runtimeEnvironment(
  values: Record<string, unknown>,
): RuntimeEnvironment {
  return values.ENVIRONMENT === 'staging'
    ? 'staging'
    : values.ENVIRONMENT === 'production'
      ? 'production'
      : 'local';
}
// FEAR-12: the staging tools (/staging, /api/staging) need an explicit
// `staging` or `local` ENVIRONMENT. A missing or unknown value fails closed,
// even though runtimeEnvironment() still reports it as 'local'.
export function stagingToolsAllowed(values: Record<string, unknown>) {
  return values.ENVIRONMENT === 'staging' || values.ENVIRONMENT === 'local';
}
export function runtimeOrigin(values: Record<string, unknown>) {
  const environment = runtimeEnvironment(values);
  const expected =
    environment === 'staging'
      ? 'https://staging.fearville.app'
      : 'https://fearville.app';
  if (!values.APP_ORIGIN) return expected;
  if (values.APP_ORIGIN !== expected)
    throw Error('APP_ORIGIN does not match the configured environment.');
  return expected;
}
// FEAR-13: baseline security headers. No script or style CSP: the React
// Server Components runtime injects inline scripts. The iOS shell loads the
// site top-level and signs in through ASWebAuthenticationSession, so the frame
// restriction does not affect it.
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
};
/** Headers worker.ts adds to every non-upgrade response, unless already set. */
export function environmentHeaders(
  environment: RuntimeEnvironment,
): Record<string, string> {
  return {
    ...securityHeaders,
    ...(environment === 'local'
      ? {}
      : { 'Strict-Transport-Security': 'max-age=31536000' }),
    ...(environment === 'staging'
      ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
      : {}),
  };
}
