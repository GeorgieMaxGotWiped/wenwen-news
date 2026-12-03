export type MajsoulEventStatus = "upcoming" | "signup" | "ongoing" | "ended";

export type MajsoulRankingRule = "best5" | "best3" | "total";

export type MajsoulMatchMode = "4p_hanchan" | "4p_tonpuu" | "3p_hanchan" | "3p_tonpuu";

export type MajsoulRecordStatus = "pending" | "approved" | "rejected";

export type BadgeTone = "gold" | "jade" | "crimson";

export type UserBadge = {
  id: string;
  userId: string;
  label: string;
  tone: BadgeTone;
  eventKey: string;
  grantedAt: string;
};

export type MajsoulConfig = {
  season: string;
  title: string;
  subtitle: string;
  status: MajsoulEventStatus;
  lobbyCode: string;
  lobbyName: string;
  scheduleText: string;
  rankingRule: MajsoulRankingRule;
  announcement: string;
  showHomeBanner: boolean;
  relatedPostSlugs: string[];
  autoSyncEnabled: boolean;
  syncSourceUrl: string;
  syncAuthHeader: string;
  syncIntervalMinutes: number;
  syncDefaultMode: MajsoulMatchMode;
  syncWebhookSecret: string;
  contestUniqueId: string;
  contestSeasonId: string;
  contestApiHost: string;
  contestDashboardUrl: string;
  contestDashboardToken: string;
  lastSyncAt: string | null;
  lastSyncSummary: string | null;
};

export type MajsoulSyncLog = {
  id: string;
  season: string;
  triggerType: string;
  sourceLabel: string;
  status: "ok" | "error";
  importedCount: number;
  skippedCount: number;
  message?: string;
  createdAt: string;
};

export type MajsoulRegistration = {
  season: string;
  userId: string;
  majsoulName: string;
  majsoulUid: string;
  rankLabel?: string;
  note?: string;
  status: "approved" | "withdrawn";
  createdAt: string;
  updatedAt: string;
  userName?: string;
  userAvatar?: string | null;
  badges?: UserBadge[];
};

export type MajsoulRecord = {
  id: string;
  season: string;
  userId?: string;
  playerName: string;
  majsoulUid?: string;
  matchMode: MajsoulMatchMode;
  placement: number;
  rawScore: number;
  pt: number;
  paipuUrl?: string;
  screenshotUrl?: string;
  highlightTitle?: string;
  highlightNote?: string;
  isYakuman: boolean;
  source: "player" | "admin";
  status: MajsoulRecordStatus;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
};

export type LeaderboardEntry = {
  key: string;
  userId?: string;
  playerName: string;
  majsoulUid?: string;
  avatar?: string | null;
  rankLabel?: string;
  badges: UserBadge[];
  games: number;
  validGames: number;
  validPt: number;
  totalPt: number;
  avgPlacement: number;
  topRate: number;
  placements: [number, number, number, number];
  yakumanCount: number;
  bestSinglePt: number;
};

export type HighlightItem = MajsoulRecord & {
  avatar?: string | null;
  badges: UserBadge[];
  reactionCounts: { good: number; scoop: number; resonate: number };
  myReactions: Array<"good" | "scoop" | "resonate">;
};

export type WwydPuzzle = {
  id: string;
  title: string;
  roundInfo: string;
  doraIndicator: string;
  handTiles: string[];
  tsumoTile: string;
  options: string[];
  recommendedTile?: string;
  analysis: string;
  isActive: boolean;
  createdAt: string;
};

export type WwydPuzzleView = WwydPuzzle & {
  totalVotes: number;
  votesByTile: Record<string, number>;
  myVote: string | null;
};

export const EVENT_STATUS_LABELS: Record<MajsoulEventStatus, string> = {
  upcoming: "筹备中",
  signup: "报名中",
  ongoing: "进行中",
  ended: "已完赛",
};

export const RANKING_RULE_LABELS: Record<MajsoulRankingRule, string> = {
  best5: "最佳 5 场积分之和",
  best3: "最佳 3 场积分之和",
  total: "全部场次累计总分",
};

export const MATCH_MODE_LABELS: Record<MajsoulMatchMode, string> = {
  "4p_hanchan": "四人半庄",
  "4p_tonpuu": "四人东风",
  "3p_hanchan": "三人半庄",
  "3p_tonpuu": "三人东风",
};

