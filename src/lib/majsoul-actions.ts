"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { banMessage, getActiveUser, getSessionState, isAdminEmail } from "@/lib/auth";
import { grantUserBadge, revokeUserBadge } from "@/lib/badges";
import { syncMajsoulSiteEvent } from "@/lib/events";
import {
  createMatchRecord,
  createWwydPuzzle,
  deleteMatchRecord,
  deleteWwydPuzzle,
  getMajsoulConfig,
  getMatchRecordById,
  getUserRegistration,
  reviewMatchRecord,
  saveMajsoulConfig,
  setWwydPuzzleActive,
  upsertRegistration,
  withdrawRegistration,
} from "@/lib/majsoul";
import {
  invalidateMajsoulTags,
  TAG_MAJSOUL_CONFIG,
  TAG_MAJSOUL_DATA,
  TAG_MAJSOUL_WWYD,
  TAG_SITE_EVENTS,
} from "@/lib/majsoul-cache";
import {
  importParsedRecords,
  parseTournamentPayload,
  runMajsoulSync,
} from "@/lib/majsoul-sync";
import {
  isEventStatus,
  isMatchMode,
  isRankingRule,
  isThreePlayerMode,
  isValidTileCode,
  parseTileList,
  validatePaipuUrl,
  type BadgeTone,
  type MajsoulMatchMode,
} from "@/lib/majsoul-types";
import { checkRateLimit, formatRetryAfter } from "@/lib/rate-limit";
import { storeDelete, storePut } from "@/lib/store";
import { validateImageBuffer } from "@/lib/upload";
import { findUserById } from "@/lib/users";

const asString = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

export type ActionFeedback = {
  error?: string;
  ok?: boolean;
  message?: string;
};

export async function registerMajsoulAction(
  _prev: ActionFeedback,
  formData: FormData,
): Promise<ActionFeedback> {
  const state = await getSessionState();
  if (state.status === "guest") return { error: "请先登录站内账号再报名参赛。" };
  if (state.status === "banned") return { error: banMessage(state.user) };
  const user = state.user;

  const config = await getMajsoulConfig();
  const admin = isAdminEmail(user.email);
  if (!admin && config.status !== "signup" && config.status !== "ongoing") {
    return { error: "当前赛段暂未开放报名。" };
  }

  if (!admin) {
    const limit = await checkRateLimit(`ms:reg:${user.id}`, 8, 60 * 60 * 1000);
    if (!limit.ok) {
      return { error: `修改报名过于频繁，请 ${formatRetryAfter(limit.retryAfterSec)}后再试。` };
    }
  }

  const majsoulName = asString(formData.get("majsoulName")).trim();
  const majsoulUid = asString(formData.get("majsoulUid")).trim();
  const rankLabel = asString(formData.get("rankLabel")).trim().slice(0, 16);
  const note = asString(formData.get("note")).trim().slice(0, 80);

  if (majsoulName.length < 1 || majsoulName.length > 30) {
    return { error: "请填写雀魂游戏昵称（1 到 30 个字符）。" };
  }
  if (!/^\d{5,15}$/.test(majsoulUid)) {
    return { error: "雀魂数字 ID 应为 5 到 15 位纯数字（可在游戏内好友界面查看）。" };
  }

  await upsertRegistration({
    season: config.season,
    userId: user.id,
    majsoulName,
    majsoulUid,
    rankLabel: rankLabel || undefined,
    note: note || undefined,
  });

  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/profile");
  return { ok: true, message: "参赛信息已保存，祝武运昌隆！" };
}

export async function withdrawMajsoulAction(): Promise<void> {
  const user = await getActiveUser();
  if (!user) redirect("/login?next=/events/majsoul/register");
  const config = await getMajsoulConfig();
  await withdrawRegistration(config.season, user.id);
  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/profile");
  redirect("/events/majsoul/register");
}

