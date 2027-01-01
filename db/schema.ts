import { sql } from 'drizzle-orm';
// Trust tables use SQL triggers in 0014_trust_ledger.sql for atomic balances.
import {
  sqliteTable,
  check,
  text,
  integer,
  real,
  index,
  uniqueIndex,
  unique,
  primaryKey,
  foreignKey,
} from 'drizzle-orm/sqlite-core';
export const sessions = sqliteTable('sessions', {
  code: text('code').primaryKey(),
  state: text('state').notNull(),
  version: integer('version').notNull().default(0),
  created: integer('created').notNull(),
  // Unique id of the save that produced this row; statements batched with a
  // save run only if that exact save applied.
  writeId: text('write_id'),
});
// Chat, log, notebooks, Night Rite vigils and recaps are stored apart from
// sessions.state so each action rewrites only what it changed and no stored
// value nears Durable Object storage's 2 MB cap. See lib/game/parts.ts.
export const sessionParts = sqliteTable(
  'session_parts',
  {
    code: text('code')
      .notNull()
      .references(() => sessions.code, { onDelete: 'cascade' }),
    part: text('part').notNull(),
    state: text('state').notNull(),
    rev: integer('rev').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.code, t.part] })],
);
// Decision snapshots are read only when the Storyteller rewinds. Keeping them
// out of the live table avoids copying every past decision on each move/poll.
export const sessionSnapshots = sqliteTable(
  'session_snapshots',
  {
    code: text('code')
      .notNull()
      .references(() => sessions.code, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    state: text('state').notNull(),
  },
  (t) => [primaryKey({ columns: [t.code, t.id] })],
);
export const members = sqliteTable(
  'members',
  {
    tokenHash: text('token_hash').primaryKey(),
    code: text('code')
      .notNull()
      .references(() => sessions.code, { onDelete: 'cascade' }),
    player: text('player').notNull(),
    host: integer('host').notNull(),
    expires: integer('expires').notNull(),
  },
  (t) => [index('idx_members_code').on(t.code)],
);
// Member credentials of lobbies the Storyteller closed and of tables everyone
// had left, and the codes of the latter, kept until they would have expired so
// the table can say why it is gone. How a row is keyed: lib/game/closures.ts.
export const lobbyClosures = sqliteTable(
  'lobby_closures',
  {
    tokenHash: text('token_hash').primaryKey(),
    closed: integer('closed').notNull(),
    expires: integer('expires').notNull(),
  },
  (t) => [index('idx_lobby_closures_expires').on(t.expires)],
);
export const rateLimits = sqliteTable(
  'rate_limits',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    expires: integer('expires').notNull(),
  },
  (t) => [index('idx_rate_limits_expires').on(t.expires)],
);
export const puzzleGenerationVersions = sqliteTable(
  'puzzle_generation_versions',
  {
    revision: integer('revision').primaryKey(),
    settings: text('settings').notNull(),
    created: integer('created').notNull(),
  },
  (t) => [check('puzzle_generation_revision', sql`${t.revision} > 0`)],
);

