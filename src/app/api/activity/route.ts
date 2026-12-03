import { NextResponse } from "next/server";
import { categoryName } from "@/lib/categories";
import { getCommentCountsByPost, isEventCommentSlug, listRecentComments } from "@/lib/comments";
import { getAllPosts } from "@/lib/posts";
import { getReactionCountsByPost } from "@/lib/reactions";
import { findUserById } from "@/lib/users";

export const dynamic = "force-dynamic";

function summarize(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean;
}

export async function GET() {
  const posts = getAllPosts();
  const postMap = new Map(posts.map((post) => [post.slug, post]));

  const [comments, reactionCounts, commentCounts] = await Promise.all([
    listRecentComments(20),
    getReactionCountsByPost(),
    getCommentCountsByPost(),
  ]);

  const visibleComments = comments
    .filter((comment) => postMap.has(comment.postSlug) || isEventCommentSlug(comment.postSlug))
    .slice(0, 5);
  const authorIds = [...new Set(visibleComments.map((comment) => comment.authorId))];
  const users = await Promise.all(authorIds.map((id) => findUserById(id)));
  const userById = new Map(users.filter((u) => u !== null).map((u) => [u.id, u]));

  const recentComments = visibleComments.map((comment) => {
    const isEvent = isEventCommentSlug(comment.postSlug);
    return {
      id: comment.id,
      postSlug: comment.postSlug,
      postTitle: isEvent ? "「文文杯」雀魂校园赛" : postMap.get(comment.postSlug)!.title,
      href: isEvent
        ? `/events/majsoul/discuss#comment-${comment.id}`
        : `/posts/${comment.postSlug}#comment-${comment.id}`,
      authorName: userById.get(comment.authorId)?.name ?? comment.authorName,
      excerpt: summarize(comment.body),
      createdAt: comment.createdAt,
    };
  });

  const hotPosts = posts
    .map((post) => {
      const reactionCount = reactionCounts.get(post.slug) ?? 0;
      const commentCount = commentCounts.get(post.slug) ?? 0;
      return {
        slug: post.slug,
        title: post.title,
        date: post.date,
        categoryName: categoryName(post.category),
        reactionCount,
        commentCount,
        score: reactionCount + commentCount * 2,
      };
    })
    .filter((item) => item.reactionCount + item.commentCount > 0)
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
    .slice(0, 3)
    .map(({ slug, title, categoryName: category, reactionCount, commentCount }) => ({
      slug,
      title,
      categoryName: category,
      reactionCount,
      commentCount,
    }));

  return NextResponse.json({ recentComments, hotPosts });
}