export async function submitMajsoulRecordAction(
  _prev: ActionFeedback,
  formData: FormData,
): Promise<ActionFeedback> {
  const state = await getSessionState();
  if (state.status === "guest") return { error: "请先登录后再提报战绩或牌谱。" };
  if (state.status === "banned") return { error: banMessage(state.user) };
  const user = state.user;

  const config = await getMajsoulConfig();
  const admin = isAdminEmail(user.email);
  if (!admin && config.status !== "ongoing" && config.status !== "signup") {
    return { error: "当前赛段未开放战绩提交。" };
  }

  if (!admin) {
    const burst = await checkRateLimit(`ms:rec:burst:${user.id}`, 1, 60 * 1000);
    if (!burst.ok) {
      return { error: `提交太快了，请 ${formatRetryAfter(burst.retryAfterSec)}后再试。` };
    }
    const daily = await checkRateLimit(`ms:rec:day:${user.id}`, 15, 24 * 60 * 60 * 1000);
    if (!daily.ok) {
      return { error: `每天最多提报 15 条记录，请 ${formatRetryAfter(daily.retryAfterSec)}后再试。` };
    }
  }

  const registration = await getUserRegistration(config.season, user.id);
  const playerName =
    registration?.status === "approved"
      ? registration.majsoulName
      : asString(formData.get("playerName")).trim() || user.name;
  const majsoulUid =
    registration?.status === "approved"
      ? registration.majsoulUid
      : asString(formData.get("majsoulUid")).trim() || undefined;

  const rawMode = asString(formData.get("matchMode")).trim();
  if (!isMatchMode(rawMode)) return { error: "请选择对局模式。" };
  const matchMode: MajsoulMatchMode = rawMode;

  const placement = Number(asString(formData.get("placement")));
  const maxPlacement = isThreePlayerMode(matchMode) ? 3 : 4;
  if (!Number.isInteger(placement) || placement < 1 || placement > maxPlacement) {
    return { error: `顺位需为 1 到 ${maxPlacement} 的整数。` };
  }

  const rawScore = Number(asString(formData.get("rawScore")));
  if (!Number.isFinite(rawScore) || rawScore < -100000 || rawScore > 300000) {
    return { error: "终局点数范围异常，请核对后输入。" };
  }

  const paipuCheck = validatePaipuUrl(asString(formData.get("paipuUrl")));
  if (!paipuCheck.ok) return { error: paipuCheck.error };

  const highlightTitle = asString(formData.get("highlightTitle")).trim().slice(0, 60);
  const highlightNote = asString(formData.get("highlightNote")).trim().slice(0, 240);
  const isYakuman = formData.get("isYakuman") === "on";

  let screenshotUrl: string | undefined;
  const file = formData.get("screenshot");
  if (file instanceof File && file.size > 0) {
    if (file.size > 4 * 1024 * 1024) return { error: "结算截图不能超过 4MB。" };
    const buf = Buffer.from(await file.arrayBuffer());
    const validated = validateImageBuffer(buf, 4 * 1024 * 1024);
    if (!validated.ok) return { error: `截图${validated.error}` };
    const stored = await storePut(
      `majsoul/${randomUUID()}.${validated.ext}`,
      buf,
      validated.contentType,
    );
    screenshotUrl = stored.url;
  }

  if (!admin && !paipuCheck.url && !screenshotUrl) {
    return { error: "请至少提供雀魂官方牌谱链接或结算截图之一，以便编辑部核验。" };
  }

  await createMatchRecord({
    season: config.season,
    userId: user.id,
    playerName,
    majsoulUid,
    matchMode,
    placement,
    rawScore: Math.round(rawScore),
    paipuUrl: paipuCheck.url,
    screenshotUrl,
    highlightTitle: highlightTitle || (isYakuman ? "役满和牌瞬间！" : undefined),
    highlightNote: highlightNote || undefined,
    isYakuman,
    source: "player",
    status: admin ? "approved" : "pending",
  });

  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  return {
    ok: true,
    message: admin
      ? "战绩已直接录入并计入积分榜。"
      : "战绩/名场面已提交！编辑部核对大会室记录后将计入榜单。",
  };
}

// ===== 管理员操作 =====

