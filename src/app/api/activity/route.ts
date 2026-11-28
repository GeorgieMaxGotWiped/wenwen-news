import { NextResponse } from "next/server";
import { categoryName } from "@/lib/categories";
import { getCommentCountsByPost, listRecentComments } from "@/lib/comments";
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
    .filter((comment) => postMap.has(comment.postSlug))
    .slice(0, 5);
  const authorIds = [...new Set(visibleComments.map((comment) => comment.authorId))];
  const users = await Promise.all(authorIds.map((id) => findUserById(id)));
  const userById = new Map(users.filter((u) => u !== null).map((u) => [u.id, u]));

  const recentComments = visibleComments.map((comment) => ({
    id: comment.id,
    postSlug: comment.postSlug,
    postTitle: postMap.get(comment.postSlug)!.title,
    authorName: userById.get(comment.authorId)?.name ?? comment.authorName,
    excerpt: summarize(comment.body),
    createdAt: comment.createdAt,
  }));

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
