import { mkdir } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { createClient, LibsqlError, type Client } from "@libsql/client";

const localDatabasePath = path.join(process.cwd(), ".tmp", "wenwen.sqlite");

const schema = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    bio TEXT,
    avatar TEXT,
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    banned_at TEXT,
    ban_reason TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    category TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    content_md TEXT NOT NULL,
    cover_url TEXT,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_email TEXT NOT NULL,
    status TEXT NOT NULL,
    review_note TEXT,
    created_at TEXT NOT NULL,
    reviewed_at TEXT,
    published_at TEXT,
    published_slug TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS submissions_created_at_idx
    ON submissions (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS submissions_author_id_idx
    ON submissions (author_id)`,
  `CREATE INDEX IF NOT EXISTS submissions_published_slug_idx
    ON submissions (published_slug)`,
  `CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    post_slug TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_avatar TEXT,
    reply_to_id TEXT,
    reply_to_name TEXT,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'approved'
  )`,
  `CREATE INDEX IF NOT EXISTS comments_post_slug_idx
    ON comments (post_slug, created_at)`,
  `CREATE TABLE IF NOT EXISTS post_reactions (
    post_slug TEXT NOT NULL,
    reaction TEXT NOT NULL,
    actor_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (post_slug, reaction, actor_key)
  )`,
  `CREATE INDEX IF NOT EXISTS post_reactions_post_slug_idx
    ON post_reactions (post_slug)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS rate_limits_key_created_idx
    ON rate_limits (key, created_at)`,
  `CREATE TABLE IF NOT EXISTS site_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS majsoul_registrations (
    season TEXT NOT NULL,
    user_id TEXT NOT NULL,
    majsoul_name TEXT NOT NULL,
    majsoul_uid TEXT NOT NULL,
    rank_label TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'approved',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (season, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS majsoul_registrations_season_idx
    ON majsoul_registrations (season, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS majsoul_records (
    id TEXT PRIMARY KEY,
    season TEXT NOT NULL,
    user_id TEXT,
    player_name TEXT NOT NULL,
    majsoul_uid TEXT,
    match_mode TEXT NOT NULL,
    placement INTEGER NOT NULL,
    raw_score INTEGER NOT NULL,
    pt REAL NOT NULL,
    paipu_url TEXT,
    screenshot_url TEXT,
    highlight_title TEXT,
    highlight_note TEXT,
    is_yakuman INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'player',
    status TEXT NOT NULL DEFAULT 'pending',
    review_note TEXT,
    external_key TEXT,
    created_at TEXT NOT NULL,
    reviewed_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS majsoul_records_season_status_idx
    ON majsoul_records (season, status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS majsoul_records_season_user_idx
    ON majsoul_records (season, user_id)`,
  `CREATE TABLE IF NOT EXISTS majsoul_wwyd_puzzles (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    round_info TEXT NOT NULL,
    dora_indicator TEXT NOT NULL,
    hand_tiles TEXT NOT NULL,
    tsumo_tile TEXT NOT NULL,
    options_json TEXT NOT NULL,
    recommended_tile TEXT,
    analysis TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS majsoul_wwyd_votes (
    puzzle_id TEXT NOT NULL,
    actor_key TEXT NOT NULL,
    tile TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (puzzle_id, actor_key)
  )`,
  `CREATE TABLE IF NOT EXISTS user_badges (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    label TEXT NOT NULL,
    tone TEXT NOT NULL DEFAULT 'gold',
    event_key TEXT NOT NULL DEFAULT 'majsoul',
    granted_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS user_badges_user_idx
    ON user_badges (user_id, granted_at DESC)`,
  `CREATE TABLE IF NOT EXISTS site_events (
    slug TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    subtitle TEXT,
    summary TEXT,
    cover_url TEXT,
    href TEXT NOT NULL,
    category_label TEXT NOT NULL DEFAULT '校园活动',
    status_label TEXT NOT NULL DEFAULT '进行中',
    schedule_text TEXT,
    published INTEGER NOT NULL DEFAULT 1,
    featured INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS majsoul_sync_logs (
    id TEXT PRIMARY KEY,
    season TEXT NOT NULL,
    trigger_type TEXT NOT NULL,
    source_label TEXT NOT NULL,
    status TEXT NOT NULL,
    imported_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    message TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS majsoul_sync_logs_season_idx
    ON majsoul_sync_logs (season, created_at DESC)`,
];

const globalDatabase = globalThis as typeof globalThis & {
  __wenwenDatabase?: Promise<Client>;
};

function databaseConfig(): { url: string; authToken?: string } {
  const remoteUrl = process.env.TURSO_DATABASE_URL ?? process.env.LIBSQL_DATABASE_URL;
  if (remoteUrl) {
    return {
      url: remoteUrl,
      authToken: process.env.TURSO_AUTH_TOKEN,
    };
  }

  if (process.env.VERCEL && process.env.NODE_ENV === "production") {
    throw new Error("未配置 TURSO_DATABASE_URL，线上数据库不可用。");
  }

  return { url: pathToFileURL(localDatabasePath).href };
}

const SCHEMA_VERSION = "4";

async function ensureColumns(client: Client): Promise<void> {
  const [userInfo, commentInfo, recordInfo] = await client.batch(
    [
      "PRAGMA table_info(users)",
      "PRAGMA table_info(comments)",
      "PRAGMA table_info(majsoul_records)",
    ],
    "read",
  );
  const userCols = new Set(userInfo.rows.map((row) => String(row.name)));
  const commentCols = new Set(commentInfo.rows.map((row) => String(row.name)));
  const recordCols = new Set(recordInfo.rows.map((row) => String(row.name)));
  const statements = [];

  if (!userCols.has("banned_at")) {
    statements.push("ALTER TABLE users ADD COLUMN banned_at TEXT");
  }
  if (!userCols.has("ban_reason")) {
    statements.push("ALTER TABLE users ADD COLUMN ban_reason TEXT");
  }
  if (!commentCols.has("status")) {
    statements.push("ALTER TABLE comments ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'");
  }
  if (!commentCols.has("reply_to_id")) {
    statements.push("ALTER TABLE comments ADD COLUMN reply_to_id TEXT");
  }
  if (!commentCols.has("reply_to_name")) {
    statements.push("ALTER TABLE comments ADD COLUMN reply_to_name TEXT");
  }
  if (!recordCols.has("external_key")) {
    statements.push("ALTER TABLE majsoul_records ADD COLUMN external_key TEXT");
  }
  statements.push(
    "CREATE INDEX IF NOT EXISTS comments_status_created_idx ON comments (status, created_at DESC)",
  );
  statements.push(
    "CREATE UNIQUE INDEX IF NOT EXISTS majsoul_records_season_ext_idx ON majsoul_records (season, external_key) WHERE external_key IS NOT NULL",
  );
  statements.push({
    sql: `INSERT INTO site_config (key, value, updated_at)
      VALUES ('schema_version', ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    args: [SCHEMA_VERSION, new Date().toISOString()],
  });
  await client.batch(statements, "write");
}

async function createDatabase(): Promise<Client> {
  const config = databaseConfig();
  if (config.url.startsWith("file:")) {
    await mkdir(path.dirname(localDatabasePath), { recursive: true });
  }

  for (let retryDelayMs = 25; ; retryDelayMs *= 2) {
    const client = createClient(config);
    try {
      try {
        const versionRes = await client.execute(
          "SELECT value FROM site_config WHERE key = 'schema_version' LIMIT 1",
        );
        if (versionRes.rows[0]?.value === SCHEMA_VERSION) {
          return client;
        }
      } catch {
        // 新库还没有 site_config 表时直接继续建表
      }
      await client.batch(schema, "write");
      await ensureColumns(client);
      return client;
    } catch (error) {
      client.close();
      // A different instance may have added columns since this instance read the schema.
      const retryable = error instanceof LibsqlError
        && (error.code === "SQLITE_BUSY" || /duplicate column name/i.test(error.message));
      if (!retryable || retryDelayMs > 800) throw error;
      await delay(retryDelayMs);
    }
  }
}

export async function getDatabase(): Promise<Client> {
  globalDatabase.__wenwenDatabase ??= createDatabase().catch((error) => {
    globalDatabase.__wenwenDatabase = undefined;
    throw error;
  });
  return globalDatabase.__wenwenDatabase;
}