export async function updateMajsoulConfigAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const season = asString(formData.get("season")).trim();
  const title = asString(formData.get("title")).trim();
  const subtitle = asString(formData.get("subtitle")).trim();
  const status = asString(formData.get("status")).trim();
  const lobbyCode = asString(formData.get("lobbyCode")).trim();
  const lobbyName = asString(formData.get("lobbyName")).trim();
  const scheduleText = asString(formData.get("scheduleText")).trim();
  const rankingRule = asString(formData.get("rankingRule")).trim();
  const announcement = asString(formData.get("announcement")).trim();
  const showHomeBanner = formData.get("showHomeBanner") === "on";
  const relatedSlugs = asString(formData.get("relatedPostSlugs"))
    .split(/[\s,，]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const saved = await saveMajsoulConfig({
    season: season || undefined,
    title: title || undefined,
    subtitle: subtitle || undefined,
    status: isEventStatus(status) ? status : undefined,
    lobbyCode,
    lobbyName: lobbyName || undefined,
    scheduleText: scheduleText || undefined,
    rankingRule: isRankingRule(rankingRule) ? rankingRule : undefined,
    announcement,
    showHomeBanner,
    relatedPostSlugs: relatedSlugs,
  });
  await syncMajsoulSiteEvent(saved);

  revalidatePath("/", "layout");
  revalidatePath("/events", "layout");
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=config_saved");
}

export async function approveMajsoulRecordAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  const ptStr = asString(formData.get("pt")).trim();
  const ptVal = ptStr ? Number(ptStr) : undefined;

  if (id) {
    await reviewMatchRecord(id, "approved", {
      pt: ptVal !== undefined && Number.isFinite(ptVal) ? ptVal : undefined,
    });
  }
  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=record_approved");
}

export async function rejectMajsoulRecordAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  const note = asString(formData.get("note")).trim().slice(0, 200);
  if (id) {
    await reviewMatchRecord(id, "rejected", { reviewNote: note });
  }
  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=record_rejected");
}

export async function deleteMajsoulRecordAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  if (id) {
    const existing = await getMatchRecordById(id);
    if (existing?.screenshotUrl) {
      await storeDelete(existing.screenshotUrl);
    }
    await deleteMatchRecord(id);
  }
  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=record_deleted");
}

export async function adminCreateMajsoulRecordAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const config = await getMajsoulConfig();
  const playerName = asString(formData.get("playerName")).trim().slice(0, 30);
  const majsoulUid = asString(formData.get("majsoulUid")).trim();
  const rawMode = asString(formData.get("matchMode")).trim();
  const matchMode: MajsoulMatchMode = isMatchMode(rawMode) ? rawMode : "4p_hanchan";
  const placement = Number(asString(formData.get("placement")));
  const rawScore = Number(asString(formData.get("rawScore")));
  const paipuUrl = asString(formData.get("paipuUrl")).trim();
  const highlightTitle = asString(formData.get("highlightTitle")).trim().slice(0, 60);
  const highlightNote = asString(formData.get("highlightNote")).trim().slice(0, 240);
  const isYakuman = formData.get("isYakuman") === "on";
  const userId = asString(formData.get("userId")).trim() || undefined;

  if (!playerName || !Number.isInteger(placement) || !Number.isFinite(rawScore)) {
    redirect("/review/majsoul?msg=invalid_record");
  }

  await createMatchRecord({
    season: config.season,
    userId,
    playerName,
    majsoulUid: majsoulUid || undefined,
    matchMode,
    placement: Math.max(1, Math.min(isThreePlayerMode(matchMode) ? 3 : 4, placement)),
    rawScore: Math.round(rawScore),
    paipuUrl: paipuUrl || undefined,
    highlightTitle: highlightTitle || (isYakuman ? "大会室役满达成！" : undefined),
    highlightNote: highlightNote || undefined,
    isYakuman,
    source: "admin",
    status: "approved",
  });

  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=record_created");
}

export async function adminBulkImportMajsoulAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const config = await getMajsoulConfig();
  const csvText = asString(formData.get("csvText"));
  const rawMode = asString(formData.get("defaultMode")).trim();
  const defaultMode: MajsoulMatchMode = isMatchMode(rawMode) ? rawMode : "4p_hanchan";

  const entries = parseTournamentPayload(csvText, defaultMode);
  const { imported, skipped } = await importParsedRecords(config.season, entries, {
    triggerType: "paste",
    sourceLabel: "后台文本批量导入",
  });

  invalidateMajsoulTags([TAG_MAJSOUL_DATA, TAG_MAJSOUL_CONFIG]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  redirect(`/review/majsoul?msg=imported&imported=${imported}&skipped=${skipped}`);
}

export async function updateMajsoulSyncConfigAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const autoSyncEnabled = formData.get("autoSyncEnabled") === "on";
  const contestUniqueId = asString(formData.get("contestUniqueId")).trim().slice(0, 16);
  const contestSeasonId = asString(formData.get("contestSeasonId")).trim().slice(0, 16);
  const contestApiHost = asString(formData.get("contestApiHost")).trim().slice(0, 200);
  const contestDashboardUrl = asString(formData.get("contestDashboardUrl")).trim().slice(0, 300);
  const newToken = asString(formData.get("contestDashboardToken")).trim().slice(0, 512);
  const clearToken = formData.get("clearContestToken") === "on";

  const syncSourceUrl = asString(formData.get("syncSourceUrl")).trim().slice(0, 500);
  const syncAuthHeader = asString(formData.get("syncAuthHeader")).trim().slice(0, 300);
  const intervalRaw = Number(asString(formData.get("syncIntervalMinutes")));
  const syncIntervalMinutes = Number.isFinite(intervalRaw)
    ? Math.max(5, Math.min(1440, Math.round(intervalRaw)))
    : 15;
  const rawMode = asString(formData.get("syncDefaultMode")).trim();
  const syncDefaultMode: MajsoulMatchMode = isMatchMode(rawMode) ? rawMode : "4p_hanchan";
  const regenSecret = formData.get("regenSecret") === "1";

  await saveMajsoulConfig({
    autoSyncEnabled,
    ...(contestUniqueId && /^\d{1,16}$/.test(contestUniqueId) ? { contestUniqueId } : {}),
    contestSeasonId: /^\d{0,16}$/.test(contestSeasonId) ? contestSeasonId : "",
    ...(contestApiHost && /^https?:\/\//i.test(contestApiHost) ? { contestApiHost } : {}),
    ...(contestDashboardUrl && /^https?:\/\//i.test(contestDashboardUrl) ? { contestDashboardUrl } : {}),
    ...(clearToken ? { contestDashboardToken: "" } : newToken ? { contestDashboardToken: newToken } : {}),
    syncSourceUrl: syncSourceUrl && /^https?:\/\//i.test(syncSourceUrl) ? syncSourceUrl : "",
    syncAuthHeader,
    syncIntervalMinutes,
    syncDefaultMode,
    ...(regenSecret ? { syncWebhookSecret: randomBytes(18).toString("hex") } : {}),
  });

  invalidateMajsoulTags([TAG_MAJSOUL_CONFIG]);
  revalidatePath("/review/majsoul");
  redirect(`/review/majsoul?msg=${regenSecret ? "secret_rotated" : "sync_config_saved"}`);
}

export async function adminRunRemoteSyncAction(): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const res = await runMajsoulSync("manual");
  invalidateMajsoulTags([TAG_MAJSOUL_DATA, TAG_MAJSOUL_CONFIG]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  if (!res.ok) {
    redirect(`/review/majsoul?msg=sync_error&detail=${encodeURIComponent(res.error ?? "同步失败")}`);
  }
  redirect(`/review/majsoul?msg=imported&imported=${res.imported}&skipped=${res.skipped}`);
}

export async function adminUploadSyncFileAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const file = formData.get("syncFile");
  if (!(file instanceof File) || file.size === 0) {
    redirect("/review/majsoul?msg=sync_error&detail=" + encodeURIComponent("请选择要导入的 CSV 或 JSON 文件。"));
  }
  if (file.size > 5 * 1024 * 1024) {
    redirect("/review/majsoul?msg=sync_error&detail=" + encodeURIComponent("文件过大，请控制在 5MB 以内。"));
  }

  const config = await getMajsoulConfig();
  const rawMode = asString(formData.get("defaultMode")).trim();
  const defaultMode: MajsoulMatchMode = isMatchMode(rawMode) ? rawMode : config.syncDefaultMode;
  const text = await file.text();
  const entries = parseTournamentPayload(text, defaultMode);

  if (entries.length === 0) {
    redirect(
      "/review/majsoul?msg=sync_error&detail=" +
        encodeURIComponent("未能解析出有效对局，请确认文件为雀魂大会室导出的 CSV 或 JSON。"),
    );
  }

  const { imported, skipped } = await importParsedRecords(config.season, entries, {
    triggerType: "file",
    sourceLabel: `文件导入 (${file.name.slice(0, 40)})`,
  });

  invalidateMajsoulTags([TAG_MAJSOUL_DATA, TAG_MAJSOUL_CONFIG]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/review/majsoul");
  redirect(`/review/majsoul?msg=imported&imported=${imported}&skipped=${skipped}`);
}

export async function adminCreateWwydAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const title = asString(formData.get("title")).trim().slice(0, 80);
  const roundInfo = asString(formData.get("roundInfo")).trim().slice(0, 80);
  const doraIndicator = asString(formData.get("doraIndicator")).trim().toLowerCase();
  const handTiles = parseTileList(asString(formData.get("handTiles")));
  const tsumoTile = asString(formData.get("tsumoTile")).trim().toLowerCase();
  const options = parseTileList(asString(formData.get("options")));
  const recommendedTile = asString(formData.get("recommendedTile")).trim().toLowerCase();
  const analysis = asString(formData.get("analysis")).trim().slice(0, 600);
  const isActive = formData.get("isActive") === "on";

  if (
    !title ||
    !roundInfo ||
    !isValidTileCode(doraIndicator) ||
    !isValidTileCode(tsumoTile) ||
    handTiles.length < 4 ||
    options.length < 2 ||
    !analysis
  ) {
    redirect("/review/majsoul?msg=wwyd_invalid");
  }

  const dedupOptions = [...new Set(options)].slice(0, 6);
  await createWwydPuzzle({
    title,
    roundInfo,
    doraIndicator,
    handTiles,
    tsumoTile,
    options: dedupOptions,
    recommendedTile: isValidTileCode(recommendedTile) ? recommendedTile : undefined,
    analysis,
    isActive,
  });

  invalidateMajsoulTags([TAG_MAJSOUL_WWYD]);
  revalidatePath("/events/majsoul/wwyd");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=wwyd_created");
}

