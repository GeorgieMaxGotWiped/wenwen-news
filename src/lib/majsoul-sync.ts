import { createHash, randomBytes } from "node:crypto";
import { getDatabase } from "@/lib/database";
import { getMajsoulConfig, listRegistrations, saveMajsoulConfig } from "@/lib/majsoul";
import {
  calculateMajsoulPt,
  isMatchMode,
  isThreePlayerMode,
  type MajsoulMatchMode,
  type MajsoulSyncLog,
} from "@/lib/majsoul-types";

export type ParsedContestEntry = {
  externalKey: string;
  playerName: string;
  majsoulUid?: string;
  matchMode: MajsoulMatchMode;
  placement: number;
  rawScore: number;
  pt?: number;
  paipuUrl?: string;
  isYakuman: boolean;
  createdAt?: string;
};

function normalizeMode(raw: unknown, fallback: MajsoulMatchMode): MajsoulMatchMode {
  if (typeof raw !== "string") return fallback;
  const v = raw.trim().toLowerCase();
  if (isMatchMode(v)) return v;
  if (/3p|sanma|三麻|三人/.test(v)) {
    return /ton|东|東/.test(v) ? "3p_tonpuu" : "3p_hanchan";
  }
  if (/4p|yonma|四麻|四人/.test(v)) {
    return /ton|东|東/.test(v) ? "4p_tonpuu" : "4p_hanchan";
  }
  if (/东风|東風|tonpuu/.test(v)) return "4p_tonpuu";
  if (/半庄|半荘|hanchan/.test(v)) return "4p_hanchan";
  return fallback;
}

function buildPaipuUrl(rawUrl: unknown, uuid: unknown): string | undefined {
  if (typeof rawUrl === "string" && rawUrl.trim().startsWith("https://")) {
    return rawUrl.trim().slice(0, 400);
  }
  if (typeof uuid === "string" && /^[a-z0-9_-]{8,80}$/i.test(uuid.trim())) {
    return `https://game.maj-soul.com/1/?paipu=${encodeURIComponent(uuid.trim())}`;
  }
  return undefined;
}