// Provider identities are keyed by issuer/subject, never by matching email.
export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    created: integer('created').notNull(),
    // Public, unique, lowercase handle chosen by the player. Null until set.
    handle: text('handle'),
    handleChangedAt: integer('handle_changed_at'),
    role: text('role').notNull().default('player'),
    googleEmail: text('google_email'),
    banned: text('banned'),
    mutedUntil: integer('muted_until'),
    adminRevision: integer('admin_revision').notNull().default(0),
  },
  (t) => [uniqueIndex('idx_accounts_handle').on(t.handle)],
);
export const wallets = sqliteTable('wallets', {
  id: text('id').primaryKey(),
  account: text('account')
    .unique()
    .references(() => accounts.id, { onDelete: 'set null' }),
  balance: integer('balance').notNull().default(0),
});
export const trustLedger = sqliteTable(
  'trust_ledger',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    wallet: text('wallet')
      .notNull()
      .references(() => wallets.id),
    amount: integer('amount').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    kind: text('kind').notNull(),
    origin: text('origin').notNull(),
    source: text('source').notNull(),
    reason: text('reason').notNull(),
    metadata: text('metadata').notNull().default('{}'),
    idempotencyKey: text('idempotency_key').notNull(),
    created: integer('created').notNull(),
  },
  (t) => [
    uniqueIndex('idx_trust_ledger_key').on(t.wallet, t.idempotencyKey),
    index('idx_trust_ledger_wallet').on(t.wallet, t.id),
  ],
);
export const cosmetics = sqliteTable(
  'cosmetics',
  {
    id: text('id').primaryKey(),
    category: text('category').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    price: integer('price').notNull(),
    tier: text('tier').notNull().default('standard'),
    preview: text('preview').notNull(),
    available: integer('available').notNull().default(1),
    starts: integer('starts'),
    ends: integer('ends'),
    sortOrder: integer('sort_order').notNull().default(0),
    isDefault: integer('is_default').notNull().default(0),
    created: integer('created').notNull(),
    updated: integer('updated').notNull(),
  },
  // What an equipped cosmetic's category is checked against.
  (t) => [unique().on(t.id, t.category)],
);
export const ownedCosmetics = sqliteTable(
  'owned_cosmetics',
  {
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    cosmetic: text('cosmetic')
      .notNull()
      .references(() => cosmetics.id),
    acquired: integer('acquired').notNull(),
    method: text('method').notNull(),
  },
  (t) => [primaryKey({ columns: [t.account, t.cosmetic] })],
);
export const equippedCosmetics = sqliteTable(
  'equipped_cosmetics',
  {
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    cosmetic: text('cosmetic'),
  },
  (t) => [
    primaryKey({ columns: [t.account, t.category] }),
    // Only a cosmetic of the slot's own category can be equipped in it.
    foreignKey({
      columns: [t.cosmetic, t.category],
      foreignColumns: [cosmetics.id, cosmetics.category],
    }),
  ],
);
export const identities = sqliteTable(
  'identities',
  {
    id: text('id').primaryKey(),
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    // Apple only, encrypted: what deleting the account revokes. One is from the
    // web sign-in, the other from the iPhone app, a client of its own.
    refreshToken: text('refresh_token'),
    appRefreshToken: text('app_refresh_token'),
  },
  (t) => [index('idx_identities_account').on(t.account)],
);
export const accountSessions = sqliteTable(
  'account_sessions',
  {
    hash: text('hash').primaryKey(),
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    expires: integer('expires').notNull(),
    provider: text('provider'),
    verifiedEmail: text('verified_email'),
    issued: integer('issued').notNull().default(0),
  },
  (t) => [
    index('idx_account_sessions_account').on(t.account),
    index('idx_account_sessions_expires').on(t.expires),
  ],
);
/** The iPhones a notification may be sent to. A row belongs to the sign-in that
 * registered it, so signing out, a ban or deleting the account removes it.
 * `environment` is the one of Apple's two push servers that took the token. */
export const pushDevices = sqliteTable(
  'push_devices',
  {
    token: text('token').primaryKey(),
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    session: text('session')
      .notNull()
      .references(() => accountSessions.hash, { onDelete: 'cascade' }),
    environment: text('environment'),
    updated: integer('updated').notNull(),
  },
  (t) => [
    index('idx_push_devices_account').on(t.account),
    index('idx_push_devices_session').on(t.session),
  ],
);
export const accountSeats = sqliteTable(
  'account_seats',
  {
    id: text('id').primaryKey(),
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    code: text('code')
      .notNull()
      .references(() => sessions.code, { onDelete: 'cascade' }),
    player: text('player').notNull(),
    host: integer('host').notNull(),
  },
  (t) => [
    index('idx_account_seats_account').on(t.account),
    // A table reads its seats by code and player.
    index('idx_account_seats_code_player').on(t.code, t.player),
  ],
);
export const oauthFlows = sqliteTable(
  'oauth_flows',
  {
    hash: text('hash').primaryKey(),
    provider: text('provider').notNull(),
    verifier: text('verifier').notNull(),
    nonce: text('nonce').notNull(),
    browser: text('browser'),
    account: text('account'),
    member: text('member'),
    nativeChallenge: text('native_challenge'),
    launched: integer('launched').notNull().default(0),
    expires: integer('expires').notNull(),
  },
  (t) => [index('idx_oauth_flows_expires').on(t.expires)],
);
export const nativeCodes = sqliteTable(
  'native_codes',
  {
    hash: text('hash').primaryKey(),
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    challenge: text('challenge').notNull(),
    expires: integer('expires').notNull(),
    provider: text('provider'),
    verifiedEmail: text('verified_email'),
  },
  (t) => [index('idx_native_codes_expires').on(t.expires)],
);

// ---------------------------------------------------------------------------
// Social system: friendships, session invitations, game records, and ratings.
// Game records are intentionally NOT foreign-keyed to `sessions`: a player's
// history must outlive the session row, and session codes may be reused later.
// Stats are always derived by aggregation from these rows, never by counters.
// ---------------------------------------------------------------------------

