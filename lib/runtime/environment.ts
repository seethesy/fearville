import { env } from 'cloudflare:workers';
import { crashConfig } from '../crash-reports/config';
import { runtimeEnvironment, stagingToolsAllowed } from './config';
export function currentEnvironment() {
  return runtimeEnvironment(env as unknown as Record<string, unknown>);
}
export function stagingToolsEnabled() {
  return stagingToolsAllowed(env as unknown as Record<string, unknown>);
}
/** Where this environment's pages send crash reports, or null for nowhere. */
export function pageCrashConfig() {
  return crashConfig(env as unknown as Record<string, unknown>);
}
