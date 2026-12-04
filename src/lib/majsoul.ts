import { randomBytes } from "node:crypto";
import { getBadgesByUserIds } from "@/lib/badges";
import { getDatabase } from "@/lib/database";
import {
  calculateMajsoulPt,
  isEventStatus,
  isMatchMode,
  isRankingRule,
  isThreePlayerMode,
  type HighlightItem,
  type LeaderboardEntry,
  type MajsoulConfig,
  type MajsoulMatchMode,
  type MajsoulRankingRule,
  type MajsoulRecord,
  type MajsoulRecordStatus,
  type MajsoulRegistration,
  type UserBadge,
  type WwydPuzzle,
  type WwydPuzzleView,
} from "@/lib/majsoul-types";
import { getPostReactionsBatch } from "@/lib/reactions";

const CONFIG_KEY = "majsoul_event_config";

export const DEFAULT_MAJSOUL_CONFIG: MajsoulConfig = {
  season: "s1",
  title: "第一届「文文杯」泰中雀魂校园赛",
  subtitle: "文文。新闻特约 · 雀魂大会室自由积分赛",
  status: "ongoing",
  lobbyCode: "811391",
  lobbyName: "文文。新闻泰中大会室",
  scheduleText: "每周五晚 19:00–22:30 & 周末全天自由匹配",
  rankingRule: "best5",
  announcement:
    "大会室已开放！报名绑定雀魂 ID 后即可输入赛事码 811391 自由匹配；欢迎投稿役满与名场面牌谱，参与「文文何切」每日讨论。",
  showHomeBanner: true,
  relatedPostSlugs: [],
  autoSyncEnabled: true,
  syncSourceUrl: "",
  syncAuthHeader: "",
  syncIntervalMinutes: 15,
  syncDefaultMode: "4p_hanchan",
  syncWebhookSecret: "",
  contestUniqueId: "29700478",
  contestSeasonId: "",
  contestApiHost: "https://contest-gate-202411.maj-soul.com",
  contestDashboardUrl: "https://www.maj-soul.com/contest-dashboard/#/contest/29700478",
  contestDashboardToken: "",
  lastSyncAt: null,
  lastSyncSummary: null,
};

function sanitizeConfig(raw: Partial<MajsoulConfig>): MajsoulConfig {
  const interval = Number(raw.syncIntervalMinutes);
  return {
    season:
      typeof raw.season === "string" && /^[a-z0-9_-]{1,24}$/i.test(raw.season.trim())
        ? raw.season.trim().toLowerCase()
        : DEFAULT_MAJSOUL_CONFIG.season,
    title:
      typeof raw.title === "string" && raw.title.trim()
        ? raw.title.trim().slice(0, 60)
        : DEFAULT_MAJSOUL_CONFIG.title,
    subtitle:
      typeof raw.subtitle === "string" && raw.subtitle.trim()
        ? raw.subtitle.trim().slice(0, 100)
        : DEFAULT_MAJSOUL_CONFIG.subtitle,
    status:
      typeof raw.status === "string" && isEventStatus(raw.status)
        ? raw.status
        : DEFAULT_MAJSOUL_CONFIG.status,
    lobbyCode:
      typeof raw.lobbyCode === "string"
        ? raw.lobbyCode.trim().slice(0, 24)
        : DEFAULT_MAJSOUL_CONFIG.lobbyCode,
    lobbyName:
      typeof raw.lobbyName === "string" && raw.lobbyName.trim()
        ? raw.lobbyName.trim().slice(0, 48)
        : DEFAULT_MAJSOUL_CONFIG.lobbyName,
    scheduleText:
      typeof raw.scheduleText === "string" && raw.scheduleText.trim()
        ? raw.scheduleText.trim().slice(0, 120)
        : DEFAULT_MAJSOUL_CONFIG.scheduleText,
    rankingRule:
      typeof raw.rankingRule === "string" && isRankingRule(raw.rankingRule)
        ? raw.rankingRule
        : DEFAULT_MAJSOUL_CONFIG.rankingRule,
    announcement:
      typeof raw.announcement === "string"
        ? raw.announcement.trim().slice(0, 400)
        : DEFAULT_MAJSOUL_CONFIG.announcement,
    showHomeBanner:
      typeof raw.showHomeBanner === "boolean"
        ? raw.showHomeBanner
        : DEFAULT_MAJSOUL_CONFIG.showHomeBanner,
    relatedPostSlugs: Array.isArray(raw.relatedPostSlugs)
      ? raw.relatedPostSlugs
          .map((s) => (typeof s === "string" ? s.trim() : ""))
          .filter(Boolean)
          .slice(0, 10)
      : [],
    autoSyncEnabled: Boolean(raw.autoSyncEnabled),
    syncSourceUrl:
      typeof raw.syncSourceUrl === "string" ? raw.syncSourceUrl.trim().slice(0, 500) : "",
    syncAuthHeader:
      typeof raw.syncAuthHeader === "string" ? raw.syncAuthHeader.trim().slice(0, 300) : "",
    syncIntervalMinutes: Number.isFinite(interval)
      ? Math.max(5, Math.min(1440, Math.round(interval)))
      : 15,
    syncDefaultMode:
      typeof raw.syncDefaultMode === "string" && isMatchMode(raw.syncDefaultMode)
        ? raw.syncDefaultMode
        : "4p_hanchan",
    syncWebhookSecret:
      typeof raw.syncWebhookSecret === "string" ? raw.syncWebhookSecret.trim().slice(0, 128) : "",
    contestUniqueId:
      typeof raw.contestUniqueId === "string" && /^\d{1,16}$/.test(raw.contestUniqueId.trim())
        ? raw.contestUniqueId.trim()
        : DEFAULT_MAJSOUL_CONFIG.contestUniqueId,
    contestSeasonId:
      typeof raw.contestSeasonId === "string" && /^\d{0,16}$/.test(raw.contestSeasonId.trim())
        ? raw.contestSeasonId.trim()
        : "",
    contestApiHost:
      typeof raw.contestApiHost === "string" && /^https?:\/\//i.test(raw.contestApiHost.trim())
        ? raw.contestApiHost.trim().replace(/\/+$/, "").slice(0, 200)
        : DEFAULT_MAJSOUL_CONFIG.contestApiHost,
    contestDashboardUrl:
      typeof raw.contestDashboardUrl === "string" &&
      /^https?:\/\//i.test(raw.contestDashboardUrl.trim())
        ? raw.contestDashboardUrl.trim().slice(0, 300)
        : DEFAULT_MAJSOUL_CONFIG.contestDashboardUrl,
    contestDashboardToken:
      typeof raw.contestDashboardToken === "string"
        ? raw.contestDashboardToken.trim().slice(0, 512)
        : "",
    lastSyncAt: typeof raw.lastSyncAt === "string" && raw.lastSyncAt ? raw.lastSyncAt : null,
    lastSyncSummary:
      typeof raw.lastSyncSummary === "string" && raw.lastSyncSummary
        ? raw.lastSyncSummary.slice(0, 200)
        : null,
  };
}