// One row per (requester, addressee). The application guarantees that at most
// one row exists per unordered pair, except that a block may coexist with
// nothing else. status: pending | accepted | blocked
export const friendships = sqliteTable(
  'friendships',
  {
    requester: text('requester')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    addressee: text('addressee')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    created: integer('created').notNull(),
    updated: integer('updated').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.requester, t.addressee] }),
    index('idx_friendships_addressee').on(t.addressee),
  ],
);

// status: pending | accepted | declined | revoked
export const sessionInvites = sqliteTable(
  'session_invites',
  {
    id: text('id').primaryKey(),
    code: text('code')
      .notNull()
      .references(() => sessions.code, { onDelete: 'cascade' }),
    sender: text('sender')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    recipient: text('recipient')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    created: integer('created').notNull(),
    expires: integer('expires').notNull(),
  },
  (t) => [
    uniqueIndex('idx_session_invites_pair').on(t.code, t.recipient),
    index('idx_session_invites_recipient').on(t.recipient),
  ],
);

// One row per finished game. id = code + ':' + session.created so that
// recording is idempotent and a reused session code never collides.
export const games = sqliteTable(
  'games',
  {
    id: text('id').primaryKey(),
    script: text('script').notNull().default('unknown'),
    ranked: integer('ranked').notNull().default(0),
    hostXp: integer('host_xp').notNull().default(0),
    recap: text('recap'),
    code: text('code').notNull(),
    hostAccount: text('host_account').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    hostName: text('host_name').notNull(),
    winner: text('winner').notNull(), // good | evil | jester
    reason: text('reason').notNull(), // the Storyteller-facing label
    players: integer('players').notNull(),
    days: integer('days').notNull(),
    nights: integer('nights').notNull(),
    started: integer('started').notNull(),
    ended: integer('ended').notNull(),
  },
  (t) => [
    index('idx_games_host').on(t.hostAccount),
    index('idx_games_ended').on(t.ended),
    index('idx_games_code').on(t.code),
  ],
);

// One row per seat in a finished game. `account` is filled when the seat is
// linked to an account, at game end or later when the seat is attached.
export const gamePlayers = sqliteTable(
  'game_players',
  {
    game: text('game')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    player: text('player').notNull(),
    roleType: text('role_type').notNull().default('unknown'),
    baseXp: integer('base_xp').notNull().default(0),
    mvpXp: real('mvp_xp').notNull().default(0),
    mvpVotes: integer('mvp_votes').notNull().default(0),
    ratingBefore: integer('rating_before'),
    opponentRating: real('opponent_rating'),
    teamRating: real('team_rating'),
    eloDelta: integer('elo_delta').notNull().default(0),
    account: text('account').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    role: text('role').notNull(),
    team: text('team').notNull(), // good | evil | neutral (final alignment; Travelers are neutral)
    won: integer('won').notNull(),
    alive: integer('alive').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.game, t.player] }),
    index('idx_game_players_account').on(t.account),
  ],
);

// What was said in the Village Square of an Online Play table: one row per
// public message, apart from the game's own state. `transcript` names one
// game's conversation (`Game.online.transcript`, a finished game's
// `recap.square`), from its lobby to its end. `seat` and `account` are the
// author; names are read from the game or its recap. Rows last as long as the
// participant recap: the triggers in 0023_square_messages.sql remove a
// transcript that no recap holds when its table is deleted, and a deleted
// recap's transcript once its table is gone.
export const squareMessages = sqliteTable(
  'square_messages',
  {
    // The server's order: a message with a higher `seq` was kept later.
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    transcript: text('transcript').notNull(),
    // The sender's own id for the message; a retry repeats it.
    id: text('id').notNull(),
    code: text('code').notNull(),
    seat: text('seat').notNull(),
    account: text('account').references(() => accounts.id, {
      onDelete: 'cascade',
    }),
    text: text('text').notNull(),
    // A deliberate public claim (`PublicClaim` as JSON); null for plain words.
    claim: text('claim'),
    at: integer('at').notNull(),
  },
  (t) => [
    uniqueIndex('idx_square_messages_id').on(t.transcript, t.id),
    index('idx_square_messages_transcript').on(t.transcript, t.seq),
    index('idx_square_messages_code').on(t.code),
    index('idx_square_messages_account').on(t.account),
  ],
);

export const storytellerRatings = sqliteTable(
  'storyteller_ratings',
  {
    game: text('game')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    rater: text('rater')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    storyteller: text('storyteller')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    stars: integer('stars').notNull(), // 1–5
    comment: text('comment').notNull(),
    created: integer('created').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.game, t.rater] }),
    index('idx_ratings_storyteller').on(t.storyteller),
  ],
);

