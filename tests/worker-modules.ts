// Lets a unit test import modules written for the Worker: Node resolves `@/`,
// paths without an extension and `cloudflare:workers`, as the build does.
// Import it first and the module under test with `await import()`.
// `workerEnvironment` holds the bindings: set `DB` to use a database.
// `workerBackground` holds what the module left running after its answer.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const RUNTIME = 'data:text/javascript,';
export const workerEnvironment: Record<string, unknown> = {};
export const workerBackground: Promise<unknown>[] = [];
Object.assign(globalThis, { workerEnvironment, workerBackground });

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers')
      return {
        url:
          RUNTIME +
          encodeURIComponent(
            'export const env = globalThis.workerEnvironment;' +
              'export const waitUntil = (p) => globalThis.workerBackground.push(p);' +
              'export class DurableObject {' +
              'constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
          ),
        shortCircuit: true,
      };
    const url = specifier.startsWith('@/')
      ? new URL(specifier.slice(2), ROOT)
      : specifier.startsWith('.') && context.parentURL?.startsWith('file:')
        ? new URL(specifier, context.parentURL)
        : null;
    if (!url) return next(specifier, context);
    const path = fileURLToPath(url);
    const file = [path, path + '.ts', path + '/index.ts'].find(
      (p) => existsSync(p) && /\.\w+$/.test(p),
    );
    return next(file ? pathToFileURL(file).href : specifier, context);
  },
});