export const RANK_PRESETS = [
  "初心",
  "雀士",
  "雀杰",
  "雀豪",
  "雀圣",
  "魂天",
] as const;

export const BADGE_PRESETS: Array<{ label: string; tone: BadgeTone }> = [
  { label: "文文杯 S1 冠军", tone: "gold" },
  { label: "文文杯 S1 亚军", tone: "gold" },
  { label: "文文杯 S1 季军", tone: "gold" },
  { label: "役满达成", tone: "crimson" },
  { label: "雀魂牌桌名记者", tone: "jade" },
];

export function isMatchMode(value: string): value is MajsoulMatchMode {
  return value in MATCH_MODE_LABELS;
}

export function isEventStatus(value: string): value is MajsoulEventStatus {
  return value in EVENT_STATUS_LABELS;
}

export function isRankingRule(value: string): value is MajsoulRankingRule {
  return value in RANKING_RULE_LABELS;
}

export function isThreePlayerMode(mode: MajsoulMatchMode): boolean {
  return mode === "3p_hanchan" || mode === "3p_tonpuu";
}

/**
 * 按标准雀魂通算规则计算单局 PT：
 * 四麻：(终局点数 - 25000) / 1000 + 顺位马 (+15 / +5 / -5 / -15)
 * 三麻：(终局点数 - 35000) / 1000 + 顺位马 (+15 / 0 / -15)
 */
export function calculateMajsoulPt(
  mode: MajsoulMatchMode,
  placement: number,
  rawScore: number,
): number {
  const is3p = isThreePlayerMode(mode);
  const base = is3p ? 35000 : 25000;
  const umaTable = is3p ? [15, 0, -15] : [15, 5, -5, -15];
  const idx = Math.max(0, Math.min(umaTable.length - 1, Math.round(placement) - 1));
  const uma = umaTable[idx] ?? 0;
  return Math.round(((rawScore - base) / 1000 + uma) * 10) / 10;
}

const ALLOWED_PAIPU_HOSTS = new Set([
  "game.maj-soul.com",
  "game.maj-soul.net",
  "mahjongsoul.game.yo-star.com",
  "mahjongsoul.yo-star.com",
]);

export function validatePaipuUrl(input: string): { ok: true; url?: string } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) return { ok: true };
  if (trimmed.length > 400) {
    return { ok: false, error: "牌谱链接过长，请检查后重试。" };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "牌谱链接必须使用 https:// 协议。" };
    }
    if (!ALLOWED_PAIPU_HOSTS.has(parsed.hostname.toLowerCase())) {
      return {
        ok: false,
        error: "仅支持雀魂官方牌谱域名（maj-soul.com / maj-soul.net / mahjongsoul.game.yo-star.com）。",
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: "牌谱链接格式不正确。" };
  }
}

const TILE_PATTERN = /^(?:[0-9][mps]|[1-7]z)$/;

export function isValidTileCode(code: string): boolean {
  return TILE_PATTERN.test(code.trim().toLowerCase());
}

export function parseTileList(raw: string): string[] {
  const tokens = raw
    .trim()
    .split(/[\s,，]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const result: string[] = [];
  for (const token of tokens) {
    if (isValidTileCode(token)) {
      result.push(token);
      continue;
    }
    // 支持连续 MPSZ 写法，如 23450m
    const compact = token.match(/(?:\d+[mpsz])+/i);
    if (compact) {
      const groups = token.match(/\d+[mpsz]/gi) ?? [];
      for (const group of groups) {
        const suit = group.slice(-1).toLowerCase();
        for (const ch of group.slice(0, -1)) {
          const candidate = `${ch}${suit}`;
          if (isValidTileCode(candidate)) {
            result.push(candidate);
          }
        }
      }
    }
  }
  return result;
}

const NUM_CN = ["赤五", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const SUIT_CN: Record<string, string> = { m: "万", p: "筒", s: "索" };
const HONOR_CN: Record<string, string> = {
  "1": "东",
  "2": "南",
  "3": "西",
  "4": "北",
  "5": "白",
  "6": "发",
  "7": "中",
};

export function tileDisplayName(code: string): string {
  const norm = code.trim().toLowerCase();
  if (!isValidTileCode(norm)) return code;
  const num = norm[0];
  const suit = norm[1];
  if (suit === "z") {
    return HONOR_CN[num] ?? norm;
  }
  const n = Number(num);
  return `${NUM_CN[n] ?? num}${SUIT_CN[suit] ?? suit}`;
}
