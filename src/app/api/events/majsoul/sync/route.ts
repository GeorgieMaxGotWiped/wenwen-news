import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { getMajsoulConfig } from "@/lib/majsoul";
import { invalidateMajsoulTags, TAG_MAJSOUL_CONFIG, TAG_MAJSOUL_DATA } from "@/lib/majsoul-cache";
import { importParsedRecords, parseTournamentPayload } from "@/lib/majsoul-sync";
import { isMatchMode, type MajsoulMatchMode } from "@/lib/majsoul-types";

export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length > 0 && ab.length === bb.length && timingSafeEqual(ab, bb);
}

async function authorizeRequest(request: Request, configSecret: string): Promise<boolean> {
  const authHeader = request.headers.get("authorization") ?? "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const xSecret = request.headers.get("x-sync-secret")?.trim() ?? "";
  const token = bearer || xSecret;

  const envSecret = process.env.MAJSOUL_SYNC_SECRET?.trim() ?? "";
  if (token && ((configSecret && safeEqual(token, configSecret)) || (envSecret && safeEqual(token, envSecret)))) {
    return true;
  }

  const user = await getActiveUser();
  return Boolean(user && isAdminEmail(user.email));
}

export async function POST(request: Request) {
  const config = await getMajsoulConfig();
  const allowed = await authorizeRequest(request, config.syncWebhookSecret);
  if (!allowed) {
    return NextResponse.json({ error: "未授权的同步请求。" }, { status: 401 });
  }

  const rawBody = await request.text();
  if (!rawBody.trim()) {
    return NextResponse.json({ error: "请求体不能为空。" }, { status: 400 });
  }
  if (rawBody.length > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "同步数据过大（最大 5MB）。" }, { status: 413 });
  }

  const url = new URL(request.url);
  const modeParam = url.searchParams.get("mode")?.trim() ?? "";
  const defaultMode: MajsoulMatchMode = isMatchMode(modeParam)
    ? modeParam
    : config.syncDefaultMode;
  const sourceLabel = url.searchParams.get("source")?.trim() || "API 自动推送";

  const entries = parseTournamentPayload(rawBody, defaultMode);
  if (entries.length === 0) {
    return NextResponse.json(
      { error: "未能从数据中解析出有效对局记录，请检查 JSON 或 CSV 格式。" },
      { status: 400 },
    );
  }

  const { imported, skipped } = await importParsedRecords(config.season, entries, {
    triggerType: "webhook",
    sourceLabel,
  });

  invalidateMajsoulTags([TAG_MAJSOUL_DATA, TAG_MAJSOUL_CONFIG]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");

  return NextResponse.json({
    ok: true,
    season: config.season,
    totalParsed: entries.length,
    imported,
    skipped,
  });
}