export async function getMajsoulConfig(): Promise<MajsoulConfig> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT value FROM site_config WHERE key = ? LIMIT 1",
    args: [CONFIG_KEY],
  });
  const raw = result.rows[0]?.value;
  let config: MajsoulConfig;
  if (typeof raw !== "string" || !raw) {
    config = { ...DEFAULT_MAJSOUL_CONFIG };
  } else {
    try {
      config = sanitizeConfig(JSON.parse(raw) as Partial<MajsoulConfig>);
    } catch {
      config = { ...DEFAULT_MAJSOUL_CONFIG };
    }
  }
  if (!config.syncWebhookSecret) {
    config = { ...config, syncWebhookSecret: randomBytes(18).toString("hex") };
    await db.execute({
      sql: `INSERT INTO site_config (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [CONFIG_KEY, JSON.stringify(config), new Date().toISOString()],
    });
  }
  return config;
}

export async function saveMajsoulConfig(next: Partial<MajsoulConfig>): Promise<MajsoulConfig> {
  const current = await getMajsoulConfig();
  const merged = sanitizeConfig({ ...current, ...next });
  const db = await getDatabase();
  await db.execute({
    sql: `INSERT INTO site_config (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    args: [CONFIG_KEY, JSON.stringify(merged), new Date().toISOString()],
  });
  return merged;
}

function toRegistration(row: Record<string, unknown>): MajsoulRegistration {
  const rawStatus = String(row.status ?? "approved");
  return {
    season: String(row.season),
    userId: String(row.user_id),
    majsoulName: String(row.majsoul_name),
    majsoulUid: String(row.majsoul_uid),
    rankLabel: row.rank_label == null ? undefined : String(row.rank_label),
    note: row.note == null ? undefined : String(row.note),
    status: rawStatus === "withdrawn" ? "withdrawn" : "approved",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    userName: row.user_name == null ? undefined : String(row.user_name),
    userAvatar: row.user_avatar == null ? null : String(row.user_avatar),
  };
}

export async function getUserRegistration(
  season: string,
  userId: string,
): Promise<MajsoulRegistration | null> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: `SELECT r.*, u.name AS user_name, u.avatar AS user_avatar
      FROM majsoul_registrations r
      LEFT JOIN users u ON u.id = r.user_id
      WHERE r.season = ? AND r.user_id = ?
      LIMIT 1`,
    args: [season, userId],
  });
  const row = result.rows[0];
  return row ? toRegistration(row) : null;
}

export async function listRegistrations(
  season: string,
  includeWithdrawn = false,
): Promise<MajsoulRegistration[]> {
  const db = await getDatabase();
  const sql = includeWithdrawn
    ? `SELECT r.*, u.name AS user_name, u.avatar AS user_avatar
       FROM majsoul_registrations r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.season = ?
       ORDER BY r.created_at DESC`
    : `SELECT r.*, u.name AS user_name, u.avatar AS user_avatar
       FROM majsoul_registrations r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.season = ? AND r.status = 'approved'
       ORDER BY r.created_at DESC`;
  const result = await db.execute({ sql, args: [season] });
  const regs = result.rows.map(toRegistration);
  const badgeMap = await getBadgesByUserIds(regs.map((r) => r.userId));
  return regs.map((reg) => ({
    ...reg,
    badges: badgeMap.get(reg.userId) ?? [],
  }));
}

