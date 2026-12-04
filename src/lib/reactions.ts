import { getDatabase } from "@/lib/database";
import {
  isReactionKey,
  REACTIONS,
  type ReactionKey,
  type ReactionSummary,
} from "@/lib/reaction-types";

export { isReactionKey, REACTIONS, type ReactionKey, type ReactionSummary };

function emptyCounts(): Record<ReactionKey, number> {
  return { good: 0, scoop: 0, resonate: 0 };
}

export async function getPostReactions(
  postSlug: string,
  actorKey?: string | null,
): Promise<ReactionSummary> {
  const db = await getDatabase();
  const countsResult = await db.execute({
    sql: "SELECT reaction, COUNT(*) AS cnt FROM post_reactions WHERE post_slug = ? GROUP BY reaction",
    args: [postSlug],
  });

  const counts = emptyCounts();
  for (const row of countsResult.rows) {
    const key = String(row.reaction);
    if (isReactionKey(key)) {
      counts[key] = Number(row.cnt) || 0;
    }
  }

  const mine: ReactionKey[] = [];
  if (actorKey) {
    const mineResult = await db.execute({
      sql: "SELECT reaction FROM post_reactions WHERE post_slug = ? AND actor_key = ?",
      args: [postSlug, actorKey],
    });
    for (const row of mineResult.rows) {
      const key = String(row.reaction);
      if (isReactionKey(key)) mine.push(key);
    }
  }

  return { counts, mine };
}

export async function togglePostReaction(
  postSlug: string,
  reaction: ReactionKey,
  actorKey: string,
): Promise<ReactionSummary & { active: boolean }> {
  const db = await getDatabase();
  const removed = await db.execute({
    sql: "DELETE FROM post_reactions WHERE post_slug = ? AND reaction = ? AND actor_key = ?",
    args: [postSlug, reaction, actorKey],
  });

  let active = false;
  if (removed.rowsAffected === 0) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO post_reactions (post_slug, reaction, actor_key, created_at)
        VALUES (?, ?, ?, ?)`,
      args: [postSlug, reaction, actorKey, new Date().toISOString()],
    });
    active = true;
  }

  const summary = await getPostReactions(postSlug, actorKey);
  return { ...summary, active };
}

export async function getReactionCountsByPost(): Promise<Map<string, number>> {
  const db = await getDatabase();
  const result = await db.execute(
    "SELECT post_slug, COUNT(*) AS cnt FROM post_reactions GROUP BY post_slug",
  );
  const map = new Map<string, number>();
  for (const row of result.rows) {
    map.set(String(row.post_slug), Number(row.cnt) || 0);
  }
  return map;
}

export async function getPostReactionsBatch(
  postSlugs: string[],
  actorKey?: string | null,
): Promise<Record<string, ReactionSummary>> {
  const out: Record<string, ReactionSummary> = {};
  const unique = [...new Set(postSlugs.filter(Boolean))];
  for (const slug of unique) {
    out[slug] = { counts: emptyCounts(), mine: [] };
  }
  if (unique.length === 0) return out;

  const db = await getDatabase();
  const placeholders = unique.map(() => "?").join(", ");
  const queries = [
    {
      sql: `SELECT post_slug, reaction, COUNT(*) AS cnt
        FROM post_reactions
        WHERE post_slug IN (${placeholders})
        GROUP BY post_slug, reaction`,
      args: unique,
    },
    ...(actorKey
      ? [
          {
            sql: `SELECT post_slug, reaction
              FROM post_reactions
              WHERE post_slug IN (${placeholders}) AND actor_key = ?`,
            args: [...unique, actorKey],
          },
        ]
      : []),
  ];

  const results = await db.batch(queries, "read");
  for (const row of results[0].rows) {
    const slug = String(row.post_slug);
    const key = String(row.reaction);
    if (out[slug] && isReactionKey(key)) {
      out[slug].counts[key] = Number(row.cnt) || 0;
    }
  }

  if (results[1]) {
    for (const row of results[1].rows) {
      const slug = String(row.post_slug);
      const key = String(row.reaction);
      if (out[slug] && isReactionKey(key)) {
        out[slug].mine.push(key);
      }
    }
  }

  return out;
}
