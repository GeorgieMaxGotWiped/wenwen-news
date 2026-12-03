import { NextResponse } from "next/server";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { getBadgesByUserIds } from "@/lib/badges";
import { deleteComment, getCommentById, isValidPostSlug, listComments } from "@/lib/comments";
import { findUserById } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  if (!isValidPostSlug(slug)) {
    return NextResponse.json({ error: "文章标识不正确。" }, { status: 400 });
  }

  const [comments, activeUser] = await Promise.all([listComments(slug), getActiveUser()]);
  const admin = activeUser ? isAdminEmail(activeUser.email) : false;
  const authorIds = [...new Set(comments.map((comment) => comment.authorId))];
  const [users, badgeMap] = await Promise.all([
    Promise.all(authorIds.map((id) => findUserById(id))),
    getBadgesByUserIds(authorIds),
  ]);
  const byId = new Map(users.filter((user) => user !== null).map((user) => [user.id, user]));

  return NextResponse.json({
    comments: comments.map((comment) => {
      const author = byId.get(comment.authorId);
      const badges = (badgeMap.get(comment.authorId) ?? []).map((b) => ({
        id: b.id,
        label: b.label,
        tone: b.tone,
      }));
      return {
        id: comment.id,
        name: author?.name ?? comment.authorName,
        avatar: (author ? author.avatar : comment.authorAvatar) ?? null,
        badges,
        replyToId: comment.replyToId ?? null,
        replyToName: comment.replyToName ?? null,
        body: comment.body,
        createdAt: comment.createdAt,
        canDelete: Boolean(activeUser && (admin || comment.authorId === activeUser.id)),
      };
    }),
  });
}

export async function DELETE(request: Request) {
  const user = await getActiveUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  }

  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return NextResponse.json({ error: "缺少评论标识。" }, { status: 400 });
  }

  const comment = await getCommentById(id);
  if (!comment || comment.status === "deleted") {
    return NextResponse.json({ error: "评论不存在或已被删除。" }, { status: 404 });
  }

  if (!isAdminEmail(user.email) && comment.authorId !== user.id) {
    return NextResponse.json({ error: "没有权限删除这条评论。" }, { status: 403 });
  }

  await deleteComment(id);
  return NextResponse.json({ ok: true });
}
