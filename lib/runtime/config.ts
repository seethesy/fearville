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
export function environmentHeaders(environment: RuntimeEnvironment) {
  return environment === 'staging'
    ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
    : {};
}
