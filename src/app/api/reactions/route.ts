import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { banMessage, getActiveUser, getSessionState } from "@/lib/auth";
import { isValidPostSlug } from "@/lib/comments";
import { getMatchRecordById } from "@/lib/majsoul";
import { invalidateMajsoulTags, TAG_MAJSOUL_DATA } from "@/lib/majsoul-cache";
import { getAllPosts } from "@/lib/posts";
import { checkRateLimit, formatRetryAfter, getClientIpKey } from "@/lib/rate-limit";
import { getPostReactions, isReactionKey, togglePostReaction } from "@/lib/reactions";

export const dynamic = "force-dynamic";

const VISITOR_COOKIE = "wenwen_visitor";
const VISITOR_PATTERN = /^[a-f0-9]{24,64}$/;

async function readVisitorId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(VISITOR_COOKIE)?.value;
  return raw && VISITOR_PATTERN.test(raw) ? raw : null;
}

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  if (!isValidPostSlug(slug)) {
    return NextResponse.json({ error: "文章标识不正确。" }, { status: 400 });
  }

  const [user, visitorId] = await Promise.all([getActiveUser(), readVisitorId()]);
  const actorKey = user ? `u:${user.id}` : visitorId ? `g:${visitorId}` : null;
  const summary = await getPostReactions(slug, actorKey);
  return NextResponse.json(summary);
}

export async function POST(request: Request) {
  let payload: { slug?: unknown; reaction?: unknown };
  try {
    payload = (await request.json()) as { slug?: unknown; reaction?: unknown };
  } catch {
    return NextResponse.json({ error: "请求格式不正确。" }, { status: 400 });
  }

  const slug = typeof payload.slug === "string" ? payload.slug.trim() : "";
  const reaction = typeof payload.reaction === "string" ? payload.reaction.trim() : "";

  const isPost = getAllPosts().some((post) => post.slug === slug);
  let isHighlight = false;
  if (!isPost && /^ms-hl-[a-z0-9]+$/i.test(slug)) {
    const rec = await getMatchRecordById(slug.slice("ms-hl-".length));
    isHighlight = rec?.status === "approved";
  }

  if (!isValidPostSlug(slug) || (!isPost && !isHighlight)) {
    return NextResponse.json({ error: "目标内容不存在或已下线。" }, { status: 404 });
  }
  if (!isReactionKey(reaction)) {
    return NextResponse.json({ error: "表态类型不支持。" }, { status: 400 });
  }

  const state = await getSessionState();
  if (state.status === "banned") {
    return NextResponse.json({ error: banMessage(state.user) }, { status: 403 });
  }

  const ipKey = await getClientIpKey();
  const limit = await checkRateLimit(`react:ip:${ipKey}`, 30, 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `操作太频繁，请 ${formatRetryAfter(limit.retryAfterSec)}后再试。` },
      { status: 429 },
    );
  }

  let actorKey: string;
  let newVisitorId: string | null = null;
  if (state.status === "active") {
    actorKey = `u:${state.user.id}`;
  } else {
    const existing = await readVisitorId();
    if (existing) {
      actorKey = `g:${existing}`;
    } else {
      newVisitorId = randomBytes(16).toString("hex");
      actorKey = `g:${newVisitorId}`;
    }
  }

  const result = await togglePostReaction(slug, reaction, actorKey);
  if (isHighlight) {
    invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  }
  const response = NextResponse.json(result);
  if (newVisitorId) {
    response.cookies.set(VISITOR_COOKIE, newVisitorId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}
