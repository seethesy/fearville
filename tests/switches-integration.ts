// Remote switches through the compiled Worker: admin-only edits,
// kill confirmation, audit entries, the public subset, and server-side
// enforcement (paused new games, guest play, switched-off Rite puzzles).
// Isolated, ephemeral D1; fixtures are inserted directly.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Json, Reply } from './api.ts';
import { Miniflare } from 'miniflare';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
const root = path.resolve('dist/server');
const files = fs
  .readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.js'))
  .sort((a, b) => Number(b === 'index.js') - Number(a === 'index.js'));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fearville-switch-'));
const email = 'sybertechlabs@gmail.com';
const worker = new Miniflare({
  name: 'switches-test',
  modules: files.map((f) => ({
    type: 'ESModule',
    path: path.join(root, f),
    contents: fs.readFileSync(path.join(root, f), 'utf8'),
  })),
  modulesRoot: root,
  compatibilityDate: '2026-05-15',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'switch-tests' },
  d1Persist: directory,
  durableObjects: { GAME_TABLE: { className: 'GameTable', useSQLite: true } },
  durableObjectsPersist: directory,
  bindings: { ADMIN_EMAIL_ALLOWLIST: email },
});
let db: Awaited<ReturnType<Miniflare['getD1Database']>>;
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const tokens: Record<string, string> = {};
let requests = 0;
async function fixture(id: string, role = 'player') {
  const token = randomUUID();
  tokens[id] = token;
  await db
    .prepare(
      'INSERT INTO accounts(id,name,email,handle,created,role,google_email) VALUES (?,?,?,?,0,?,?)',
    )
    .bind(
      id,
      id,
      role === 'admin' ? email : id + '@example.invalid',
      id,
      role,
      role === 'admin' ? email : null,
    )
    .run();
  await db
    .prepare(
      'INSERT INTO account_sessions(hash,account,expires,provider,verified_email,issued) VALUES (?,?,?,?,?,?)',
    )
    .bind(digest(token), id, Date.now() + 3600000, 'google', email, Date.now())
    .run();
}
async function req<P extends string, B extends Body | undefined = undefined>(
  route: P,
  account?: string,
  body?: B,
  cookie?: string,
) {
  const response = await worker.dispatchFetch('http://localhost' + route, {
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': 'switch-test-' + ++requests,
      ...(account
        ? { 'X-Account-Authorization': 'Bearer ' + tokens[account] }
        : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body === undefined
      ? {}
      : { method: 'POST', body: JSON.stringify(body) }),
  });
  const data = (await response.json()) as Reply<P, B>['data'];
  return {
    status: response.status,
    cookie: response.headers.get('set-cookie')?.split(';')[0],
    ...data,
  };
}
const flip = (key: string, value: Json, extra = {}) =>
  req('/api/admin', 'admin', { action: 'switch', key, value, ...extra });

