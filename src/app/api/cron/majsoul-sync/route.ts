import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { getMajsoulConfig } from "@/lib/majsoul";
import { invalidateMajsoulTags, TAG_MAJSOUL_CONFIG, TAG_MAJSOUL_DATA } from "@/lib/majsoul-cache";
import { runMajsoulSync } from "@/lib/majsoul-sync";

export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length > 0 && ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function GET(request: Request) {
  const config = await getMajsoulConfig();
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  const syncSecret = config.syncWebhookSecret;
  const tokenOk =
    Boolean(token) &&
    ((cronSecret && safeEqual(token, cronSecret)) || (syncSecret && safeEqual(token, syncSecret)));

  if (!tokenOk) {
    const user = await getActiveUser();
    if (!user || !isAdminEmail(user.email)) {
      return NextResponse.json({ error: "未授权。" }, { status: 401 });
    }
  }

  const result = await runMajsoulSync("cron");
  if (result.ok) {
    invalidateMajsoulTags([TAG_MAJSOUL_DATA, TAG_MAJSOUL_CONFIG]);
    revalidatePath("/events/majsoul", "layout");
    revalidatePath("/review/majsoul");
  }
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