export async function upsertRegistration(input: {
  season: string;
  userId: string;
  majsoulName: string;
  majsoulUid: string;
  rankLabel?: string;
  note?: string;
}): Promise<MajsoulRegistration> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO majsoul_registrations
      (season, user_id, majsoul_name, majsoul_uid, rank_label, note, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?)
      ON CONFLICT(season, user_id) DO UPDATE SET
        majsoul_name = excluded.majsoul_name,
        majsoul_uid = excluded.majsoul_uid,
        rank_label = excluded.rank_label,
        note = excluded.note,
        status = 'approved',
        updated_at = excluded.updated_at`,
    args: [
      input.season,
      input.userId,
      input.majsoulName,
      input.majsoulUid,
      input.rankLabel || null,
      input.note || null,
      now,
      now,
    ],
  });
  const saved = await getUserRegistration(input.season, input.userId);
  return saved!;
}

export async function withdrawRegistration(season: string, userId: string): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: `UPDATE majsoul_registrations
      SET status = 'withdrawn', updated_at = ?
      WHERE season = ? AND user_id = ? AND status != 'withdrawn'`,
    args: [new Date().toISOString(), season, userId],
  });
  return result.rowsAffected > 0;
}

function toRecord(row: Record<string, unknown>): MajsoulRecord {
  const rawMode = String(row.match_mode ?? "4p_hanchan");
  const matchMode: MajsoulMatchMode = isMatchMode(rawMode) ? rawMode : "4p_hanchan";
  const rawStatus = String(row.status ?? "pending");
  const status: MajsoulRecordStatus =
    rawStatus === "approved" || rawStatus === "rejected" ? rawStatus : "pending";
  return {
    id: String(row.id),
    season: String(row.season),
    userId: row.user_id == null ? undefined : String(row.user_id),
    playerName: String(row.player_name),
    majsoulUid: row.majsoul_uid == null ? undefined : String(row.majsoul_uid),
    matchMode,
    placement: Number(row.placement) || 1,
    rawScore: Number(row.raw_score) || 0,
    pt: Number(row.pt) || 0,
    paipuUrl: row.paipu_url == null ? undefined : String(row.paipu_url),
    screenshotUrl: row.screenshot_url == null ? undefined : String(row.screenshot_url),
    highlightTitle: row.highlight_title == null ? undefined : String(row.highlight_title),
    highlightNote: row.highlight_note == null ? undefined : String(row.highlight_note),
    isYakuman: Number(row.is_yakuman) === 1,
    source: String(row.source) === "admin" ? "admin" : "player",
    status,
    reviewNote: row.review_note == null ? undefined : String(row.review_note),
    createdAt: String(row.created_at),
    reviewedAt: row.reviewed_at == null ? undefined : String(row.reviewed_at),
  };
}

export async function getMatchRecordById(id: string): Promise<MajsoulRecord | null> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT * FROM majsoul_records WHERE id = ? LIMIT 1",
    args: [id],
  });
  const row = result.rows[0];
  return row ? toRecord(row) : null;
}

export async function listMatchRecords(
  season: string,
  options?: { status?: MajsoulRecordStatus; userId?: string; limit?: number },
): Promise<MajsoulRecord[]> {
  const db = await getDatabase();
  const conditions = ["season = ?"];
  const args: Array<string | number> = [season];

  if (options?.status) {
    conditions.push("status = ?");
    args.push(options.status);
  }
  if (options?.userId) {
    conditions.push("user_id = ?");
    args.push(options.userId);
  }

  const limit = options?.limit ?? 200;
  args.push(limit);

  const result = await db.execute({
    sql: `SELECT * FROM majsoul_records
      WHERE ${conditions.join(" AND ")}
      ORDER BY created_at DESC
      LIMIT ?`,
    args,
  });
  return result.rows.map(toRecord);
}

export async function createMatchRecord(input: {
  season: string;
  userId?: string;
  playerName: string;
  majsoulUid?: string;
  matchMode: MajsoulMatchMode;
  placement: number;
  rawScore: number;
  pt?: number;
  paipuUrl?: string;
  screenshotUrl?: string;
  highlightTitle?: string;
  highlightNote?: string;
  isYakuman?: boolean;
  source?: "player" | "admin";
  status?: MajsoulRecordStatus;
}): Promise<MajsoulRecord> {
  const pt =
    typeof input.pt === "number" && Number.isFinite(input.pt)
      ? Math.round(input.pt * 10) / 10
      : calculateMajsoulPt(input.matchMode, input.placement, input.rawScore);
  const status: MajsoulRecordStatus = input.status ?? "pending";
  const now = new Date().toISOString();
  const record: MajsoulRecord = {
    id: `m${Date.now().toString(36)}${randomBytes(3).toString("hex")}`,
    season: input.season,
    userId: input.userId,
    playerName: input.playerName.trim(),
    majsoulUid: input.majsoulUid?.trim() || undefined,
    matchMode: input.matchMode,
    placement: input.placement,
    rawScore: input.rawScore,
    pt,
    paipuUrl: input.paipuUrl?.trim() || undefined,
    screenshotUrl: input.screenshotUrl?.trim() || undefined,
    highlightTitle: input.highlightTitle?.trim() || undefined,
    highlightNote: input.highlightNote?.trim() || undefined,
    isYakuman: Boolean(input.isYakuman),
    source: input.source ?? "player",
    status,
    createdAt: now,
    reviewedAt: status === "approved" ? now : undefined,
  };

  const db = await getDatabase();
  await db.execute({
    sql: `INSERT INTO majsoul_records
      (id, season, user_id, player_name, majsoul_uid, match_mode, placement, raw_score, pt,
       paipu_url, screenshot_url, highlight_title, highlight_note, is_yakuman, source,
       status, review_note, created_at, reviewed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    args: [
      record.id,
      record.season,
      record.userId ?? null,
      record.playerName,
      record.majsoulUid ?? null,
      record.matchMode,
      record.placement,
      record.rawScore,
      record.pt,
      record.paipuUrl ?? null,
      record.screenshotUrl ?? null,
      record.highlightTitle ?? null,
      record.highlightNote ?? null,
      record.isYakuman ? 1 : 0,
      record.source,
      record.status,
      record.createdAt,
      record.reviewedAt ?? null,
    ],
  });
  return record;
}