export const accountSettings = sqliteTable('account_settings', {
  account: text('account')
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  statsVisibility: text('stats_visibility').notNull().default('friends'),
  historyVisibility: text('history_visibility').notNull().default('friends'),
  friendRequests: text('friend_requests').notNull().default('everyone'),
  gameInvites: text('game_invites').notNull().default('friends'),
});
export const accountProfiles = sqliteTable('account_profiles', {
  account: text('account')
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  lobbyName: text('lobby_name').notNull().default(''),
  // The preset id the column was created with. It is retired and reads as
  // the current default avatar.
  avatar: text('avatar').notNull().default('ghost'),
  deathEffect: text('death_effect').notNull().default('spirit'),
  settings: text('settings').notNull().default('{}'),
  lastSeen: integer('last_seen').notNull().default(0),
  onlineVisible: integer('online_visible').notNull().default(1),
});
// Prevent one account from starting two rated matches with the same rating.
export const rankedSeats = sqliteTable(
  'ranked_seats',
  {
    account: text('account')
      .primaryKey()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    code: text('code')
      .notNull()
      .references(() => sessions.code, { onDelete: 'cascade' }),
    game: text('game').notNull(),
  },
  (t) => [index('idx_ranked_seats_code').on(t.code)],
);

// Tutorials a signed-in account has finished or skipped. Guests are
// never stored. status: completed | skipped
export const tutorialProgress = sqliteTable(
  'tutorial_progress',
  {
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    tutorial: text('tutorial').notNull(),
    status: text('status').notNull(),
    updated: integer('updated').notNull(),
  },
  (t) => [primaryKey({ columns: [t.account, t.tutorial] })],
);

// Player reports for the admin moderation queue. `content` is a
// snapshot of the reported text (chat message, handle, rating comment, or one
// Online Play message) at report time. kind: player | chat | rating | square
// (a Village Square message) | house (one message delivered in a Discovery
// house, the only copy of house text the server ever keeps) | conduct (a
// written report about a seat at an Online Play table, with no content).
// status: open | dismissed | actioned
export const playerReports = sqliteTable(
  'player_reports',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    reason: text('reason').notNull(),
    note: text('note').notNull().default(''),
    reporterAccount: text('reporter_account').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    // Guests report with their seat (code:player); never a credential.
    reporterSeat: text('reporter_seat'),
    targetAccount: text('target_account').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    targetName: text('target_name').notNull().default(''),
    code: text('code'),
    game: text('game'),
    messageId: text('message_id'),
    content: text('content').notNull().default(''),
    status: text('status').notNull().default('open'),
    created: integer('created').notNull(),
    resolvedBy: text('resolved_by'),
    resolvedAt: integer('resolved_at'),
    resolution: text('resolution'),
    // Online Play reports. The reported seat (code:player), kept because a
    // guest has no account.
    targetSeat: text('target_seat'),
    // The game's conversation the report belongs to (`Game.online.transcript`).
    transcript: text('transcript'),
    // When the reported message was said.
    messageAt: integer('message_at'),
    // A house message: the reporter's visit its copy was delivered on.
    visit: text('visit'),
  },
  (t) => [
    index('idx_player_reports_status').on(t.status, t.created),
    index('idx_player_reports_target').on(t.targetAccount),
    // One report per reporter and Online Play message. Rows of other kinds
    // have no transcript, and SQLite never treats two NULLs as equal.
    uniqueIndex('idx_player_reports_once').on(
      t.reporterSeat,
      t.transcript,
      t.messageId,
      t.messageAt,
    ),
  ],
);
// Immutable audit/text history. Triggers are in the SQL migration.
export const adminProgression = sqliteTable('admin_progression', {
  account: text('account')
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  xpOffset: real('xp_offset').notNull().default(0),
});
export const accountItems = sqliteTable(
  'account_items',
  {
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    item: text('item').notNull(),
  },
  (t) => [primaryKey({ columns: [t.account, t.item] })],
);
export const adminAudit = sqliteTable(
  'admin_audit',
  {
    id: text('id').primaryKey(),
    at: integer('at').notNull(),
    admin: text('admin').notNull(),
    action: text('action').notNull(),
    target: text('target').notNull(),
    parameters: text('parameters').notNull(),
    result: text('result').notNull(),
    beforeValue: text('before_value'),
    afterValue: text('after_value'),
  },
  (t) => [index('idx_admin_audit_at').on(t.at)],
);
// Edited wording, and the accounts that may edit it. No page or command reads
// or writes these three tables: the wording ships with the app
// (docs/ui-text.md). Account deletion clears an account's drafts and rights.
export const uiTextVersions = sqliteTable(
  'ui_text_versions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    key: text('key').notNull(),
    value: text('value').notNull(),
    at: integer('at').notNull(),
    admin: text('admin').notNull(),
    // The editor's note for this version ("fixed typo").
    summary: text('summary'),
  },
  (t) => [index('idx_ui_text_versions_key').on(t.key, t.id)],
);
// Unpublished edits, one per key.
export const uiTextDrafts = sqliteTable('ui_text_drafts', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  summary: text('summary'),
  // Published version id the draft was based on (0 = bundled default).
  base: integer('base').notNull().default(0),
  editor: text('editor').notNull(),
  updated: integer('updated').notNull(),
});
export const textEditors = sqliteTable('text_editors', {
  account: text('account')
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  granted: integer('granted').notNull(),
  grantedBy: text('granted_by').notNull(),
});
// Accounts in the closed test in which the AI Storyteller may read public
// claims. A table can ask its players only when every one of them is here.
export const claimTesters = sqliteTable('claim_testers', {
  account: text('account')
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  granted: integer('granted').notNull(),
  grantedBy: text('granted_by').notNull(),
});
export const adminAssertions = sqliteTable(
  'admin_assertions',
  { ok: integer('ok').notNull() },
  (t) => [check('admin_assertion_ok', sql`${t.ok}=1`)],
);