void test('Feature switches', async (t) => {
  const step = steps(t);
  try {
    await worker.ready;
    db = await worker.getD1Database('DB');
    for (const file of fs
      .readdirSync('drizzle')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      let sql = fs
        .readFileSync(path.join('drizzle', file), 'utf8')
        .replace(/--[^\n]*/g, '');
      const triggers: string[] = [];
      sql = sql.replace(/CREATE TRIGGER[\s\S]*?END;/gi, (s) => {
        triggers.push(s);
        return '';
      });
      for (const statement of [
        ...sql
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean),
        ...triggers,
      ])
        await db.prepare(statement).run();
    }
    await fixture('admin', 'admin');
    await fixture('alice');

    await step(
      'everything is on by default but the switches that start off',
      async () => {
        // Defaults: no banner, and everything on but the switches that start off.
        assert.deepEqual(
          (({ maintenance, off, builds }) => ({ maintenance, off, builds }))(
            await req('/api/flags'),
          ),
          {
            maintenance: null,
            off: [
              'rite.ritual',
              'puzzle.souls',
              'puzzle.seal',
              'puzzle.spell',
              'online.voice',
              'ai',
              'ai.rated',
              'ai.text',
              'ai.text.influence',
              'push',
            ],
            builds: {},
          },
        );
      },
    );

    await step('only the admin reads and edits switches', async () => {
      // Only the admin can read or edit switches.
      assert.equal(
        (await req('/api/admin?view=switches', 'alice')).status,
        403,
      );
      assert.equal((await flip('guests', 'off', {})).status, 200);
      assert.equal(
        (
          await req('/api/admin', 'alice', {
            action: 'switch',
            key: 'guests',
            value: 'on',
          })
        ).status,
        403,
      );
      const overview = await req('/api/admin?view=switches', 'admin');
      assert.equal(overview.status, 200);
      assert.deepEqual(
        overview.environments.map((e: Json) => e.name),
        ['local'],
      );
      assert.ok(overview.catalog.some((s: Json) => s.key === 'rite.board'));
      assert.equal(overview.environments[0].flags.switches.guests, 'off');
    });

    await step(
      'an unknown key, a wrong kill or another environment is refused',
      async () => {
        // Validation: unknown keys, kill on a non-killable switch, other environments.
        assert.equal((await flip('nope', 'off')).status, 400);
        assert.equal((await flip('signups', 'kill')).status, 400);
        assert.equal(
          (await flip('guests', 'on', { environment: 'production' })).status,
          400,
        );
      },
    );

    const lobby = await step(
      'guests cannot join while guest play is off',
      async () => {
        // Guest play off: an anonymous device can't join; a signed-in player can.
        const lobby = await req('/api/session', 'alice', {
          action: 'create',
          name: 'Alice',
        });
        assert.equal(lobby.status, 200, JSON.stringify(lobby));
        const guest = await req('/api/session', undefined, {
          action: 'join',
          code: lobby.code,
          name: 'Guest',
        });
        assert.equal(guest.status, 400);
        assert.match(guest.error, /Guest play is paused/);
        assert.equal((await flip('guests', 'on')).status, 200);
        assert.equal(
          (
            await req('/api/session', undefined, {
              action: 'join',
              code: lobby.code,
              name: 'Guest',
            })
          ).status,
          200,
        );
        return lobby;
      },
    );

    await step(
      'a new Night Rite gets the puzzles that are on, without the Ritual',
      async () => {
        const configure = async (config: Json) => {
          const game = await req(
            '/api/game',
            undefined,
            undefined,
            lobby.cookie,
          );
          return req(
            '/api/rite',
            undefined,
            { action: 'configureRite', version: game.version, config },
            lobby.cookie,
          );
        };
        const patterns = async () =>
          (await req('/api/rite', undefined, undefined, lobby.cookie)).rite
            .config.patterns;
        assert.equal((await configure({ enabled: true })).status, 200);
        assert.deepEqual(await patterns(), ['board', 'grid', 'lab']);
        const refused = await configure({
          enabled: true,
          patterns: ['board', 'ritual'],
        });
        assert.ok(refused.status >= 400, JSON.stringify(refused));
        assert.match(refused.error, /unavailable/);
        assert.equal((await flip('rite.ritual', 'on')).status, 200);
        assert.equal((await configure({ enabled: true })).status, 200);
        assert.deepEqual(await patterns(), ['board', 'grid', 'ritual', 'lab']);
        assert.equal((await configure({ enabled: false })).status, 200);
      },
    );
    await step('no table is made on a script that is off', async () => {
      const tables = () =>
        db.prepare('SELECT COUNT(*) AS n FROM sessions').first<{ n: number }>();
      assert.equal((await flip('script.holyMoonStars', 'off')).status, 200);
      const before = await tables();
      const refused = await req('/api/session', 'alice', {
        action: 'create',
        name: 'Alice',
        script: 'holyMoonStars',
      });
      assert.equal(refused.status, 400);
      assert.equal(
        refused.error,
        'Divine Celestials is unavailable right now. Choose another script.',
      );
      assert.deepEqual(await tables(), before);
      assert.equal((await flip('script.holyMoonStars', 'on')).status, 200);
    });

    await step('a table refuses a Night Rite puzzle that is off', async () => {
      // A switched-off Rite puzzle is refused by the table, whatever the client sends.
      assert.equal((await flip('rite.lab', 'off')).status, 200);
      assert.ok((await req('/api/flags')).off.includes('rite.lab'));
      const game = await req('/api/game', undefined, undefined, lobby.cookie);
      assert.equal(game.status, 200, JSON.stringify(game));
      const configure = await req(
        '/api/rite',
        undefined,
        {
          action: 'configureRite',
          version: game.version,
          config: {
            enabled: true,
            patterns: ['board', 'grid', 'ritual', 'lab'],
            opensNight: 2,
            threshold: 0.5,
            lockSeconds: 30,
            windowSeconds: 90,
            ritualFirstNight: 3,
            forgedPerEvil: 1,
            notifyCompletion: true,
          },
        },
        lobby.cookie,
      );
      assert.ok(configure.status >= 400, JSON.stringify(configure));
      assert.match(configure.error, /unavailable/);
    });

    await step(
      'killing a feature needs a confirmation from this session',
      async () => {
        // Kill needs a confirmation token bound to this admin session.
        const preview = await flip('rite', 'kill');
        assert.equal(preview.status, 200);
        assert.equal(preview.confirmationRequired, true);
        assert.ok(!(await req('/api/flags')).off.includes('rite'));
        assert.equal(
          (await flip('rite', 'kill', { confirmation: 'forged' })).status,
          400,
        );
        assert.equal(
          (await flip('rite', 'kill', { confirmation: preview.confirmation }))
            .status,
          200,
        );
        assert.ok((await req('/api/flags')).off.includes('rite'));
      },
    );

    await step(
      'with Online Play off no table goes online, and one that is stays so until its Storyteller switches',
      async () => {
        const create = (online: boolean) =>
          req('/api/session', 'alice', {
            action: 'create',
            name: 'Switcher',
            online,
          });
        const setOnline = async (cookie: string | undefined, online: boolean) =>
          req(
            '/api/game',
            undefined,
            {
              action: 'setOnline',
              online,
              version: (await req('/api/game', undefined, undefined, cookie))
                .version,
            },
            cookie,
          );
        const table = await create(true);
        assert.equal(table.status, 200, JSON.stringify(table));
        assert.equal((await flip('online', 'off')).status, 200);
        const refused = await create(true);
        assert.equal(refused.status, 400);
        assert.match(refused.error, /Online Play is unavailable/);
        assert.equal((await create(false)).status, 200);

        const { online } = await req(
          '/api/game',
          undefined,
          undefined,
          table.cookie,
        );
        assert.ok(online);
        const inPerson = await setOnline(table.cookie, false);
        assert.equal(inPerson.status, 200, JSON.stringify(inPerson));
        assert.equal(inPerson.game.online, null);
        const stays = await setOnline(table.cookie, true);
        assert.equal(stays.status, 400);
        assert.match(stays.error, /The table stays in person/);

        assert.equal((await flip('online', 'on')).status, 200);
        const again = await setOnline(table.cookie, true);
        assert.equal(again.status, 200, JSON.stringify(again));
        assert.equal(again.game.online?.transcript, online.transcript);
      },
    );

    await step('killing Online Play reaches a table in its lobby', async () => {
      // Killing Online Play reaches a table that is still in its lobby, where
      // no timer runs. One table learns of it when its Square is next read
      // (the switch was written past the console, so nothing told the table);
      // the other is told by the console and is asked nothing first.
      const squares: { cookie?: string; transcript: string }[] = [];
      for (const name of ['First', 'Second']) {
        const made = await req('/api/session', 'alice', {
          action: 'create',
          name,
          online: true,
        });
        assert.equal(made.status, 200, JSON.stringify(made));
        const view = await req('/api/game', undefined, undefined, made.cookie);
        assert.equal(view.online?.place, 'square', JSON.stringify(view));
        squares.push({
          cookie: made.cookie,
          transcript: view.online.transcript,
        });
      }
      const readSquare = (table: (typeof squares)[number]) =>
        req(
          `/api/table/square?channel=square&transcript=${table.transcript}`,
          undefined,
          undefined,
          table.cookie,
        );
      assert.equal((await readSquare(squares[0])).status, 200);
      await db
        .prepare(
          "INSERT INTO feature_flags(key,environment,value,updated_by,updated_at) VALUES ('online','local','\"kill\"','admin',0) ON CONFLICT DO UPDATE SET value=excluded.value",
        )
        .run();
      // Any console change drops the cached switches; this one tells no table.
      assert.equal((await flip('guests', 'on')).status, 200);
      const shut = await readSquare(squares[0]);
      assert.ok(shut.status >= 400, JSON.stringify(shut));
      const closed = await req(
        '/api/game',
        undefined,
        undefined,
        squares[0].cookie,
      );
      assert.equal(closed.online, null);
      assert.ok(
        closed.messages.some((m) => /Online Play was turned off/.test(m.text)),
      );
      const untold = await req(
        '/api/game',
        undefined,
        undefined,
        squares[1].cookie,
      );
      assert.equal(untold.online?.place, 'square');
      const killOnline = await flip('online', 'kill');
      assert.equal(killOnline.confirmationRequired, true);
      assert.equal(
        (
          await flip('online', 'kill', {
            confirmation: killOnline.confirmation,
          })
        ).status,
        200,
      );
      const told = await req(
        '/api/game',
        undefined,
        undefined,
        squares[1].cookie,
      );
      assert.equal(told.online, null);
      assert.ok(
        told.messages.some((m) => /Online Play was turned off/.test(m.text)),
      );
    });

    await step('no new table gets Online Play while it is killed', async () => {
      // No new table gets Online Play while the switch is killed.
      const refusedOnline = await req('/api/session', 'alice', {
        action: 'create',
        name: 'Third',
        online: true,
      });
      assert.equal(refusedOnline.status, 400, JSON.stringify(refusedOnline));
    });

    await step('maintenance pauses new games', async () => {
      // Maintenance banner with paused new games.
      assert.equal(
        (
          await flip('maintenance', {
            text: 'Upgrading tonight',
            severity: 'warning',
            newGamesDisabled: true,
          })
        ).status,
        200,
      );
      const banner = await req('/api/flags');
      assert.equal(banner.maintenance.text, 'Upgrading tonight');
      const paused = await req('/api/session', 'alice', {
        action: 'create',
        name: 'Alice',
      });
      assert.equal(paused.status, 400);
      assert.match(paused.error, /paused for maintenance/);
      assert.equal((await flip('maintenance', null)).status, 200);
      assert.equal((await req('/api/flags')).maintenance, null);
    });

    await step('the builds setting is saved', async () => {
      // Builds (used by version compatibility).
      assert.equal(
        (await flip('builds', { ios: { minimum: 3, recommended: 5 } })).status,
        200,
      );
      assert.equal((await req('/api/flags')).builds.ios.recommended, 5);
    });

    await step(
      'every change, refusal and confirmation is audited',
      async () => {
        // Every change, refusal and confirmation is in the audit log.
        const audit = (
          await db
            .prepare(
              "SELECT action,target,result FROM admin_audit WHERE action LIKE 'switch%' ORDER BY at",
            )
            .all()
        ).results;
        assert.ok(
          audit.some(
            (a) => a.target === 'local:guests' && a.result === 'success',
          ),
        );
        assert.ok(
          audit.some(
            (a) =>
              a.action === 'switch kill' &&
              a.result === 'confirmation required',
          ),
        );
        assert.ok(
          audit.some(
            (a) => a.action === 'switch kill' && a.result === 'success',
          ),
        );
        assert.ok(
          audit.some(
            (a) => a.target === 'local:signups' && a.result === 'error',
          ),
        );
        assert.ok(audit.some((a) => a.target === 'local:maintenance'));
      },
    );
  } finally {
    await worker.dispose();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