export async function reviewMatchRecord(
  id: string,
  decision: "approved" | "rejected",
  options?: { pt?: number; reviewNote?: string },
): Promise<boolean> {
  const db = await getDatabase();
  const existing = await getMatchRecordById(id);
  if (!existing) return false;

  const pt =
    typeof options?.pt === "number" && Number.isFinite(options.pt)
      ? Math.round(options.pt * 10) / 10
      : existing.pt;
  const result = await db.execute({
    sql: `UPDATE majsoul_records
      SET status = ?, pt = ?, review_note = ?, reviewed_at = ?
      WHERE id = ?`,
    args: [
      decision,
      pt,
      options?.reviewNote?.trim() || null,
      new Date().toISOString(),
      id,
    ],
  });
  return result.rowsAffected > 0;
}

export async function deleteMatchRecord(id: string): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "DELETE FROM majsoul_records WHERE id = ?",
    args: [id],
  });
  return result.rowsAffected > 0;
}

type LeaderboardDataset = {
  all: LeaderboardEntry[];
  fourPlayer: LeaderboardEntry[];
  threePlayer: LeaderboardEntry[];
};

function buildLeaderboardFromRows(
  records: MajsoulRecord[],
  regs: MajsoulRegistration[],
  avatarMap: Map<string, string | null>,
  badgeMap: Map<string, UserBadge[]>,
  rankingRule: MajsoulRankingRule,
): LeaderboardEntry[] {
  const regByUserId = new Map(regs.map((r) => [r.userId, r]));
  const regByUid = new Map(regs.map((r) => [r.majsoulUid, r]));
  const regByName = new Map(regs.map((r) => [r.majsoulName.trim().toLowerCase(), r]));

  type Bucket = {
    key: string;
    userId?: string;
    playerName: string;
    majsoulUid?: string;
    avatar?: string | null;
    rankLabel?: string;
    badges: UserBadge[];
    records: MajsoulRecord[];
  };

  const buckets = new Map<string, Bucket>();

  for (const rec of records) {
    const matchedReg =
      (rec.userId ? regByUserId.get(rec.userId) : undefined) ??
      (rec.majsoulUid ? regByUid.get(rec.majsoulUid) : undefined) ??
      regByName.get(rec.playerName.trim().toLowerCase());

    const resolvedUserId = rec.userId ?? matchedReg?.userId;
    const key = resolvedUserId
      ? `u:${resolvedUserId}`
      : rec.majsoulUid
        ? `uid:${rec.majsoulUid}`
        : `name:${rec.playerName.trim().toLowerCase()}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        userId: resolvedUserId,
        playerName: matchedReg?.majsoulName ?? rec.playerName,
        majsoulUid: matchedReg?.majsoulUid ?? rec.majsoulUid,
        avatar: matchedReg ? matchedReg.userAvatar ?? null : resolvedUserId ? avatarMap.get(resolvedUserId) ?? null : null,
        rankLabel: matchedReg?.rankLabel,
        badges: resolvedUserId ? badgeMap.get(resolvedUserId) ?? [] : [],
        records: [],
      };
      buckets.set(key, bucket);
    }
    bucket.records.push(rec);
  }

  const maxGames = rankingRule === "best5" ? 5 : rankingRule === "best3" ? 3 : Infinity;
  const entries: LeaderboardEntry[] = [];

  for (const bucket of buckets.values()) {
    const sortedPts = bucket.records.map((r) => r.pt).sort((a, b) => b - a);
    const validSlice = Number.isFinite(maxGames) ? sortedPts.slice(0, maxGames) : sortedPts;
    const validPt = Math.round(validSlice.reduce((sum, v) => sum + v, 0) * 10) / 10;
    const totalPt = Math.round(sortedPts.reduce((sum, v) => sum + v, 0) * 10) / 10;

    const placements: [number, number, number, number] = [0, 0, 0, 0];
    let placementSum = 0;
    let yakumanCount = 0;
    for (const rec of bucket.records) {
      const idx = Math.max(0, Math.min(3, rec.placement - 1));
      placements[idx] += 1;
      placementSum += rec.placement;
      if (rec.isYakuman) yakumanCount += 1;
    }
    const games = bucket.records.length;
    const avgPlacement = Math.round((placementSum / games) * 100) / 100;
    const topRate = Math.round((placements[0] / games) * 100);

    entries.push({
      key: bucket.key,
      userId: bucket.userId,
      playerName: bucket.playerName,
      majsoulUid: bucket.majsoulUid,
      avatar: bucket.avatar,
      rankLabel: bucket.rankLabel,
      badges: bucket.badges,
      games,
      validGames: validSlice.length,
      validPt,
      totalPt,
      avgPlacement,
      topRate,
      placements,
      yakumanCount,
      bestSinglePt: sortedPts[0] ?? 0,
    });
  }

  entries.sort(
    (a, b) =>
      b.validPt - a.validPt ||
      a.avgPlacement - b.avgPlacement ||
      b.games - a.games ||
      a.playerName.localeCompare(b.playerName, "zh-CN"),
  );

  return entries;
}

export async function computeAllLeaderboards(
  season: string,
  rankingRule: MajsoulRankingRule,
): Promise<LeaderboardDataset> {
  const db = await getDatabase();
  const [recordsRes, regsRes] = await db.batch(
    [
      {
        sql: "SELECT * FROM majsoul_records WHERE season = ? AND status = 'approved' ORDER BY created_at DESC",
        args: [season],
      },
      {
        sql: `SELECT r.*, u.name AS user_name, u.avatar AS user_avatar
          FROM majsoul_registrations r
          LEFT JOIN users u ON u.id = r.user_id
          WHERE r.season = ? AND r.status = 'approved'
          ORDER BY r.created_at DESC`,
        args: [season],
      },
    ],
    "read",
  );

  const allRecords = recordsRes.rows.map(toRecord);
  const regs = regsRes.rows.map(toRegistration);
  const regUserIds = new Set(regs.map((r) => r.userId));
  const recordUserIds = allRecords.map((r) => r.userId).filter((id): id is string => Boolean(id));
  const allUserIds = [...new Set([...regUserIds, ...recordUserIds])];
  const missingAvatarIds = recordUserIds.filter((id) => !regUserIds.has(id));

  const [badgeMap, usersRes] = await Promise.all([
    getBadgesByUserIds(allUserIds),
    missingAvatarIds.length > 0
      ? db.execute({
          sql: `SELECT id, avatar FROM users WHERE id IN (${missingAvatarIds.map(() => "?").join(", ")})`,
          args: missingAvatarIds,
        })
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);

  const avatarMap = new Map(
    usersRes.rows.map((r) => [String(r.id), r.avatar == null ? null : String(r.avatar)]),
  );

  return {
    all: buildLeaderboardFromRows(allRecords, regs, avatarMap, badgeMap, rankingRule),
    fourPlayer: buildLeaderboardFromRows(
      allRecords.filter((r) => !isThreePlayerMode(r.matchMode)),
      regs,
      avatarMap,
      badgeMap,
      rankingRule,
    ),
    threePlayer: buildLeaderboardFromRows(
      allRecords.filter((r) => isThreePlayerMode(r.matchMode)),
      regs,
      avatarMap,
      badgeMap,
      rankingRule,
    ),
  };
}

export async function computeLeaderboard(
  season: string,
  rankingRule: MajsoulRankingRule,
  modeFilter: "all" | "4p" | "3p" = "all",
): Promise<LeaderboardEntry[]> {
  const data = await computeAllLeaderboards(season, rankingRule);
  if (modeFilter === "4p") return data.fourPlayer;
  if (modeFilter === "3p") return data.threePlayer;
  return data.all;
}

export async function listHighlights(
  season: string,
  actorKey?: string | null,
  limit = 24,
): Promise<HighlightItem[]> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: `SELECT r.*, u.avatar AS user_avatar
      FROM majsoul_records r
      LEFT JOIN users u ON u.id = r.user_id
      WHERE r.season = ? AND r.status = 'approved'
        AND ((r.highlight_title IS NOT NULL AND TRIM(r.highlight_title) != '') OR r.is_yakuman = 1)
      ORDER BY r.is_yakuman DESC, r.created_at DESC
      LIMIT ?`,
    args: [season, limit],
  });

  const rows = result.rows;
  if (rows.length === 0) return [];

  const records = rows.map(toRecord);
  const userIds = records.map((r) => r.userId).filter((id): id is string => Boolean(id));
  const slugs = records.map((r) => `ms-hl-${r.id}`);

  const [badgeMap, reactionsBySlug] = await Promise.all([
    getBadgesByUserIds(userIds),
    getPostReactionsBatch(slugs, actorKey),
  ]);

  return rows.map((row, idx) => {
    const rec = records[idx];
    const summary = reactionsBySlug[`ms-hl-${rec.id}`] ?? {
      counts: { good: 0, scoop: 0, resonate: 0 },
      mine: [],
    };
    return {
      ...rec,
      avatar: row.user_avatar == null ? null : String(row.user_avatar),
      badges: rec.userId ? badgeMap.get(rec.userId) ?? [] : [],
      reactionCounts: summary.counts,
      myReactions: summary.mine,
    };
  });
}

export async function getMyReactionsForSlugs(
  slugs: string[],
  actorKey: string,
): Promise<Record<string, Array<"good" | "scoop" | "resonate">>> {
  const batch = await getPostReactionsBatch(slugs, actorKey);
  const out: Record<string, Array<"good" | "scoop" | "resonate">> = {};
  for (const [slug, summary] of Object.entries(batch)) {
    out[slug] = summary.mine;
  }
  return out;
}

const DEFAULT_WWYD_PUZZLES: Array<Omit<WwydPuzzle, "id" | "createdAt">> = [
  {
    title: "东二局中盘两向听的速度与打点抉择",
    roundInfo: "东二局 0本场 · 南家 · 6巡目",
    doraIndicator: "4p",
    handTiles: ["2m", "3m", "4m", "5m", "0m", "3p", "4p", "5p", "6p", "7s", "8s", "9s", "1z"],
    tsumoTile: "6m",
    options: ["1z", "3p", "6p", "5m"],
    recommendedTile: "1z",
    analysis:
      "手牌已有万子 234506 延伸形与四连形 3456p，切出孤张字牌「东（1z）」可直接听牌或保持最宽进张（147m、258p），赤五万与宝牌 5p（指示牌 4p）均已稳妥保留，兼顾速度与高打点。",
    isActive: true,
  },
  {
    title: "南三局微差二位的立直与默听判断",
    roundInfo: "南三局 1本场 · 西家 · 9巡目",
    doraIndicator: "7s",
    handTiles: ["1m", "2m", "3m", "4p", "5p", "0p", "6p", "7p", "3s", "4s", "5s", "8s", "8s"],
    tsumoTile: "9s",
    options: ["9s", "4p", "7p", "8s"],
    recommendedTile: "9s",
    analysis:
      "手牌已成型两面听牌 36p（四五赤五六七筒切掉摸来的 9s 即立直/默听），保留断幺九潜力与赤宝牌，打点足够直接抢占一位。",
    isActive: true,
  },
];

function toWwydPuzzle(row: Record<string, unknown>): WwydPuzzle {
  let options: string[] = [];
  try {
    const parsed = JSON.parse(String(row.options_json ?? "[]"));
    if (Array.isArray(parsed)) {
      options = parsed.map((v) => String(v));
    }
  } catch {
    options = [];
  }
  return {
    id: String(row.id),
    title: String(row.title),
    roundInfo: String(row.round_info),
    doraIndicator: String(row.dora_indicator),
    handTiles: String(row.hand_tiles)
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean),
    tsumoTile: String(row.tsumo_tile),
    options,
    recommendedTile: row.recommended_tile == null ? undefined : String(row.recommended_tile),
    analysis: String(row.analysis),
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at),
  };
}

const globalWwyd = globalThis as typeof globalThis & {
  __wenwenWwydSeeded?: Promise<void>;
};

export async function ensureSeededWwydPuzzles(): Promise<void> {
  if (!globalWwyd.__wenwenWwydSeeded) {
    globalWwyd.__wenwenWwydSeeded = (async () => {
      const db = await getDatabase();
      const countRes = await db.execute("SELECT COUNT(*) AS cnt FROM majsoul_wwyd_puzzles");
      if ((Number(countRes.rows[0]?.cnt) || 0) > 0) return;

      const baseTime = Date.now();
      const statements = DEFAULT_WWYD_PUZZLES.map((p, i) => ({
        sql: `INSERT OR IGNORE INTO majsoul_wwyd_puzzles
          (id, title, round_info, dora_indicator, hand_tiles, tsumo_tile, options_json, recommended_tile, analysis, is_active, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          `wwyd-seed-${i + 1}`,
          p.title,
          p.roundInfo,
          p.doraIndicator,
          p.handTiles.join(" "),
          p.tsumoTile,
          JSON.stringify(p.options),
          p.recommendedTile ?? null,
          p.analysis,
          p.isActive ? 1 : 0,
          new Date(baseTime - i * 60000).toISOString(),
        ],
      }));
      await db.batch(statements, "write");
    })().catch((err) => {
      globalWwyd.__wenwenWwydSeeded = undefined;
      throw err;
    });
  }
  return globalWwyd.__wenwenWwydSeeded;
}

