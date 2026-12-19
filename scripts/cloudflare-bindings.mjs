// Points the Wrangler config's D1 bindings at the databases Cloudflare
// reports, by name. Pure, so unit tests can run it without credentials.

/** The database name an environment should use: its env override, else the config's. */
export function wantedName(config, name, env) {
  return (
    env[`D1_${name.toUpperCase()}_DATABASE_NAME`] ||
    config.env[name].d1_databases[0].database_name
  );
}

function find(databases, name) {
  const matches = databases.filter((database) => database.name === name);
  if (matches.length !== 1)
    throw new Error(
      `Expected one ${name} database. Provision it in Cloudflare first; this script is read-only.`,
    );
  return matches[0];
}

/**
 * Resolves the main DB binding of each named environment, then production's
 * STAGING_DB (remote switches only) to staging's database, so it follows
 * D1_STAGING_DATABASE_NAME even when only production is configured.
 * Mutates and returns `config`.
 * @param {any} config parsed wrangler.jsonc
 * @param {{ name: string; uuid: string }[]} databases Cloudflare's D1 list
 * @param {string[]} names environments to resolve
 * @param {Record<string, string | undefined>} env
 */
export function resolveBindings(config, databases, names, env) {
  for (const name of names) {
    const binding = config.env[name].d1_databases[0];
    const database = find(databases, wantedName(config, name, env));
    binding.database_name = database.name;
    binding.database_id = database.uuid;
  }
  const staging = config.env.staging.d1_databases[0];
  const stagingName = wantedName(config, 'staging', env);
  // An explicit staging name must exist; otherwise fall back to the
  // config's staging binding when Cloudflare doesn't list it.
  const database =
    env.D1_STAGING_DATABASE_NAME ||
    databases.some((item) => item.name === stagingName)
      ? find(databases, stagingName)
      : { name: staging.database_name, uuid: staging.database_id };
  for (const binding of config.env.production.d1_databases)
    if (binding.binding === 'STAGING_DB') {
      binding.database_name = database.name;
      binding.database_id = database.uuid;
    }
  return config;
}
