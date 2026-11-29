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

async function ensureColumns(client: Client): Promise<void> {
  const userInfo = await client.execute("PRAGMA table_info(users)");
  const commentInfo = await client.execute("PRAGMA table_info(comments)");
  const userCols = new Set(userInfo.rows.map((row) => String(row.name)));
  const commentCols = new Set(commentInfo.rows.map((row) => String(row.name)));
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
  statements.push(
    "CREATE INDEX IF NOT EXISTS comments_status_created_idx ON comments (status, created_at DESC)",
  );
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