export const adminConfirmations = sqliteTable('admin_confirmations', {
  hash: text('hash').primaryKey(),
  admin: text('admin').notNull(),
  session: text('session').notNull(),
  command: text('command').notNull(),
  digest: text('digest').notNull(),
  expires: integer('expires').notNull(),
});

// An admin session browsing the normal UI. While a row exists for the
// admin's account session, account reads resolve to `account` (null = guest)
// and every non-admin account write is refused.
export const adminViews = sqliteTable('admin_views', {
  session: text('session').primaryKey(), // account_sessions.hash of the admin
  admin: text('admin')
    .notNull()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  viewer: text('viewer').notNull(), // guest | player | storyteller | observer
  account: text('account').references(() => accounts.id, {
    onDelete: 'cascade',
  }),
  created: integer('created').notNull(),
});

// A table credential that only the admin account can use. `sandbox`
// is a private Sandbox table the admin hosts; `observe` is a read-only seat on
// a real table. Without a valid admin session the credential is refused.
export const adminTableGrants = sqliteTable(
  'admin_table_grants',
  {
    token: text('token').primaryKey(), // members.token_hash
    admin: text('admin')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    mode: text('mode').notNull(), // sandbox | observe
    created: integer('created').notNull(),
  },
  (t) => [index('idx_admin_table_grants_admin').on(t.admin)],
);

// Feedback and bug report forms. A form is immutable once stored;
// editing publishes a new version and moves `active` to it.
export const feedbackForms = sqliteTable(
  'feedback_forms',
  {
    id: text('id').primaryKey(), // context:version
    context: text('context').notNull(),
    version: integer('version').notNull(),
    active: integer('active').notNull().default(0),
    definition: text('definition').notNull(), // JSON FormDefinition
    created: integer('created').notNull(),
    createdBy: text('created_by'),
  },
  (t) => [
    uniqueIndex('idx_feedback_forms_version').on(t.context, t.version),
    uniqueIndex('idx_feedback_forms_active')
      .on(t.context)
      .where(sql`${t.active} = 1`),
  ],
);
export const feedbackSubmissions = sqliteTable(
  'feedback_submissions',
  {
    id: text('id').primaryKey(),
    form: text('form')
      .notNull()
      .references(() => feedbackForms.id),
    context: text('context').notNull(),
    version: integer('version').notNull(),
    account: text('account').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    // Anonymous random id a guest's device keeps; never a credential.
    guest: text('guest'),
    subject: text('subject'),
    answers: text('answers').notNull(), // JSON, plain text only
    client: text('client'), // JSON app details (bug reports)
    game: text('game'), // JSON public table details (bug reports)
    flagged: integer('flagged').notNull().default(0), // objectionable text
    status: text('status').notNull().default('new'),
    created: integer('created').notNull(),
  },
  (t) => [
    index('idx_feedback_submissions_context').on(t.context, t.created),
    index('idx_feedback_submissions_account').on(t.account),
  ],
);