function hashKey(parts: Array<string | number | undefined>): string {
  return createHash("sha256")
    .update(parts.map((p) => String(p ?? "")).join("|"))
    .digest("hex")
    .slice(0, 32);
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseJsonPayload(
  parsed: unknown,
  defaultMode: MajsoulMatchMode,
): ParsedContestEntry[] {
  const list: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? ((parsed as Record<string, unknown>).matches as unknown[]) ??
        ((parsed as Record<string, unknown>).records as unknown[]) ??
        ((parsed as Record<string, unknown>).results as unknown[]) ??
        ((parsed as Record<string, unknown>).data as unknown[]) ??
        []
      : [];

  if (!Array.isArray(list)) return [];
  const entries: ParsedContestEntry[] = [];

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    // 格式 A：嵌套比赛对象 { uuid, mode, players: [...] }
    if (Array.isArray(obj.players)) {
      const uuid = String(obj.uuid ?? obj.game_uuid ?? obj.id ?? "").trim();
      const mode = normalizeMode(obj.mode ?? obj.matchMode ?? obj.match_mode, defaultMode);
      const paipuUrl = buildPaipuUrl(obj.paipu_url ?? obj.paipuUrl, uuid);
      const createdAt =
        typeof obj.end_time === "string"
          ? obj.end_time
          : typeof obj.createdAt === "string"
            ? obj.createdAt
            : undefined;
      const maxPlacement = isThreePlayerMode(mode) ? 3 : 4;

      const players = [...(obj.players as Array<Record<string, unknown>>)].sort((a, b) => {
        const ra = Number(a.rank ?? a.placement ?? 99);
        const rb = Number(b.rank ?? b.placement ?? 99);
        if (ra !== rb) return ra - rb;
        return Number(b.score ?? b.raw_score ?? 0) - Number(a.score ?? a.raw_score ?? 0);
      });

      for (let pIdx = 0; pIdx < players.length; pIdx += 1) {
        const p = players[pIdx];
        if (!p || typeof p !== "object") continue;
        const playerName = String(
          p.nickname ?? p.name ?? p.playerName ?? p.player_name ?? "",
        ).trim();
        const uidRaw = String(p.account_id ?? p.uid ?? p.majsoulUid ?? p.majsoul_uid ?? "").trim();
        const uid = /^\d{5,15}$/.test(uidRaw) ? uidRaw : undefined;
        const rawScore = Number(p.score ?? p.raw_score ?? p.rawScore ?? p.point);
        const placement = Number(p.rank ?? p.placement ?? pIdx + 1);
        if (
          !playerName ||
          !Number.isFinite(rawScore) ||
          !Number.isInteger(placement) ||
          placement < 1 ||
          placement > maxPlacement
        ) {
          continue;
        }
        const ptRaw = p.pt ?? p.converted_point ?? p.final_point;
        const pt =
          ptRaw !== undefined && ptRaw !== null && Number.isFinite(Number(ptRaw))
            ? Number(ptRaw)
            : undefined;
        const externalKey = uuid
          ? `${uuid}:${uid ?? playerName.toLowerCase()}`
          : hashKey([playerName.toLowerCase(), placement, rawScore, mode, createdAt ?? i]);

        entries.push({
          externalKey,
          playerName: playerName.slice(0, 30),
          majsoulUid: uid,
          matchMode: mode,
          placement,
          rawScore: Math.round(rawScore),
          pt,
          paipuUrl,
          isYakuman: Boolean(p.is_yakuman ?? p.isYakuman ?? p.yakuman),
          createdAt,
        });
      }
      continue;
    }

    // 格式 B：扁平单条记录对象
    const playerName = String(
      obj.nickname ?? obj.name ?? obj.playerName ?? obj.player_name ?? "",
    ).trim();
    const uidRaw = String(obj.account_id ?? obj.uid ?? obj.majsoulUid ?? obj.majsoul_uid ?? "").trim();
    const uid = /^\d{5,15}$/.test(uidRaw) ? uidRaw : undefined;
    const mode = normalizeMode(obj.mode ?? obj.matchMode ?? obj.match_mode, defaultMode);
    const maxPlacement = isThreePlayerMode(mode) ? 3 : 4;
    const placement = Number(obj.rank ?? obj.placement);
    const rawScore = Number(obj.score ?? obj.raw_score ?? obj.rawScore);

    if (
      !playerName ||
      !Number.isInteger(placement) ||
      placement < 1 ||
      placement > maxPlacement ||
      !Number.isFinite(rawScore)
    ) {
      continue;
    }

    const uuid = String(obj.uuid ?? obj.game_uuid ?? "").trim();
    const paipuUrl = buildPaipuUrl(obj.paipu_url ?? obj.paipuUrl, uuid);
    const ptRaw = obj.pt ?? obj.converted_point;
    const pt =
      ptRaw !== undefined && ptRaw !== null && Number.isFinite(Number(ptRaw))
        ? Number(ptRaw)
        : undefined;
    const externalKey = uuid
      ? `${uuid}:${uid ?? playerName.toLowerCase()}`
      : hashKey([playerName.toLowerCase(), placement, rawScore, mode, paipuUrl ?? i]);

    entries.push({
      externalKey,
      playerName: playerName.slice(0, 30),
      majsoulUid: uid,
      matchMode: mode,
      placement,
      rawScore: Math.round(rawScore),
      pt,
      paipuUrl,
      isYakuman: Boolean(obj.is_yakuman ?? obj.isYakuman ?? obj.yakuman),
    });
  }

  return entries;
}

function findHeaderIdx(headers: string[], aliases: string[]): number {
  return headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));
}

/**
 * 解析雀魂大会室导出的 CSV/TSV 或 JSON 赛事数据
 */
