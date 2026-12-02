"use client";

import { useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import {
  RANKING_RULE_LABELS,
  type LeaderboardEntry,
  type MajsoulRankingRule,
} from "@/lib/majsoul-types";

type ModeTab = "all" | "4p" | "3p";

function formatPt(pt: number): string {
  const rounded = Math.round(pt * 10) / 10;
  return rounded > 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
}

export default function MajsoulLeaderboard({
  rankingRule,
  allEntries,
  fourPlayerEntries,
  threePlayerEntries,
}: {
  rankingRule: MajsoulRankingRule;
  allEntries: LeaderboardEntry[];
  fourPlayerEntries: LeaderboardEntry[];
  threePlayerEntries: LeaderboardEntry[];
}) {
  const [tab, setTab] = useState<ModeTab>("all");

  const entries =
    tab === "4p" ? fourPlayerEntries : tab === "3p" ? threePlayerEntries : allEntries;

  return (
    <section id="leaderboard" className="ms-section">
      <div className="ms-section-head">
        <div>
          <h2 className="kicker">实时积分榜</h2>
          <p className="ms-section-desc">
            当前赛制：<strong>{RANKING_RULE_LABELS[rankingRule]}</strong>（顺位马 四麻 +15/+5/-5/-15，三麻 +15/0/-15）。
          </p>
        </div>
        <div className="ms-tab-group" role="tablist" aria-label="对局类型筛选">
          {(
            [
              { key: "all", label: "全部对局" },
              { key: "4p", label: "四人麻将" },
              { key: "3p", label: "三人麻将" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className={tab === item.key ? "ms-tab is-active" : "ms-tab"}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="ms-card ms-empty-card">
          <p className="ms-muted">该分组暂时还没有已核验的对局战绩，打完一局后在下方提报战绩即可上榜！</p>
        </div>
      ) : (
        <div className="ms-table-wrap">
          <table className="ms-table">
            <thead>
              <tr>
                <th>名次</th>
                <th>选手</th>
                <th className="num">有效积分</th>
                <th className="num">场次</th>
                <th className="num">平均顺位</th>
                <th className="num">一位率</th>
                <th className="num">1/2/3/4位</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, idx) => {
                const rank = idx + 1;
                const rankClass =
                  rank === 1
                    ? "ms-rank-1"
                    : rank === 2
                      ? "ms-rank-2"
                      : rank === 3
                        ? "ms-rank-3"
                        : "";
                return (
                  <tr key={entry.key} className={rankClass}>
                    <td>
                      <span className="ms-rank-num">{rank}</span>
                    </td>
                    <td>
                      <div className="ms-player-cell">
                        <UserAvatar name={entry.playerName} avatar={entry.avatar} size={30} />
                        <div>
                          <div className="ms-player-name-row">
                            <span className="ms-player-name">{entry.playerName}</span>
                            {entry.rankLabel ? (
                              <span className="ms-rank-chip">{entry.rankLabel}</span>
                            ) : null}
                            {entry.yakumanCount > 0 ? (
                              <span className="honor-badge honor-badge-crimson">
                                役满×{entry.yakumanCount}
                              </span>
                            ) : null}
                            {entry.badges.slice(0, 2).map((b) => (
                              <span key={b.id} className={`honor-badge honor-badge-${b.tone}`}>
                                {b.label}
                              </span>
                            ))}
                          </div>
                          {entry.majsoulUid ? (
                            <div className="ms-player-sub ms-mono">UID {entry.majsoulUid}</div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="num">
                      <span className={entry.validPt >= 0 ? "ms-pt-pos" : "ms-pt-neg"}>
                        {formatPt(entry.validPt)}
                      </span>
                      {entry.games > entry.validGames ? (
                        <span className="ms-pt-sub" title="全部对局累计 PT">
                          总 {formatPt(entry.totalPt)}
                        </span>
                      ) : null}
                    </td>
                    <td className="num">{entry.games}</td>
                    <td className="num">{entry.avgPlacement.toFixed(2)}</td>
                    <td className="num">{entry.topRate}%</td>
                    <td className="num ms-mono">{entry.placements.join("/")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
