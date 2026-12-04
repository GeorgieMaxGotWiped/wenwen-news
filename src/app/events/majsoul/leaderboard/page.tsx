import type { Metadata } from "next";
import { after } from "next/server";
import MajsoulLeaderboard from "@/components/majsoul/MajsoulLeaderboard";
import { getCachedAllLeaderboards, getCachedMajsoulConfig } from "@/lib/majsoul-cache";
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
  after(() => maybeAutoSyncMajsoul());
  const config = await getCachedMajsoulConfig();
  const leaderboards = await getCachedAllLeaderboards(config.season, config.rankingRule);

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
        allEntries={leaderboards.all}
        fourPlayerEntries={leaderboards.fourPlayer}
        threePlayerEntries={leaderboards.threePlayer}
      />
    </div>
  );
}
