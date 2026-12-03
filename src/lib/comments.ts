import { randomBytes } from "node:crypto";
import { getDatabase } from "@/lib/database";
import { isSafePostSlug } from "@/lib/post-category";

export type CommentStatus = "approved" | "pending" | "deleted";

export type Comment = {
  id: string;
  postSlug: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  replyToId?: string;
  replyToName?: string;
  body: string;
  createdAt: string;
  status: CommentStatus;
};

export const isValidPostSlug = (slug: string) => isSafePostSlug(slug);

export const isEventCommentSlug = (slug: string) =>
  /^event-majsoul(?:-[a-z0-9-]+)?$/.test(slug);

function toComment(row: Record<string, unknown>): Comment {
  const rawStatus = row.status == null ? "approved" : String(row.status);
  const status: CommentStatus =
    rawStatus === "pending" || rawStatus === "deleted" ? rawStatus : "approved";
  return {
    id: String(row.id),
    postSlug: String(row.post_slug),
    authorId: String(row.author_id),
    authorName: String(row.author_name),
    authorAvatar: row.author_avatar == null ? undefined : String(row.author_avatar),
    replyToId: row.reply_to_id == null ? undefined : String(row.reply_to_id),
    replyToName: row.reply_to_name == null ? undefined : String(row.reply_to_name),
    body: String(row.body),
    createdAt: String(row.created_at),
    status,
  };
}

export async function createComment(input: {
  postSlug: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  replyToId?: string;
  replyToName?: string;
  body: string;
  status?: "approved" | "pending";
}): Promise<Comment | null> {
  if (!isValidPostSlug(input.postSlug)) return null;
  const status: CommentStatus = input.status === "pending" ? "pending" : "approved";
  const comment: Comment = {
    id: `c${Date.now().toString(36)}${randomBytes(3).toString("hex")}`,
    postSlug: input.postSlug,
    authorId: input.authorId,
    authorName: input.authorName,
    authorAvatar: input.authorAvatar,
    replyToId: input.replyToId,
    replyToName: input.replyToName,
    body: input.body,
    createdAt: new Date().toISOString(),
    status,
  };

  const db = await getDatabase();
  await db.execute({
    sql: `INSERT INTO comments
      (id, post_slug, author_id, author_name, author_avatar, reply_to_id, reply_to_name, body, created_at, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      comment.id,
      comment.postSlug,
      comment.authorId,
      comment.authorName,
      comment.authorAvatar ?? null,
      comment.replyToId ?? null,
      comment.replyToName ?? null,
      comment.body,
      comment.createdAt,
      comment.status,
    ],
  });
  return comment;
}

export async function listComments(postSlug: string): Promise<Comment[]> {
  if (!isValidPostSlug(postSlug)) return [];
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT * FROM comments WHERE post_slug = ? AND status = 'approved' ORDER BY created_at ASC",
    args: [postSlug],
  });
  return result.rows.map(toComment);
}

export async function getCommentById(id: string): Promise<Comment | null> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT * FROM comments WHERE id = ? LIMIT 1",
    args: [id],
  });
  const row = result.rows[0];
  return row ? toComment(row) : null;
}

export async function listPendingComments(limit = 50): Promise<Comment[]> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT * FROM comments WHERE status = 'pending' ORDER BY created_at ASC LIMIT ?",
    args: [limit],
  });
  return result.rows.map(toComment);
}

export async function listRecentComments(limit = 30): Promise<Comment[]> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT * FROM comments WHERE status = 'approved' ORDER BY created_at DESC LIMIT ?",
    args: [limit],
  });
  return result.rows.map(toComment);
}

export async function getCommentCountsByPost(): Promise<Map<string, number>> {
  const db = await getDatabase();
  const result = await db.execute(
    "SELECT post_slug, COUNT(*) AS cnt FROM comments WHERE status = 'approved' GROUP BY post_slug",
  );
  const map = new Map<string, number>();
  for (const row of result.rows) {
    map.set(String(row.post_slug), Number(row.cnt) || 0);
  }
  return map;
}

export async function approveComment(id: string): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "UPDATE comments SET status = 'approved' WHERE id = ? AND status = 'pending'",
    args: [id],
  });
  return result.rowsAffected > 0;
}

export async function deleteComment(id: string): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "UPDATE comments SET status = 'deleted' WHERE id = ? AND status != 'deleted'",
    args: [id],
  });
  return result.rowsAffected > 0;
}