export function parseTournamentPayload(
  rawText: string,
  defaultMode: MajsoulMatchMode,
): ParsedContestEntry[] {
  const cleaned = rawText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) return [];

  if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
    try {
      const parsed = JSON.parse(cleaned);
      return parseJsonPayload(parsed, defaultMode);
    } catch {
      return [];
    }
  }

  const lines = cleaned
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  if (lines.length === 0) return [];
  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const firstCells = splitCsvLine(lines[0], delimiter);
  const lowerHeaders = firstCells.map((c) => c.toLowerCase());

  const looksLikeHeader = lowerHeaders.some((h) =>
    ["uuid", "nickname", "account_id", "rank", "score", "昵称", "顺位", "順位", "点数", "牌谱"].some(
      (k) => h.includes(k),
    ),
  );

  // 检查是否是宽表格式（一行 4 名玩家：1位/2位/3位/4位）
  const wideP1Name = findHeaderIdx(lowerHeaders, ["1位昵称", "p1_name", "1st_name", "1位"]);
  const wideP1Score = findHeaderIdx(lowerHeaders, ["1位点数", "p1_score", "1st_score"]);

  const entries: ParsedContestEntry[] = [];

  if (looksLikeHeader && wideP1Name >= 0 && wideP1Score >= 0) {
    const uuidIdx = findHeaderIdx(lowerHeaders, ["uuid", "牌谱id", "対局id", "id"]);
    const paipuIdx = findHeaderIdx(lowerHeaders, ["paipu", "牌谱链接"]);
    const modeIdx = findHeaderIdx(lowerHeaders, ["mode", "模式"]);
    for (let r = 1; r < lines.length; r += 1) {
      const cells = splitCsvLine(lines[r], delimiter);
      const uuid = uuidIdx >= 0 ? cells[uuidIdx] : "";
      const mode = normalizeMode(modeIdx >= 0 ? cells[modeIdx] : "", defaultMode);
      const paipuUrl = buildPaipuUrl(paipuIdx >= 0 ? cells[paipuIdx] : "", uuid);
      const maxPos = isThreePlayerMode(mode) ? 3 : 4;

      for (let pos = 1; pos <= maxPos; pos += 1) {
        const nameIdx = findHeaderIdx(lowerHeaders, [`${pos}位昵称`, `p${pos}_name`, `${pos}位`]);
        const scoreIdx = findHeaderIdx(lowerHeaders, [`${pos}位点数`, `p${pos}_score`]);
        if (nameIdx < 0 || scoreIdx < 0) continue;
        const name = (cells[nameIdx] ?? "").trim();
        const score = Number(cells[scoreIdx]);
        if (!name || !Number.isFinite(score)) continue;
        const externalKey = uuid
          ? `${uuid}:${name.toLowerCase()}`
          : hashKey([r, pos, name.toLowerCase(), score, mode]);
        entries.push({
          externalKey,
          playerName: name.slice(0, 30),
          matchMode: mode,
          placement: pos,
          rawScore: Math.round(score),
          paipuUrl,
          isYakuman: false,
        });
      }
    }
    return entries;
  }

  if (looksLikeHeader) {
    const uuidIdx = findHeaderIdx(lowerHeaders, ["uuid", "牌谱id", "対局id", "game_id"]);
    const uidIdx = findHeaderIdx(lowerHeaders, ["account_id", "uid", "玩家id"]);
    const nameIdx = findHeaderIdx(lowerHeaders, ["nickname", "name", "昵称", "名前", "选手"]);
    const rankIdx = findHeaderIdx(lowerHeaders, ["rank", "placement", "顺位", "順位"]);
    const scoreIdx = findHeaderIdx(lowerHeaders, ["raw_score", "score", "终局点数", "点数", "得点"]);
    const ptIdx = findHeaderIdx(lowerHeaders, ["converted_point", "pt", "精算点", "积分"]);
    const modeIdx = findHeaderIdx(lowerHeaders, ["mode", "模式"]);
    const paipuIdx = findHeaderIdx(lowerHeaders, ["paipu", "牌谱链接"]);
    const yakumanIdx = findHeaderIdx(lowerHeaders, ["yakuman", "役满"]);

    for (let r = 1; r < lines.length; r += 1) {
      const cells = splitCsvLine(lines[r], delimiter);
      const name = nameIdx >= 0 ? (cells[nameIdx] ?? "").trim() : "";
      const uidRaw = uidIdx >= 0 ? (cells[uidIdx] ?? "").trim() : "";
      const uid = /^\d{5,15}$/.test(uidRaw) ? uidRaw : undefined;
      const mode = normalizeMode(modeIdx >= 0 ? cells[modeIdx] : "", defaultMode);
      const maxPos = isThreePlayerMode(mode) ? 3 : 4;
      const placement = rankIdx >= 0 ? Number(cells[rankIdx]) : NaN;
      const rawScore = scoreIdx >= 0 ? Number(cells[scoreIdx]) : NaN;

      if (
        (!name && !uid) ||
        !Number.isInteger(placement) ||
        placement < 1 ||
        placement > maxPos ||
        !Number.isFinite(rawScore)
      ) {
        continue;
      }

      const uuid = uuidIdx >= 0 ? (cells[uuidIdx] ?? "").trim() : "";
      const paipuUrl = buildPaipuUrl(paipuIdx >= 0 ? cells[paipuIdx] : "", uuid);
      const ptVal = ptIdx >= 0 && cells[ptIdx] !== "" ? Number(cells[ptIdx]) : NaN;
      const yakumanRaw = yakumanIdx >= 0 ? (cells[yakumanIdx] ?? "").trim().toLowerCase() : "";
      const isYakuman = yakumanRaw === "1" || yakumanRaw === "true" || yakumanRaw === "是";
      const displayName = (name || `UID_${uid}`).slice(0, 30);
      const externalKey = uuid
        ? `${uuid}:${uid ?? displayName.toLowerCase()}`
        : hashKey([displayName.toLowerCase(), uid, placement, rawScore, mode, paipuUrl ?? r]);

      entries.push({
        externalKey,
        playerName: displayName,
        majsoulUid: uid,
        matchMode: mode,
        placement,
        rawScore: Math.round(rawScore),
        pt: Number.isFinite(ptVal) ? ptVal : undefined,
        paipuUrl,
        isYakuman,
      });
    }
    return entries;
  }

  // 无表头简单格式：选手名或UID, 顺位, 终局点数 [, 模式, 牌谱URL, 役满(0/1)]
  for (let r = 0; r < lines.length; r += 1) {
    const cells = splitCsvLine(lines[r], delimiter);
    if (cells.length < 3) continue;
    const [rawPlayer, rawPlacement, rawScoreStr, rawMode, rawPaipu, rawYakuman] = cells;
    if (!rawPlayer) continue;
    const mode = normalizeMode(rawMode, defaultMode);
    const maxPos = isThreePlayerMode(mode) ? 3 : 4;
    const placement = Number(rawPlacement);
    const rawScore = Number(rawScoreStr);
    if (
      !Number.isInteger(placement) ||
      placement < 1 ||
      placement > maxPos ||
      !Number.isFinite(rawScore)
    ) {
      continue;
    }
    const uid = /^\d{5,15}$/.test(rawPlayer) ? rawPlayer : undefined;
    const paipuUrl = buildPaipuUrl(rawPaipu, "");
    const isYakuman = rawYakuman === "1" || rawYakuman?.toLowerCase() === "true";
    const externalKey = hashKey([
      rawPlayer.toLowerCase(),
      placement,
      Math.round(rawScore),
      mode,
      paipuUrl ?? r,
    ]);

    entries.push({
      externalKey,
      playerName: rawPlayer.slice(0, 30),
      majsoulUid: uid,
      matchMode: mode,
      placement,
      rawScore: Math.round(rawScore),
      paipuUrl,
      isYakuman,
    });
  }

  return entries;
}

