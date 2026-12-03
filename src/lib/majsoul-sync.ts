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

/**
 * 与雀魂官方赛事管理后台完全一致的 account_id -> 好友数字 UID 编码算法
 */
export function encodeMajsoulAccountId(accountId: number): string {
  if (!Number.isFinite(accountId) || accountId <= 0) return "";
  const x = (Math.trunc(accountId) ^ 6139246) >>> 0;
  let t = x & 67108863;
  for (let i = 0; i < 5; i += 1) {
    t = (((t & 511) << 17) | (t >>> 9)) >>> 0;
  }
  const high = Math.trunc(accountId) ^ 6139246;
  return String((high & -67108864) + t + 10000000);
}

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
  if (typeof rawUrl === "string") {
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith("https://")) {
      return trimmed.slice(0, 400);
    }
    if (/^[a-z0-9_-]{12,96}$/i.test(trimmed)) {
      return `https://game.maj-soul.com/1/?paipu=${encodeURIComponent(trimmed)}`;
    }
  }
  if (typeof uuid === "string" && /^[a-z0-9_-]{8,96}$/i.test(uuid.trim())) {
    return `https://game.maj-soul.com/1/?paipu=${encodeURIComponent(uuid.trim())}`;
  }
  return undefined;
}

function extractUuidFromPaipu(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.startsWith("http")) {
      const parsed = new URL(trimmed);
      return parsed.searchParams.get("paipu") ?? trimmed;
    }
  } catch {
    // 忽略 URL 解析错误
  }
  return trimmed;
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

function parseOfficialPlayerCell(
  cell: string,
): { playerName: string; majsoulUid?: string; isCpu: boolean } {
  const trimmed = cell.trim();
  if (!trimmed || /^(?:电脑|電腦|computer|cpu|ai|robot|--)$/i.test(trimmed)) {
    return { playerName: "", isCpu: true };
  }
  // 匹配官方导出格式：[区服][UID]昵称 或 [区服][UID]昵称(备注)
  const m = trimmed.match(/^\[[^\]]*\]\[([^\]]*)\](.+)$/);
  if (m) {
    const rawUid = m[1].trim();
    const majsoulUid = /^\d{5,15}$/.test(rawUid) ? rawUid : undefined;
    // 若昵称末尾带了括号备注，保留原始昵称或去掉空括号 ()
    const name = m[2].replace(/\(\s*\)$/, "").trim();
    if (!name || name === "--") {
      return { playerName: majsoulUid ? `UID_${majsoulUid}` : "", majsoulUid, isCpu: !majsoulUid };
    }
    return { playerName: name.slice(0, 30), majsoulUid, isCpu: false };
  }
  return { playerName: trimmed.slice(0, 30), isCpu: false };
}