export async function getMyWwydVotes(
  puzzleIds: string[],
  actorKey: string,
): Promise<Record<string, string>> {
  if (puzzleIds.length === 0 || !actorKey) return {};
  const db = await getDatabase();
  const placeholders = puzzleIds.map(() => "?").join(", ");
  const res = await db.execute({
    sql: `SELECT puzzle_id, tile
      FROM majsoul_wwyd_votes
      WHERE puzzle_id IN (${placeholders}) AND actor_key = ?`,
    args: [...puzzleIds, actorKey],
  });
  const out: Record<string, string> = {};
  for (const row of res.rows) {
    out[String(row.puzzle_id)] = String(row.tile);
  }
  return out;
}

export async function listWwydPuzzles(onlyActive = false): Promise<WwydPuzzle[]> {
  await ensureSeededWwydPuzzles();
  const db = await getDatabase();
  const sql = onlyActive
    ? "SELECT * FROM majsoul_wwyd_puzzles WHERE is_active = 1 ORDER BY created_at DESC"
    : "SELECT * FROM majsoul_wwyd_puzzles ORDER BY is_active DESC, created_at DESC";
  const result = await db.execute(sql);
  return result.rows.map(toWwydPuzzle);
}

export async function getWwydPuzzleViews(
  actorKey?: string | null,
  onlyActive = true,
): Promise<WwydPuzzleView[]> {
  const puzzles = await listWwydPuzzles(onlyActive);
  if (puzzles.length === 0) return [];

  const db = await getDatabase();
  const ids = puzzles.map((p) => p.id);
  const placeholders = ids.map(() => "?").join(", ");

  const [countsRes, myVotesRes] = await Promise.all([
    db.execute({
      sql: `SELECT puzzle_id, tile, COUNT(*) AS cnt
        FROM majsoul_wwyd_votes
        WHERE puzzle_id IN (${placeholders})
        GROUP BY puzzle_id, tile`,
      args: ids,
    }),
    actorKey
      ? db.execute({
          sql: `SELECT puzzle_id, tile
            FROM majsoul_wwyd_votes
            WHERE puzzle_id IN (${placeholders}) AND actor_key = ?`,
          args: [...ids, actorKey],
        })
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);

  const votesMap = new Map<string, Record<string, number>>();
  for (const row of countsRes.rows) {
    const pid = String(row.puzzle_id);
    const tile = String(row.tile);
    const cnt = Number(row.cnt) || 0;
    const entry = votesMap.get(pid) ?? {};
    entry[tile] = cnt;
    votesMap.set(pid, entry);
  }

  const myMap = new Map<string, string>();
  for (const row of myVotesRes.rows) {
    myMap.set(String(row.puzzle_id), String(row.tile));
  }

  return puzzles.map((puzzle) => {
    const rawVotes = votesMap.get(puzzle.id) ?? {};
    const votesByTile: Record<string, number> = {};
    let totalVotes = 0;
    for (const option of puzzle.options) {
      const count = rawVotes[option] ?? 0;
      votesByTile[option] = count;
      totalVotes += count;
    }
    return {
      ...puzzle,
      totalVotes,
      votesByTile,
      myVote: myMap.get(puzzle.id) ?? null,
    };
  });
}

export async function castWwydVote(
  puzzleId: string,
  tile: string,
  actorKey: string,
): Promise<WwydPuzzleView | null> {
  await ensureSeededWwydPuzzles();
  const db = await getDatabase();
  const puzzleRes = await db.execute({
    sql: "SELECT * FROM majsoul_wwyd_puzzles WHERE id = ? LIMIT 1",
    args: [puzzleId],
  });
  const row = puzzleRes.rows[0];
  if (!row) return null;
  const puzzle = toWwydPuzzle(row);
  if (!puzzle.options.includes(tile)) return null;

  await db.execute({
    sql: `INSERT INTO majsoul_wwyd_votes (puzzle_id, actor_key, tile, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(puzzle_id, actor_key) DO UPDATE SET
        tile = excluded.tile,
        created_at = excluded.created_at`,
    args: [puzzleId, actorKey, tile, new Date().toISOString()],
  });

  const views = await getWwydPuzzleViews(actorKey, false);
  return views.find((v) => v.id === puzzleId) ?? null;
}

export async function createWwydPuzzle(input: {
  title: string;
  roundInfo: string;
  doraIndicator: string;
  handTiles: string[];
  tsumoTile: string;
  options: string[];
  recommendedTile?: string;
  analysis: string;
  isActive?: boolean;
}): Promise<WwydPuzzle> {
  const db = await getDatabase();
  const puzzle: WwydPuzzle = {
    id: `wwyd-${Date.now().toString(36)}${randomBytes(2).toString("hex")}`,
    title: input.title.trim(),
    roundInfo: input.roundInfo.trim(),
    doraIndicator: input.doraIndicator.trim(),
    handTiles: input.handTiles,
    tsumoTile: input.tsumoTile.trim(),
    options: input.options,
    recommendedTile: input.recommendedTile?.trim() || undefined,
    analysis: input.analysis.trim(),
    isActive: input.isActive !== false,
    createdAt: new Date().toISOString(),
  };

  await db.execute({
    sql: `INSERT INTO majsoul_wwyd_puzzles
      (id, title, round_info, dora_indicator, hand_tiles, tsumo_tile, options_json, recommended_tile, analysis, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      puzzle.id,
      puzzle.title,
      puzzle.roundInfo,
      puzzle.doraIndicator,
      puzzle.handTiles.join(" "),
      puzzle.tsumoTile,
      JSON.stringify(puzzle.options),
      puzzle.recommendedTile ?? null,
      puzzle.analysis,
      puzzle.isActive ? 1 : 0,
      puzzle.createdAt,
    ],
  });

  return puzzle;
}

export async function setWwydPuzzleActive(id: string, active: boolean): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.execute({
    sql: "UPDATE majsoul_wwyd_puzzles SET is_active = ? WHERE id = ?",
    args: [active ? 1 : 0, id],
  });
  return result.rowsAffected > 0;
}

export async function deleteWwydPuzzle(id: string): Promise<boolean> {
  const db = await getDatabase();
  await db.execute({
    sql: "DELETE FROM majsoul_wwyd_votes WHERE puzzle_id = ?",
    args: [id],
  });
  const result = await db.execute({
    sql: "DELETE FROM majsoul_wwyd_puzzles WHERE id = ?",
    args: [id],
  });
  return result.rowsAffected > 0;
}

export async function getMajsoulSummary() {
  const config = await getMajsoulConfig();
  const db = await getDatabase();
  const [recordsRes, regsRes] = await db.batch(
    [
      {
        sql: "SELECT * FROM majsoul_records WHERE season = ? AND status = 'approved' ORDER BY created_at DESC",
        args: [config.season],
      },
      {
        sql: `SELECT r.*, u.name AS user_name, u.avatar AS user_avatar
          FROM majsoul_registrations r
          LEFT JOIN users u ON u.id = r.user_id
          WHERE r.season = ? AND r.status = 'approved'
          ORDER BY r.created_at DESC`,
        args: [config.season],
      },
    ],
    "read",
  );

  const records = recordsRes.rows.map(toRecord);
  const regs = regsRes.rows.map(toRegistration);
  const leaderboard = buildLeaderboardFromRows(
    records,
    regs,
    new Map(),
    new Map(),
    config.rankingRule,
  );

  let yakumanCount = 0;
  let highlightCount = 0;
  for (const r of records) {
    if (r.isYakuman) yakumanCount += 1;
    if ((r.highlightTitle && r.highlightTitle.trim().length > 0) || r.isYakuman) {
      highlightCount += 1;
    }
  }

  const publicConfig = {
    season: config.season,
    title: config.title,
    subtitle: config.subtitle,
    status: config.status,
    lobbyCode: config.lobbyCode,
    lobbyName: config.lobbyName,
    scheduleText: config.scheduleText,
    rankingRule: config.rankingRule,
    announcement: config.announcement,
    showHomeBanner: config.showHomeBanner,
    relatedPostSlugs: config.relatedPostSlugs,
    contestDashboardUrl: config.contestDashboardUrl,
    lastSyncAt: config.lastSyncAt,
    lastSyncSummary: config.lastSyncSummary,
  };
  return {
    config: publicConfig,
    registeredCount: regs.length,
    approvedMatchesCount: records.length,
    yakumanCount,
    highlightCount,
    topThree: leaderboard.slice(0, 3).map((item) => ({
      playerName: item.playerName,
      validPt: item.validPt,
      games: item.games,
      avatar: item.avatar ?? null,
    })),
  };
}

export async function bulkImportLobbyRecords(
  season: string,
  csvText: string,
  defaultMode: MajsoulMatchMode,
): Promise<{ imported: number; skipped: number }> {
  const regs = await listRegistrations(season, false);
  const regByUid = new Map(regs.map((r) => [r.majsoulUid, r]));
  const regByName = new Map(regs.map((r) => [r.majsoulName.trim().toLowerCase(), r]));

  const lines = csvText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  let imported = 0;
  let skipped = 0;

  for (const line of lines) {
    const parts = line.split(/[,\t]+/).map((p) => p.trim());
    if (parts.length < 3) {
      skipped += 1;
      continue;
    }
    const [rawPlayer, rawPlacement, rawScoreStr, rawMode, rawPaipu, rawYakuman] = parts;
    if (!rawPlayer) {
      skipped += 1;
      continue;
    }

    const mode: MajsoulMatchMode =
      rawMode && isMatchMode(rawMode) ? rawMode : defaultMode;
    const maxPlacement = isThreePlayerMode(mode) ? 3 : 4;
    const placement = Number(rawPlacement);
    const rawScore = Number(rawScoreStr);

    if (
      !Number.isInteger(placement) ||
      placement < 1 ||
      placement > maxPlacement ||
      !Number.isFinite(rawScore)
    ) {
      skipped += 1;
      continue;
    }

    const matched =
      regByUid.get(rawPlayer) ?? regByName.get(rawPlayer.toLowerCase());

    await createMatchRecord({
      season,
      userId: matched?.userId,
      playerName: matched?.majsoulName ?? rawPlayer.slice(0, 30),
      majsoulUid: matched?.majsoulUid ?? (/^\d{5,15}$/.test(rawPlayer) ? rawPlayer : undefined),
      matchMode: mode,
      placement,
      rawScore: Math.round(rawScore),
      paipuUrl: rawPaipu || undefined,
      isYakuman: rawYakuman === "1" || rawYakuman?.toLowerCase() === "true",
      highlightTitle: rawYakuman === "1" ? "大会室役满达成！" : undefined,
      source: "admin",
      status: "approved",
    });
    imported += 1;
  }

  return { imported, skipped };
}
