import type { Metadata } from "next";
import MajsoulLeaderboard from "@/components/majsoul/MajsoulLeaderboard";
import { computeLeaderboard, getMajsoulConfig } from "@/lib/majsoul";
import { maybeAutoSyncMajsoul } from "@/lib/majsoul-sync";

export const metadata: Metadata = {
  title: "实时积分榜 · 文文杯雀魂校园赛",
};

export const dynamic = "force-dynamic";

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  }).format(new Date(iso));

export default async function MajsoulLeaderboardPage() {
  await maybeAutoSyncMajsoul();
  const config = await getMajsoulConfig();
  const [allLeaderboard, fourLeaderboard, threeLeaderboard] = await Promise.all([
    computeLeaderboard(config.season, config.rankingRule, "all"),
    computeLeaderboard(config.season, config.rankingRule, "4p"),
    computeLeaderboard(config.season, config.rankingRule, "3p"),
  ]);

  return (
    <div className="ms-subpage">
      {config.lastSyncAt ? (
        <p className="ms-sync-note">
          大会室数据最近同步：{formatTime(config.lastSyncAt)}
          {config.lastSyncSummary ? `（${config.lastSyncSummary}）` : ""}
        </p>
      ) : null}
      <MajsoulLeaderboard
        rankingRule={config.rankingRule}
        allEntries={allLeaderboard}
        fourPlayerEntries={fourLeaderboard}
        threePlayerEntries={threeLeaderboard}
      />
    </div>
  );
}