function toIsoDate(raw: unknown): string | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 1_000_000_000) {
    const ms = raw > 10_000_000_000 ? raw : raw * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof raw === "string" && raw.trim()) {
    const parsed = Date.parse(raw.trim().replace(/\//g, "-"));
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return undefined;
}

/**
 * 解析雀魂官方 contest-dashboard `/api/contest/fetch_contest_game_records` 返回的 record_list
 */
export function parseOfficialRecordList(
  recordList: unknown[],
  defaultMode: MajsoulMatchMode,
): ParsedContestEntry[] {
  const entries: ParsedContestEntry[] = [];

  for (const rawItem of recordList) {
    if (!rawItem || typeof rawItem !== "object") continue;
    const item = rawItem as Record<string, unknown>;
    if (Number(item.removed) === 1 || item.removed === true) continue;

    const uuid = String(item.uuid ?? "").trim();
    if (!uuid) continue;

    const accountsRaw = Array.isArray(item.accounts) ? item.accounts : [];
    const bySeat = new Map<number, { accountId: number; nickname: string; remark?: string }>();
    for (const acc of accountsRaw) {
      if (!acc || typeof acc !== "object") continue;
      const a = acc as Record<string, unknown>;
      const seat = Number(a.seat ?? 0);
      bySeat.set(seat, {
        accountId: Number(a.account_id ?? 0),
        nickname: String(a.nickname ?? "").trim(),
        remark: typeof a.remark === "string" ? a.remark.trim() : undefined,
      });
    }

    const resultObj =
      item.result && typeof item.result === "object"
        ? (item.result as Record<string, unknown>)
        : null;
    const playersRaw = resultObj && Array.isArray(resultObj.players) ? resultObj.players : [];
    if (playersRaw.length === 0) continue;

    const is3p = playersRaw.length === 3;
    let mode = defaultMode;
    if (is3p && !isThreePlayerMode(mode)) {
      mode = mode === "4p_tonpuu" ? "3p_tonpuu" : "3p_hanchan";
    } else if (!is3p && isThreePlayerMode(mode)) {
      mode = mode === "3p_tonpuu" ? "4p_tonpuu" : "4p_hanchan";
    }

    const sortedPlayers = [...playersRaw].sort((a, b) => {
      const pa = Number((a as Record<string, unknown>).total_point ?? 0);
      const pb = Number((b as Record<string, unknown>).total_point ?? 0);
      if (pb !== pa) return pb - pa;
      return Number((a as Record<string, unknown>).seat ?? 0) - Number((b as Record<string, unknown>).seat ?? 0);
    });

    const paipuUrl = buildPaipuUrl(undefined, uuid);
    const createdAt = toIsoDate(item.end_time ?? item.start_time);

    for (let idx = 0; idx < sortedPlayers.length; idx += 1) {
      const p = sortedPlayers[idx] as Record<string, unknown>;
      const seat = Number(p.seat ?? 0);
      const account = bySeat.get(seat);
      if (!account || !account.accountId) continue; // 跳过电脑托管/AI 位

      const uid = encodeMajsoulAccountId(account.accountId);
      const displayName = (account.remark || account.nickname || `UID_${uid}`).slice(0, 30);
      const rawScore = Number(p.part_point_1 ?? 0);
      const totalPoint = Number(p.total_point ?? 0);
      const pt = Math.round((totalPoint / 1000) * 10) / 10;

      entries.push({
        externalKey: `${uuid}:${uid || displayName.toLowerCase()}`,
        playerName: displayName,
        majsoulUid: uid || undefined,
        matchMode: mode,
        placement: idx + 1,
        rawScore: Math.round(rawScore),
        pt,
        paipuUrl,
        isYakuman: false,
        createdAt,
      });
    }
  }

  return entries;
}

function parseJsonPayload(
  parsed: unknown,
  defaultMode: MajsoulMatchMode,
): ParsedContestEntry[] {
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const innerData =
      obj.data && typeof obj.data === "object" ? (obj.data as Record<string, unknown>) : null;
    const recordList =
      (Array.isArray(obj.record_list) ? obj.record_list : null) ??
      (innerData && Array.isArray(innerData.record_list) ? innerData.record_list : null);
    if (recordList) {
      return parseOfficialRecordList(recordList, defaultMode);
    }
  }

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
  if (
    list.length > 0 &&
    list[0] &&
    typeof list[0] === "object" &&
    "accounts" in (list[0] as object) &&
    "result" in (list[0] as object)
  ) {
    return parseOfficialRecordList(list, defaultMode);
  }

  const entries: ParsedContestEntry[] = [];

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    if (Array.isArray(obj.players)) {
      const uuid = String(obj.uuid ?? obj.game_uuid ?? obj.id ?? "").trim();
      const mode = normalizeMode(obj.mode ?? obj.matchMode ?? obj.match_mode, defaultMode);
      const paipuUrl = buildPaipuUrl(obj.paipu_url ?? obj.paipuUrl, uuid);
      const createdAt = toIsoDate(obj.end_time ?? obj.createdAt);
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
 * 解析雀魂大会室导出的 CSV/TSV（支持官方 17 列导出、带表头 CSV、宽表 CSV、无表头 CSV）或 JSON 数据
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
  const lowerHeaders = firstCells.map((c) => c.toLowerCase().trim());

  const looksLikeHeader = lowerHeaders.some((h) =>
    [
      "uuid",
      "nickname",
      "account_id",
      "rank",
      "score",
      "1位玩家",
      "1st ranked player",
      "1位プレイヤー名",
      "1위 플레이어",
      "昵称",
      "顺位",
      "順位",
      "点数",
      "牌谱",
    ].some((k) => h.includes(k)),
  );

  // 检查是否是宽表格式（含官方 contest-dashboard 17 列 CSV）
  const officialWide1Name = findHeaderIdx(lowerHeaders, [
    "1位玩家",
    "1位昵称",
    "1位プレイヤー名",
    "1st ranked player",
    "1위 플레이어",
    "p1_name",
    "1st_name",
  ]);
  const officialWide1Score = findHeaderIdx(lowerHeaders, [
    "1位分数",
    "1位元分數",
    "1位pt",
    "1位点数",
    "1st score",
    "1위 점수",
    "p1_score",
  ]);

  const entries: ParsedContestEntry[] = [];

  if (looksLikeHeader && officialWide1Name >= 0 && officialWide1Score >= 0) {
    const endTimeIdx = findHeaderIdx(lowerHeaders, ["结束时间", "終了時間", "end time", "종료 시간"]);
    const removedIdx = findHeaderIdx(lowerHeaders, ["是否被移除", "非表示状態", "removed", "삭제 여부"]);
    const uuidIdx = findHeaderIdx(lowerHeaders, ["uuid", "牌谱链接", "牌譜リンク", "패보 링크", "paipu"]);
    const modeIdx = findHeaderIdx(lowerHeaders, ["mode", "模式"]);

    const nameAliases = [
      ["1位玩家", "1位昵称", "1位プレイヤー名", "1st ranked player", "1위 플레이어", "p1_name"],
      ["2位玩家", "2位昵称", "2位プレイヤー名", "2nd ranked player", "2위 플레이어", "p2_name"],
      ["3位玩家", "3位昵称", "3位プレイヤー名", "3rd ranked player", "3위 플레이어", "p3_name"],
      ["4位玩家", "4位昵称", "4位プレイヤー名", "4th ranked player", "4위 플레이어", "p4_name"],
    ];
    const scoreAliases = [
      ["1位分数", "1位元分數", "1位pt", "1位点数", "1st score", "1위 점수", "p1_score"],
      ["2位分数", "2位元分數", "2位pt", "2位点数", "2nd score", "2위 점수", "p2_score"],
      ["3位分数", "3位元分數", "3位pt", "3位点数", "3rd score", "3위 점수", "p3_score"],
      ["4位分数", "4位元分數", "4位pt", "4位点数", "4th score", "4위 점수", "p4_score"],
    ];
    const ptAliases = [
      ["1位终局点数", "1位最終点数", "1位元終局點數", "1st final points", "1위 대국 종료 점수"],
      ["2位终局点数", "2位最終点数", "2位元終局點數", "2nd final points", "2위 대국 종료 점수"],
      ["3位终局点数", "3位最終点数", "3位元終局點數", "3rd final points", "3위 대국 종료 점수"],
      ["4位终局点数", "4位最終点数", "4位元終局點數", "4th final points", "4위 대국 종료 점수"],
    ];

    for (let r = 1; r < lines.length; r += 1) {
      const cells = splitCsvLine(lines[r], delimiter);
      if (removedIdx >= 0) {
        const rm = (cells[removedIdx] ?? "").trim().toLowerCase();
        if (rm === "yes" || rm === "1" || rm === "true" || rm === "是") continue;
      }

      const rawPaipu = uuidIdx >= 0 ? (cells[uuidIdx] ?? "").trim() : "";
      const uuid = extractUuidFromPaipu(rawPaipu);
      const paipuUrl = buildPaipuUrl(rawPaipu, uuid);
      const createdAt = endTimeIdx >= 0 ? toIsoDate(cells[endTimeIdx]) : undefined;

      const p4Idx = findHeaderIdx(lowerHeaders, nameAliases[3]);
      const p4Cell = p4Idx >= 0 ? (cells[p4Idx] ?? "").trim() : "";
      let mode = normalizeMode(modeIdx >= 0 ? cells[modeIdx] : "", defaultMode);
      const is3p = !p4Cell;
      if (is3p && !isThreePlayerMode(mode)) {
        mode = mode === "4p_tonpuu" ? "3p_tonpuu" : "3p_hanchan";
      } else if (!is3p && isThreePlayerMode(mode)) {
        mode = mode === "3p_tonpuu" ? "4p_tonpuu" : "4p_hanchan";
      }

      const maxPos = is3p ? 3 : 4;
      for (let pos = 1; pos <= maxPos; pos += 1) {
        const nIdx = findHeaderIdx(lowerHeaders, nameAliases[pos - 1]);
        const sIdx = findHeaderIdx(lowerHeaders, scoreAliases[pos - 1]);
        const ptIdx = findHeaderIdx(lowerHeaders, ptAliases[pos - 1]);
        if (nIdx < 0 || sIdx < 0) continue;

        const parsedPlayer = parseOfficialPlayerCell(cells[nIdx] ?? "");
        if (parsedPlayer.isCpu || !parsedPlayer.playerName) continue;

        const rawScore = Number(cells[sIdx]);
        if (!Number.isFinite(rawScore)) continue;
        const ptVal = ptIdx >= 0 && cells[ptIdx] !== "" ? Number(cells[ptIdx]) : NaN;

        const externalKey = uuid
          ? `${uuid}:${parsedPlayer.majsoulUid ?? parsedPlayer.playerName.toLowerCase()}`
          : hashKey([r, pos, parsedPlayer.playerName.toLowerCase(), rawScore, mode]);

        entries.push({
          externalKey,
          playerName: parsedPlayer.playerName,
          majsoulUid: parsedPlayer.majsoulUid,
          matchMode: mode,
          placement: pos,
          rawScore: Math.round(rawScore),
          pt: Number.isFinite(ptVal) ? Math.round(ptVal * 10) / 10 : undefined,
          paipuUrl,
          isYakuman: false,
          createdAt,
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

type ContestGateResponse<T> = {
  code?: number;
  error?: { code?: number; message?: string };
  data?: T;
} & T;

async function contestGateGet<T>(
  apiHost: string,
  path: string,
  token: string,
  params: Record<string, string | number | undefined>,
): Promise<T> {
  const url = new URL(path, apiHost);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url, {
    headers: {
      Authorization: `Majsoul ${token}`,
      "X-Web-Client-Version": "v0.18.0",
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`雀魂后台接口返回 HTTP ${res.status}`);
  }
  const json = (await res.json()) as ContestGateResponse<T>;
  if (json.code && json.code !== 0) {
    throw new Error(`雀魂接口错误(${json.code})：${json.error?.message ?? "请检查 dhs-token 是否有效或已过期"}`);
  }
  if (json.error?.message) {
    throw new Error(json.error.message);
  }
  return (json.data ?? json) as T;
}

/**
 * 直连雀魂官方赛事后台 API（contest-gate-202411.maj-soul.com）拉取最新赛季对局
 */
export async function runOfficialContestSync(
  triggerType: "manual" | "auto" | "cron",
): Promise<{ ok: boolean; imported: number; skipped: number; error?: string }> {
  const config = await getMajsoulConfig();
  const token = config.contestDashboardToken || process.env.MAJSOUL_CONTEST_TOKEN?.trim() || "";
  if (!token) {
    return {
      ok: false,
      imported: 0,
      skipped: 0,
      error: "尚未配置雀魂赛事后台 dhs-token（请在后台填写或设置环境变量 MAJSOUL_CONTEST_TOKEN）。",
    };
  }
  if (!config.contestUniqueId) {
    return { ok: false, imported: 0, skipped: 0, error: "尚未填写赛事 Unique ID。" };
  }

  try {
    let seasonId = config.contestSeasonId;
    if (!seasonId) {
      const seasonListRes = await contestGateGet<{
        season_list?: Array<{ season_id?: number; state?: number }>;
      }>(config.contestApiHost, "/api/contest/fetch_contest_season_list", token, {
        unique_id: config.contestUniqueId,
      });
      const seasons = Array.isArray(seasonListRes.season_list) ? seasonListRes.season_list : [];
      if (seasons.length === 0 || !seasons[0]?.season_id) {
        throw new Error("该赛事下暂无赛季数据，请先在雀魂赛事后台创建赛季。");
      }
      // 优先取进行中或最新的赛季 ID
      const sorted = [...seasons].sort((a, b) => Number(b.season_id ?? 0) - Number(a.season_id ?? 0));
      seasonId = String(sorted[0].season_id);
    }

    const allRecords: unknown[] = [];
    let cursorToken: string | undefined;
    for (let page = 0; page < 50; page += 1) {
      const offset = page * 100;
      const pageRes = await contestGateGet<{
        record_list?: unknown[];
        total?: number;
        token?: string;
      }>(config.contestApiHost, "/api/contest/fetch_contest_game_records", token, {
        unique_id: config.contestUniqueId,
        season_id: seasonId,
        offset,
        limit: 100,
        token: cursorToken,
      });
      const list = Array.isArray(pageRes.record_list) ? pageRes.record_list : [];
      allRecords.push(...list);
      cursorToken = pageRes.token;
      const total = Number(pageRes.total ?? 0);
      if (list.length < 100 || (total > 0 && allRecords.length >= total)) {
        break;
      }
    }

    const parsed = parseOfficialRecordList(allRecords, config.syncDefaultMode);
    if (parsed.length === 0) {
      const now = new Date().toISOString();
      await recordSyncLog({
        season: config.season,
        triggerType,
        sourceLabel: `雀魂大会室 #${config.lobbyCode} (赛季 ${seasonId})`,
        status: "ok",
        importedCount: 0,
        skippedCount: 0,
        message: "直连同步成功，该赛季暂无已结束的对局记录。",
      });
      await saveMajsoulConfig({
        lastSyncAt: now,
        lastSyncSummary: `大会室 #${config.lobbyCode} 暂无新对局`,
      });
      return { ok: true, imported: 0, skipped: 0 };
    }

    const { imported, skipped } = await importParsedRecords(config.season, parsed, {
      triggerType,
      sourceLabel: `雀魂大会室 #${config.lobbyCode} (赛季 ${seasonId})`,
    });
    return { ok: true, imported, skipped };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "连接雀魂赛事后台失败";
    await recordSyncLog({
      season: config.season,
      triggerType,
      sourceLabel: `雀魂大会室 #${config.lobbyCode}`,
      status: "error",
      importedCount: 0,
      skippedCount: 0,
      message: msg,
    });
    await saveMajsoulConfig({
      lastSyncAt: new Date().toISOString(),
      lastSyncSummary: `直连同步失败：${msg}`,
    });
    return { ok: false, imported: 0, skipped: 0, error: msg };
  }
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

export async function runMajsoulSync(
  triggerType: "manual" | "auto" | "cron",
): Promise<{ ok: boolean; imported: number; skipped: number; error?: string }> {
  const config = await getMajsoulConfig();
  const hasOfficialToken = Boolean(
    config.contestDashboardToken || process.env.MAJSOUL_CONTEST_TOKEN?.trim(),
  );
  if (config.contestUniqueId && hasOfficialToken) {
    return runOfficialContestSync(triggerType);
  }
  if (config.syncSourceUrl) {
    return runRemoteMajsoulSync(triggerType);
  }
  return {
    ok: false,
    imported: 0,
    skipped: 0,
    error: "尚未配置雀魂赛事后台 dhs-token 或远程数据源 URL。",
  };
}

const syncGuard = globalThis as typeof globalThis & {
  __majsoulAutoSyncPromise?: Promise<void>;
};

export async function maybeAutoSyncMajsoul(): Promise<void> {
  const config = await getMajsoulConfig();
  const hasSource = Boolean(
    (config.contestUniqueId &&
      (config.contestDashboardToken || process.env.MAJSOUL_CONTEST_TOKEN?.trim())) ||
      config.syncSourceUrl,
  );
  if (!config.autoSyncEnabled || !hasSource) return;

  if (config.lastSyncAt) {
    const elapsedMs = Date.now() - new Date(config.lastSyncAt).getTime();
    if (elapsedMs < config.syncIntervalMinutes * 60 * 1000) {
      return;
    }
  }
  if (!syncGuard.__majsoulAutoSyncPromise) {
    syncGuard.__majsoulAutoSyncPromise = runMajsoulSync("auto")
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        syncGuard.__majsoulAutoSyncPromise = undefined;
      });
  }
  await syncGuard.__majsoulAutoSyncPromise;
}