// Remote switches (feature flags, kill switches, maintenance banner,
// app build policy). value is JSON; see lib/flags/catalog.ts. Rows are per
// environment; a missing row means the default (on / no banner).
export const featureFlags = sqliteTable(
  'feature_flags',
  {
    key: text('key').notNull(),
    environment: text('environment').notNull(),
    value: text('value').notNull(),
    updatedBy: text('updated_by').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.environment] })],
);

// ---------------------------------------------------------------------------
// The Puzzle Room. An attempt holds the puzzle itself, solution included, so
// neither newer boards nor newer settings change one in play. `puzzle`,
// `steps` and the rest of the row never leave the server as they are
// (lib/puzzles/attempts.ts builds what a browser gets).
// ---------------------------------------------------------------------------

export const puzzleAttempts = sqliteTable(
  'puzzle_attempts',
  {
    id: text('id').primaryKey(),
    // One of the two: the account, or the hash of the browser's guest cookie.
    account: text('account').references(() => accounts.id, {
      onDelete: 'cascade',
    }),
    guest: text('guest'),
    // free | campaign | saved | challenge | table (played beside a game: no
    // score), and which campaign level, saved puzzle or challenge.
    source: text('source').notNull(),
    ref: text('ref'),
    pattern: text('pattern').notNull(),
    level: integer('level').notNull(),
    seed: text('seed').notNull(),
    revision: integer('revision').notNull(),
    // The same for any two boards that are the same puzzle (lib/puzzles/key.ts).
    boardKey: text('board_key').notNull(),
    // 1 when this player had tried the same board before.
    replay: integer('replay').notNull().default(0),
    puzzle: text('puzzle').notNull(),
    // The steps since the last reset (lib/puzzles/run.ts), and how many the
    // attempt has taken in all, which is how a repeated request is known.
    steps: text('steps').notNull().default(''),
    seq: integer('seq').notNull().default(0),
    notes: text('notes').notNull().default('{}'),
    moves: integer('moves').notNull().default(0),
    checks: integer('checks').notNull().default(0),
    // Milliseconds played, and since when the clock runs (lib/puzzles/clock.ts).
    active: integer('active').notNull().default(0),
    since: integer('since'),
    // The open page that may move this attempt on.
    holder: text('holder').notNull(),
    solved: integer('solved'),
    // When the player gave it up and saw the answer. Never set with `solved`.
    conceded: integer('conceded'),
    created: integer('created').notNull(),
    updated: integer('updated').notNull(),
    score: text('score'),
    scoreMs: integer('score_ms'),
    total: integer('total'),
    guestSolve: integer('guest_solve'),
    // Null for an account's solved attempt, which is kept.
    expires: integer('expires'),
  },
  (t) => [
    index('puzzle_ranking')
      .on(t.pattern, t.account, t.level, t.total, t.active, t.solved)
      .where(
        sql`account IS NOT NULL AND replay=0 AND guest_solve IS NULL AND source!='campaign' AND ref IS NOT 'practice' AND total IS NOT NULL`,
      ),
    index('puzzle_challenge_result')
      .on(t.ref, t.account, t.solved)
      .where(sql`source='challenge'`),
    index('idx_puzzle_attempts_account').on(t.account, t.source, t.updated),
    index('idx_puzzle_attempts_guest').on(t.guest, t.source, t.updated),
    index('idx_puzzle_attempts_board').on(t.boardKey),
    index('idx_puzzle_attempts_expires').on(t.expires),
  ],
);
// First contact survives discarding an unfinished attempt.
export const puzzleVisits = sqliteTable(
  'puzzle_visits',
  {
    account: text('account').references(() => accounts.id, {
      onDelete: 'cascade',
    }),
    guest: text('guest'),
    boardKey: text('board_key').notNull(),
    attempt: text('attempt').primaryKey(),
    expires: integer('expires'),
  },
  (t) => [
    uniqueIndex('visit_account').on(t.account, t.boardKey),
    uniqueIndex('visit_guest').on(t.guest, t.boardKey),
    index('visit_expiry').on(t.expires),
  ],
);
// The sets of letters a player has met in Spellcaster at each level, so that
// none comes back before every other has been dealt.
export const spellLetters = sqliteTable(
  'spell_letters',
  {
    id: text('id').primaryKey(),
    account: text('account').references(() => accounts.id, {
      onDelete: 'cascade',
    }),
    guest: text('guest'),
    level: integer('level').notNull(),
    letters: text('letters').notNull(),
    // How often it was dealt; the ones dealt least come next.
    times: integer('times').notNull(),
    // The words of the last puzzle it made, which the next puzzles avoid.
    words: text('words').notNull(),
    dealt: integer('dealt').notNull(),
    expires: integer('expires'),
  },
  (t) => [
    uniqueIndex('spell_letters_account').on(t.account, t.level, t.letters),
    uniqueIndex('spell_letters_guest').on(t.guest, t.level, t.letters),
    index('spell_letters_expiry').on(t.expires),
  ],
);
export const puzzleSaves = sqliteTable(
  'puzzle_saves',
  {
    id: text('id').primaryKey(),
    account: text('account')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    pattern: text('pattern').notNull(),
    level: integer('level').notNull(),
    seed: text('seed').notNull(),
    revision: integer('revision').notNull(),
    boardKey: text('board_key').notNull(),
    puzzle: text('puzzle').notNull(),
    created: integer('created').notNull(),
  },
  (t) => [uniqueIndex('idx_puzzle_saves_board').on(t.account, t.boardKey)],
);

