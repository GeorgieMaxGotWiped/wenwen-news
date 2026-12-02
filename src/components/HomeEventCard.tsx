"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EVENT_STATUS_LABELS, type MajsoulEventStatus } from "@/lib/majsoul-types";

type SummaryPayload = {
  config: {
    title: string;
    subtitle: string;
    status: MajsoulEventStatus;
    lobbyCode: string;
    scheduleText: string;
    showHomeBanner: boolean;
  };
  registeredCount: number;
  approvedMatchesCount: number;
  yakumanCount: number;
  highlightCount: number;
  topThree: Array<{
    playerName: string;
    validPt: number;
    games: number;
  }>;
};

export default function HomeEventCard() {
  const [data, setData] = useState<SummaryPayload | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/events/majsoul/summary", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: SummaryPayload | null) => {
        if (active && payload) setData(payload);
      })
      .catch(() => {
        // 静默忽略，不影响首页正常展示
      });
    return () => {
      active = false;
    };
  }, []);

  if (!data || !data.config.showHomeBanner) {
    return null;
  }

  const { config, registeredCount, approvedMatchesCount, topThree } = data;

  return (
    <section className="ms-home-card" aria-label="校园雀魂活动">
      <div className="ms-home-card-top">
        <span className="ms-home-kicker">号外 · 校园赛事</span>
        <span className={`ms-status-pill is-${config.status}`}>
          {EVENT_STATUS_LABELS[config.status]}
        </span>
      </div>
      <h2 className="ms-home-title">
        <Link href="/events/majsoul">{config.title}</Link>
      </h2>
      <p className="ms-home-sub">{config.scheduleText}</p>

      {config.lobbyCode ? (
        <div className="ms-home-lobby">
          <span>大会室赛事码</span>
          <strong className="ms-mono">{config.lobbyCode}</strong>
        </div>
      ) : null}

      <div className="ms-home-stats">
        <span>{registeredCount} 人已报名</span>
        <span>·</span>
        <span>{approvedMatchesCount} 局已入榜</span>
      </div>

      {topThree.length > 0 ? (
        <ol className="ms-home-leaders">
          {topThree.map((item, idx) => (
            <li key={`${item.playerName}-${idx}`}>
              <span className="ms-home-leader-name">
                #{idx + 1} {item.playerName}
              </span>
              <span className={item.validPt >= 0 ? "ms-pt-pos ms-mono" : "ms-pt-neg ms-mono"}>
                {item.validPt > 0 ? `+${item.validPt.toFixed(1)}` : item.validPt.toFixed(1)}
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      <Link className="btn btn-primary btn-sm ms-home-cta" href="/events/majsoul">
        进入大会室专版 →
      </Link>
    </section>
  );
}
