import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { getDatabase } from "@/lib/database";

export function hashKey(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex").slice(0, 16);
}

export async function getClientIpKey(): Promise<string> {
  let ip = "unknown";
  try {
    const headerStore = await headers();
    const forwarded = headerStore.get("x-forwarded-for");
    const first = forwarded?.split(",")[0]?.trim();
    const realIp = headerStore.get("x-real-ip")?.trim();
    ip = first || realIp || "unknown";
  } catch {
    ip = "unknown";
  }
  return hashKey(ip);
}

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const db = await getDatabase();
  const now = Date.now();
  const cutoff = now - windowMs;

  const [, attempt, existing] = await db.batch(
    [
      {
        sql: "DELETE FROM rate_limits WHERE key = ? AND created_at <= ?",
        args: [key, cutoff],
      },
      {
        sql: `INSERT INTO rate_limits (key, created_at)
          SELECT ?, ? WHERE (SELECT COUNT(*) FROM rate_limits WHERE key = ?) < ?`,
        args: [key, now, key, maxRequests],
      },
      {
        sql: "SELECT MIN(created_at) AS oldest FROM rate_limits WHERE key = ?",
        args: [key],
      },
    ],
    "write",
  );

  if (attempt.rowsAffected > 0) return { ok: true };
  const oldest = Number(existing.rows[0].oldest ?? now);
  const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
  return { ok: false, retryAfterSec };
}

export function formatRetryAfter(seconds: number): string {
  if (seconds >= 60) {
    return `${Math.ceil(seconds / 60)} 分钟`;
  }
  return `${Math.max(1, seconds)} 秒`;
}
