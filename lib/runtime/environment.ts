import { env } from 'cloudflare:workers';
import { runtimeEnvironment, stagingToolsAllowed } from './config';
export function currentEnvironment() {
  return runtimeEnvironment(env as unknown as Record<string, unknown>);
}
export function stagingToolsEnabled() {
  return stagingToolsAllowed(env as unknown as Record<string, unknown>);
}