export async function recordSyncLog(input: {
  season: string;
  triggerType: string;
  sourceLabel: string;
  status: "ok" | "error";
  importedCount: number;
  skippedCount: number;
  message?: string;
}): Promise<void> {
  const db = await getDatabase();
  await db.execute({
    sql: `INSERT INTO majsoul_sync_logs
      (id, season, trigger_type, source_label, status, imported_count, skipped_count, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      `sl${Date.now().toString(36)}${randomBytes(2).toString("hex")}`,
      input.season,
      input.triggerType,
      input.sourceLabel.slice(0, 120),
      input.status,
      input.importedCount,
      input.skippedCount,
      input.message?.slice(0, 240) ?? null,
      new Date().toISOString(),
    ],
  });
}

export async function listSyncLogs(season: string, limit = 15): Promise<MajsoulSyncLog[]> {
  const db = await getDatabase();
  const res = await db.execute({
    sql: "SELECT * FROM majsoul_sync_logs WHERE season = ? ORDER BY created_at DESC LIMIT ?",
    args: [season, limit],
  });
  return res.rows.map((row) => ({
    id: String(row.id),
    season: String(row.season),
    triggerType: String(row.trigger_type),
    sourceLabel: String(row.source_label),
    status: String(row.status) === "error" ? "error" : "ok",
    importedCount: Number(row.imported_count) || 0,
    skippedCount: Number(row.skipped_count) || 0,
    message: row.message == null ? undefined : String(row.message),
    createdAt: String(row.created_at),
  }));
}

export async function importParsedRecords(
  season: string,
  entries: ParsedContestEntry[],
  meta: { triggerType: string; sourceLabel: string },
): Promise<{ imported: number; skipped: number }> {
  const db = await getDatabase();
  const regs = await listRegistrations(season, false);
  const regByUid = new Map(regs.map((r) => [r.majsoulUid, r]));
  const regByName = new Map(regs.map((r) => [r.majsoulName.trim().toLowerCase(), r]));

  let imported = 0;
  let skipped = 0;
  const now = new Date().toISOString();

  for (const entry of entries) {
    const matched =
      (entry.majsoulUid ? regByUid.get(entry.majsoulUid) : undefined) ??
      regByName.get(entry.playerName.trim().toLowerCase());
    const pt =
      typeof entry.pt === "number" && Number.isFinite(entry.pt)
        ? Math.round(entry.pt * 10) / 10
        : calculateMajsoulPt(entry.matchMode, entry.placement, entry.rawScore);

    const id = `m${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
    const res = await db.execute({
      sql: `INSERT OR IGNORE INTO majsoul_records
        (id, season, user_id, player_name, majsoul_uid, match_mode, placement, raw_score, pt,
         paipu_url, screenshot_url, highlight_title, highlight_note, is_yakuman, source,
         status, review_note, external_key, created_at, reviewed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, 'admin', 'approved', NULL, ?, ?, ?)`,
      args: [
        id,
        season,
        matched?.userId ?? null,
        matched?.majsoulName ?? entry.playerName,
        matched?.majsoulUid ?? entry.majsoulUid ?? null,
        entry.matchMode,
        entry.placement,
        entry.rawScore,
        pt,
        entry.paipuUrl ?? null,
        entry.isYakuman ? "大会室役满达成！" : null,
        entry.isYakuman ? 1 : 0,
        entry.externalKey,
        entry.createdAt ?? now,
        now,
      ],
    });
    if (res.rowsAffected > 0) {
      imported += 1;
    } else {
      skipped += 1;
    }
  }

  const summary = `${meta.sourceLabel}：新增 ${imported} 条，跳过重复 ${skipped} 条`;
  await recordSyncLog({
    season,
    triggerType: meta.triggerType,
    sourceLabel: meta.sourceLabel,
    status: "ok",
    importedCount: imported,
    skippedCount: skipped,
    message: summary,
  });
  await saveMajsoulConfig({
    lastSyncAt: now,
    lastSyncSummary: summary,
  });

  return { imported, skipped };
}

export async function runRemoteMajsoulSync(
  triggerType: "manual" | "auto" | "cron",
): Promise<{ ok: boolean; imported: number; skipped: number; error?: string }> {
  const config = await getMajsoulConfig();
  if (!config.syncSourceUrl) {
    return { ok: false, imported: 0, skipped: 0, error: "尚未配置远程数据源 URL。" };
  }

  try {
    const headers: Record<string, string> = {
      Accept: "application/json, text/csv, text/plain;q=0.9",
    };
    if (config.syncAuthHeader) {
      headers.Authorization = config.syncAuthHeader;
    }
    const res = await fetch(config.syncSourceUrl, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const text = await res.text();
    const parsed = parseTournamentPayload(text, config.syncDefaultMode);
    if (parsed.length === 0) {
      const now = new Date().toISOString();
      await recordSyncLog({
        season: config.season,
        triggerType,
        sourceLabel: config.syncSourceUrl,
        status: "ok",
        importedCount: 0,
        skippedCount: 0,
        message: "拉取成功，但数据源中暂无可导入的对局记录。",
      });
      await saveMajsoulConfig({
        lastSyncAt: now,
        lastSyncSummary: "拉取成功，暂无新增对局记录",
      });
      return { ok: true, imported: 0, skipped: 0 };
    }
    const { imported, skipped } = await importParsedRecords(config.season, parsed, {
      triggerType,
      sourceLabel: "远程数据源自动拉取",
    });
    return { ok: true, imported, skipped };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "同步请求失败";
    await recordSyncLog({
      season: config.season,
      triggerType,
      sourceLabel: config.syncSourceUrl,
      status: "error",
      importedCount: 0,
      skippedCount: 0,
      message: msg,
    });
    await saveMajsoulConfig({
      lastSyncAt: new Date().toISOString(),
      lastSyncSummary: `同步失败：${msg}`,
    });
    return { ok: false, imported: 0, skipped: 0, error: msg };
  }
}

const syncGuard = globalThis as typeof globalThis & {
  __majsoulAutoSyncPromise?: Promise<void>;
};

export async function maybeAutoSyncMajsoul(): Promise<void> {
  const config = await getMajsoulConfig();
  if (!config.autoSyncEnabled || !config.syncSourceUrl) return;
  if (config.lastSyncAt) {
    const elapsedMs = Date.now() - new Date(config.lastSyncAt).getTime();
    if (elapsedMs < config.syncIntervalMinutes * 60 * 1000) {
      return;
    }
  }
  if (!syncGuard.__majsoulAutoSyncPromise) {
    syncGuard.__majsoulAutoSyncPromise = runRemoteMajsoulSync("auto")
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        syncGuard.__majsoulAutoSyncPromise = undefined;
      });
  }
  await syncGuard.__majsoulAutoSyncPromise;
}
