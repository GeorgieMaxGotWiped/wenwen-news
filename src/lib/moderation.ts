import { getDatabase } from "@/lib/database";

const COMMENT_MODERATION_KEY = "comment_moderation";

export async function isCommentModerationEnabled(): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT value FROM site_config WHERE key = ? LIMIT 1",
    args: [COMMENT_MODERATION_KEY],
  });
  const value = result.rows[0]?.value;
  if (value === "on") return true;
  if (value === "off") return false;
  return process.env.COMMENT_MODERATION_DEFAULT === "1";
}

export async function setCommentModerationEnabled(enabled: boolean): Promise<void> {
  const db = await getDatabase();
  await db.execute({
    sql: `INSERT INTO site_config (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    args: [COMMENT_MODERATION_KEY, enabled ? "on" : "off", new Date().toISOString()],
  });
}
