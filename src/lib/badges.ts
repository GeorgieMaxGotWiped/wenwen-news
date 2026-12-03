import { randomBytes } from "node:crypto";
import { getDatabase } from "@/lib/database";
import type { BadgeTone, UserBadge } from "@/lib/majsoul-types";

function toBadge(row: Record<string, unknown>): UserBadge {
  const rawTone = String(row.tone ?? "gold");
  const tone: BadgeTone =
    rawTone === "jade" || rawTone === "crimson" ? rawTone : "gold";
  return {
    id: String(row.id),
    userId: String(row.user_id),
    label: String(row.label),
    tone,
    eventKey: String(row.event_key ?? "majsoul"),
    grantedAt: String(row.granted_at),
  };
}

export async function listUserBadges(userId: string): Promise<UserBadge[]> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT * FROM user_badges WHERE user_id = ? ORDER BY granted_at DESC",
    args: [userId],
  });
  return result.rows.map(toBadge);
}

export async function getBadgesByUserIds(userIds: string[]): Promise<Map<string, UserBadge[]>> {
  const map = new Map<string, UserBadge[]>();
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return map;

  const db = await getDatabase();
  const placeholders = unique.map(() => "?").join(", ");
  const result = await db.execute({
    sql: `SELECT * FROM user_badges WHERE user_id IN (${placeholders}) ORDER BY granted_at DESC`,
    args: unique,
  });

  for (const row of result.rows) {
    const badge = toBadge(row);
    const list = map.get(badge.userId) ?? [];
    list.push(badge);
    map.set(badge.userId, list);
  }
  return map;
}

export async function listAllBadges(): Promise<UserBadge[]> {
  const db = await getDatabase();
  const result = await db.execute("SELECT * FROM user_badges ORDER BY granted_at DESC");
  return result.rows.map(toBadge);
}

export async function grantUserBadge(input: {
  userId: string;
  label: string;
  tone?: BadgeTone;
  eventKey?: string;
}): Promise<UserBadge> {
  const label = input.label.trim().slice(0, 32);
  const tone: BadgeTone =
    input.tone === "jade" || input.tone === "crimson" ? input.tone : "gold";
  const badge: UserBadge = {
    id: `b${Date.now().toString(36)}${randomBytes(3).toString("hex")}`,
    userId: input.userId,
    label,
    tone,
    eventKey: input.eventKey ?? "majsoul",
    grantedAt: new Date().toISOString(),
  };

  const db = await getDatabase();
  await db.execute({
    sql: `INSERT INTO user_badges (id, user_id, label, tone, event_key, granted_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
    args: [badge.id, badge.userId, badge.label, badge.tone, badge.eventKey, badge.grantedAt],
  });
  return badge;
}

export async function revokeUserBadge(id: string): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "DELETE FROM user_badges WHERE id = ?",
    args: [id],
  });
  return result.rowsAffected > 0;
}
