import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { banMessage, getActiveUser, getSessionState } from "@/lib/auth";
import { castWwydVote, getWwydPuzzleViews } from "@/lib/majsoul";
import { invalidateMajsoulTags, TAG_MAJSOUL_WWYD } from "@/lib/majsoul-cache";
import { checkRateLimit, formatRetryAfter, getClientIpKey } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const VISITOR_COOKIE = "wenwen_visitor";
const VISITOR_PATTERN = /^[a-f0-9]{24,64}$/;

async function readVisitorId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(VISITOR_COOKIE)?.value;
  return raw && VISITOR_PATTERN.test(raw) ? raw : null;
}

export async function GET() {
  const [user, visitorId] = await Promise.all([getActiveUser(), readVisitorId()]);
  const actorKey = user ? `u:${user.id}` : visitorId ? `g:${visitorId}` : null;
  const puzzles = await getWwydPuzzleViews(actorKey, true);
  return NextResponse.json({ puzzles });
}

export async function POST(request: Request) {
  let payload: { puzzleId?: unknown; tile?: unknown };
  try {
    payload = (await request.json()) as { puzzleId?: unknown; tile?: unknown };
  } catch {
    return NextResponse.json({ error: "请求格式不正确。" }, { status: 400 });
  }

  const puzzleId = typeof payload.puzzleId === "string" ? payload.puzzleId.trim() : "";
  const tile = typeof payload.tile === "string" ? payload.tile.trim().toLowerCase() : "";
  if (!puzzleId || !tile) {
    return NextResponse.json({ error: "缺少题目或切牌选项。" }, { status: 400 });
  }

  const state = await getSessionState();
  if (state.status === "banned") {
    return NextResponse.json({ error: banMessage(state.user) }, { status: 403 });
  }

  const ipKey = await getClientIpKey();
  const limit = await checkRateLimit(`wwyd:ip:${ipKey}`, 30, 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `投票太频繁，请 ${formatRetryAfter(limit.retryAfterSec)}后再试。` },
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

  const updated = await castWwydVote(puzzleId, tile, actorKey);
  if (!updated) {
    return NextResponse.json({ error: "题目不存在或选项无效。" }, { status: 404 });
  }
  invalidateMajsoulTags([TAG_MAJSOUL_WWYD]);

  const response = NextResponse.json({ puzzle: updated });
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
