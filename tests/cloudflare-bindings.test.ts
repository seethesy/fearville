import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBindings } from '../scripts/cloudflare-bindings.mjs';

const config = () => ({
  env: {
    staging: {
      d1_databases: [
        {
          binding: 'DB',
          database_name: 'fearville-staging',
          database_id: 'old-s',
        },
      ],
    },
    production: {
      d1_databases: [
        { binding: 'DB', database_name: 'fearville', database_id: 'old-p' },
        {
          binding: 'STAGING_DB',
          database_name: 'fearville-staging',
          database_id: 'old-s',
        },
      ],
    },
  },
});
const databases = [
  { name: 'fearville', uuid: 'p-1' },
  { name: 'fearville-staging', uuid: 's-1' },
  { name: 'fearville-staging-2', uuid: 's-2' },
  { name: 'fearville-2', uuid: 'p-2' },
];
const stagingDb = (c: ReturnType<typeof config>) =>
  c.env.production.d1_databases[1];

void test('configuring production alone points STAGING_DB at D1_STAGING_DATABASE_NAME', () => {
  const c = resolveBindings(config(), databases, ['production'], {
    D1_STAGING_DATABASE_NAME: 'fearville-staging-2',
    D1_PRODUCTION_DATABASE_NAME: 'fearville-2',
  });
  assert.deepEqual(c.env.production.d1_databases[0], {
    binding: 'DB',
    database_name: 'fearville-2',
    database_id: 'p-2',
  });
  assert.deepEqual(stagingDb(c), {
    binding: 'STAGING_DB',
    database_name: 'fearville-staging-2',
    database_id: 's-2',
  });
});

void test('without overrides both environments resolve by their configured names', () => {
  const c = resolveBindings(config(), databases, ['staging', 'production'], {});
  assert.equal(c.env.staging.d1_databases[0].database_id, 's-1');
  assert.equal(c.env.production.d1_databases[0].database_id, 'p-1');
  assert.equal(stagingDb(c).database_id, 's-1');
});

void test('a staging override that Cloudflare does not list fails, a missing default keeps the config', () => {
  assert.throws(
    () =>
      resolveBindings(config(), databases, ['production'], {
        D1_STAGING_DATABASE_NAME: 'nope',
      }),
    /Expected one nope database/,
  );
  const c = resolveBindings(
    config(),
    [{ name: 'fearville', uuid: 'p-1' }],
    ['production'],
    {},
  );
  assert.equal(stagingDb(c).database_id, 'old-s');
});