export async function adminToggleWwydAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  const active = asString(formData.get("active")) === "1";
  if (id) {
    await setWwydPuzzleActive(id, active);
  }
  invalidateMajsoulTags([TAG_MAJSOUL_WWYD]);
  revalidatePath("/events/majsoul/wwyd");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=wwyd_updated");
}

export async function adminDeleteWwydAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  if (id) {
    await deleteWwydPuzzle(id);
  }
  invalidateMajsoulTags([TAG_MAJSOUL_WWYD]);
  revalidatePath("/events/majsoul/wwyd");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=wwyd_deleted");
}

export async function adminGrantBadgeAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const userId = asString(formData.get("userId")).trim();
  const label = asString(formData.get("label")).trim().slice(0, 32);
  const rawTone = asString(formData.get("tone")).trim();
  const tone: BadgeTone =
    rawTone === "jade" || rawTone === "crimson" ? rawTone : "gold";

  const target = userId ? await findUserById(userId) : null;
  if (!target || !label) {
    redirect("/review/majsoul?msg=badge_invalid");
  }

  await grantUserBadge({ userId: target.id, label, tone, eventKey: "majsoul" });
  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/profile");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=badge_granted");
}

export async function adminRevokeBadgeAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  if (id) {
    await revokeUserBadge(id);
  }
  invalidateMajsoulTags([TAG_MAJSOUL_DATA]);
  revalidatePath("/events/majsoul", "layout");
  revalidatePath("/profile");
  revalidatePath("/review/majsoul");
  redirect("/review/majsoul?msg=badge_revoked");
}
