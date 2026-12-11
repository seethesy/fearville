import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runtimeEnvironment,
  runtimeOrigin,
  environmentHeaders,
  stagingToolsAllowed,
} from '../lib/runtime/config.ts';
void test('staging callbacks never fall back to the production origin', () => {
  assert.equal(
    runtimeOrigin({ ENVIRONMENT: 'staging' }),
    'https://staging.fearville.app',
  );
  assert.throws(() =>
    runtimeOrigin({
      ENVIRONMENT: 'staging',
      APP_ORIGIN: 'https://fearville.app',
    }),
  );
  assert.equal(
    runtimeOrigin({ ENVIRONMENT: 'production' }),
    'https://fearville.app',
  );
  assert.equal(runtimeEnvironment({}), 'local');
});
void test('staging responses opt out of search indexing', () => {
  assert.match(environmentHeaders('staging')['X-Robots-Tag'] ?? '', /noindex/);
  assert.deepEqual(environmentHeaders('production'), {});
});
void test('staging tools fail closed without an explicit environment', () => {
  // FEAR-12: unset and unknown values still read as 'local' elsewhere, but
  // never enable /staging or /api/staging.
  assert.equal(stagingToolsAllowed({}), false);
  assert.equal(stagingToolsAllowed({ ENVIRONMENT: undefined }), false);
  assert.equal(stagingToolsAllowed({ ENVIRONMENT: '' }), false);
  assert.equal(stagingToolsAllowed({ ENVIRONMENT: 'Staging' }), false);
  assert.equal(stagingToolsAllowed({ ENVIRONMENT: 'preview' }), false);
  assert.equal(runtimeEnvironment({ ENVIRONMENT: 'preview' }), 'local');
  assert.equal(stagingToolsAllowed({ ENVIRONMENT: 'local' }), true);
  assert.equal(runtimeEnvironment({ ENVIRONMENT: 'local' }), 'local');
  assert.equal(stagingToolsAllowed({ ENVIRONMENT: 'staging' }), true);
  assert.equal(runtimeEnvironment({ ENVIRONMENT: 'staging' }), 'staging');
  assert.equal(stagingToolsAllowed({ ENVIRONMENT: 'production' }), false);
  assert.equal(runtimeEnvironment({ ENVIRONMENT: 'production' }), 'production');
});