export const puzzleChallenges = sqliteTable(
  'puzzle_challenges',
  {
    id: text('id').primaryKey(),
    sender: text('sender')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    recipient: text('recipient')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    boardKey: text('board_key').notNull(),
    attempt: text('attempt')
      .notNull()
      .references(() => puzzleAttempts.id, { onDelete: 'cascade' }),
    created: integer('created').notNull(),
    expires: integer('expires').notNull(),
    dismissed: integer('dismissed'),
  },
  (t) => [
    uniqueIndex('challenge_once').on(t.sender, t.recipient, t.boardKey),
    index('challenge_inbox').on(t.recipient, t.expires),
  ],
);
// ---------------------------------------------------------------------------
// AI games. No account, table or player of the real game is named in any of
// these, and nothing outside lib/ai-games/ reads them. Deleting a game takes
// its seats and its log with it.
// ---------------------------------------------------------------------------

export const aiRuns = sqliteTable(
  'ai_runs',
  {
    // Also names the live table object that plays it (lib/ai-games/keeper.ts).
    id: text('id').primaryKey(),
    settings: text('settings').notNull(),
    games: integer('games').notNull(),
    // Which of them is on, from 1.
    place: integer('place').notNull().default(1),
    speed: integer('speed').notNull(),
    // waiting | running | paused | stopped | done | failed
    state: text('state').notNull(),
    created: integer('created').notNull(),
    // Its place among the waiting ones (lib/ai-games/queue.ts), the account
    // that added it, when it began to play and why it failed.
    sort: integer('sort'),
    admin: text('admin'),
    began: integer('began'),
    why: text('why'),
  },
  (t) => [index('idx_ai_runs_state').on(t.state, t.created)],
);
export const aiGames = sqliteTable(
  'ai_games',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    run: text('run')
      .notNull()
      .references(() => aiRuns.id, { onDelete: 'cascade' }),
    place: integer('place').notNull(),
    seed: text('seed').notNull(),
    script: text('script').notNull(),
    players: integer('players').notNull(),
    style: text('style').notNull(),
    speed: integer('speed').notNull(),
    // running | won | stuck | stopped. What follows is null while it runs.
    state: text('state').notNull(),
    winner: text('winner'),
    day: integer('day'),
    reason: text('reason'),
    enjoyment: real('enjoyment'),
    checksTried: integer('checks_tried'),
    checksFailed: integer('checks_failed'),
    app: text('app').notNull(),
    policy: text('policy').notNull(),
    started: integer('started').notNull(),
    ended: integer('ended'),
    realMs: integer('real_ms'),
    tableMs: integer('table_ms'),
    // The version of the bots that played it (lib/game/cpu/version.ts). A game
    // from before it was kept is of version 1.
    bots: integer('bots').default(1),
    // The version of the formula behind enjoyment, and the parts it was made
    // of (lib/ai-games/enjoyment.ts). Null for a score of the old way.
    formula: integer('formula'),
    suspense: real('suspense'),
    surprise: real('surprise'),
    agency: real('agency'),
    social: real('social'),
    presence: real('presence'),
    mastery: real('mastery'),
    fairness: real('fairness'),
    // When an admin removed its log, and the account that did.
    logGone: integer('log_gone'),
    logBy: text('log_by'),
  },
  (t) => [
    uniqueIndex('idx_ai_games_run').on(t.run, t.place),
    index('idx_ai_games_state').on(t.state, t.id),
    index('idx_ai_games_bots').on(t.state, t.bots, t.id),
  ],
);
export const aiGameSeats = sqliteTable(
  'ai_game_seats',
  {
    game: integer('game')
      .notNull()
      .references(() => aiGames.id, { onDelete: 'cascade' }),
    seat: integer('seat').notNull(),
    name: text('name').notNull(),
    role: text('role').notNull(),
    curse: text('curse').notNull().default(''),
    side: text('side').notNull(),
    archetype: text('archetype').notNull(),
    skill: text('skill').notNull(),
    // Null for a player of a game from before there were hunches, who goes by
    // `randomness` alone.
    hunches: integer('hunches'),
    randomness: integer('randomness').notNull(),
    alive: integer('alive').notNull(),
    // Such as "night 3", and killed or executed; '' for who lived.
    died: text('died').notNull().default(''),
    how: text('how').notNull().default(''),
    // Null for a game that has no winner, as is enjoyment.
    won: integer('won'),
    choices: integer('choices').notNull(),
    random: integer('random').notNull(),
    // Choices that were hunches; null as `hunches` is.
    hunched: integer('hunched'),
    told: integer('told').notNull(),
    toldTrue: integer('told_true').notNull(),
    votes: integer('votes').notNull(),
    votesHelped: integer('votes_helped').notNull(),
    enjoyment: real('enjoyment'),
    // As in ai_games.
    suspense: real('suspense'),
    surprise: real('surprise'),
    agency: real('agency'),
    social: real('social'),
    presence: real('presence'),
    mastery: real('mastery'),
    fairness: real('fairness'),
  },
  (t) => [
    primaryKey({ columns: [t.game, t.seat] }),
    index('idx_ai_game_seats_role').on(t.role, t.game),
    index('idx_ai_game_seats_archetype').on(t.archetype, t.game),
    index('idx_ai_game_seats_skill').on(t.skill, t.game),
  ],
);
// Setups kept under a name, for every admin (lib/ai-games/templates.ts). The
// revision goes up with every change, so that nobody writes over a change they
// have not seen.
export const aiTemplates = sqliteTable(
  'ai_templates',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    settings: text('settings').notNull(),
    revision: integer('revision').notNull().default(1),
    changed: integer('changed').notNull(),
  },
  (t) => [uniqueIndex('idx_ai_templates_name').on(sql`lower(${t.name})`)],
);
// How the queue of AI games is set. One row, or none while it is as it opens.
export const aiQueue = sqliteTable('ai_queue', {
  id: integer('id').primaryKey(),
  // How many runs are played side by side.
  lanes: integer('lanes').notNull().default(1),
  paused: integer('paused').notNull().default(0),
});
// What a reader outside the app made of a game (lib/ai-games/marks.ts). They
// stay when the log is removed.
export const aiGameMarks = sqliteTable('ai_game_marks', {
  game: integer('game')
    .primaryKey()
    .references(() => aiGames.id, { onDelete: 'cascade' }),
  // The version of the questions they answer, and the model the file names.
  questions: integer('questions').notNull(),
  model: text('model').notNull(),
  // 1 once every event they name was found in the log.
  checked: integer('checked').notNull(),
  loaded: integer('loaded').notNull(),
  // The three readings as JSON. The rest is worked out from them, for sums.
  readings: text('readings').notNull(),
  suspense: real('suspense').notNull(),
  surprise: real('surprise').notNull(),
  agency: real('agency').notNull(),
  social: real('social').notNull(),
  presence: real('presence').notNull(),
  mastery: real('mastery').notNull(),
  fairness: real('fairness').notNull(),
  spread: real('spread').notNull(),
});
// Which of two games an admin said looked more fun (lib/ai-games/pairs.ts).
// It names no game by reference: an answer outlives the games it is about.
export const aiGamePairs = sqliteTable(
  'ai_game_pairs',
  {
    admin: text('admin').notNull(),
    // The place of the pair among the ones this admin was asked, from 1.
    n: integer('n').notNull(),
    first: integer('first').notNull(),
    second: integer('second').notNull(),
    // first | second | same | skip
    answer: text('answer').notNull(),
    at: integer('at').notNull(),
    // Each player's parts of the score in both games, as JSON.
    parts: text('parts').notNull(),
  },
  (t) => [primaryKey({ columns: [t.admin, t.n] })],
);
// A game's two files, deflated and in base64, cut where one would not fit in
// a row. A zip takes them as they are (lib/ai-games/zip.ts).
export const aiGameLogs = sqliteTable(
  'ai_game_logs',
  {
    game: integer('game')
      .notNull()
      .references(() => aiGames.id, { onDelete: 'cascade' }),
    // md | json
    kind: text('kind').notNull(),
    part: integer('part').notNull(),
    crc: integer('crc').notNull(),
    size: integer('size').notNull(),
    data: text('data').notNull(),
  },
  (t) => [primaryKey({ columns: [t.game, t.kind, t.part] })],
);
