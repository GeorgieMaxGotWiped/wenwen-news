"use client";

import { useCallback, useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import { MATCH_MODE_LABELS, type HighlightItem } from "@/lib/majsoul-types";
import { REACTIONS, type ReactionKey } from "@/lib/reaction-types";

export default function MajsoulHighlightWall({
  initialItems,
}: {
  initialItems: HighlightItem[];
}) {
  const [items, setItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);

  const toggleReaction = useCallback(
    async (recordId: string, reaction: ReactionKey) => {
      if (busyId) return;
      setBusyId(`${recordId}:${reaction}`);
      try {
        const res = await fetch("/api/reactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: `ms-hl-${recordId}`, reaction }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          counts?: { good: number; scoop: number; resonate: number };
          mine?: ReactionKey[];
        };
        if (data.counts && Array.isArray(data.mine)) {
          setItems((prev) =>
            prev.map((item) =>
              item.id === recordId
                ? { ...item, reactionCounts: data.counts!, myReactions: data.mine! }
                : item,
            ),
          );
        }
      } finally {
        setBusyId(null);
      }
    },
    [busyId],
  );

  return (
    <section id="highlights" className="ms-section">
      <div className="ms-section-head">
        <div>
          <h2 className="kicker">文文号外 · 牌桌名场面墙</h2>
          <p className="ms-section-desc">
            役满和牌、海底捞月、逆风翻盘——围观大会室最精彩的牌谱与截图，点击「大新闻！」为神仙打牌喝彩。
          </p>
        </div>
        <span className="ms-pill-stat">{items.length} 则特报</span>
      </div>

      {items.length === 0 ? (
        <div className="ms-card ms-empty-card">
          <p className="ms-muted">名场面墙暂时虚位以待，欢迎率先投稿你的高光牌谱！</p>
        </div>
      ) : (
        <div className="ms-highlight-grid">
          {items.map((item) => (
            <article
              key={item.id}
              className={item.isYakuman ? "ms-highlight-card is-yakuman" : "ms-highlight-card"}
            >
              {item.screenshotUrl ? (
                <a
                  className="ms-highlight-media"
                  href={item.screenshotUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <img src={item.screenshotUrl} alt={item.highlightTitle ?? "牌局截图"} />
                  {item.isYakuman ? <span className="ms-yakuman-ribbon">役满特报</span> : null}
                </a>
              ) : null}

              <div className="ms-highlight-body">
                <div className="ms-highlight-tags">
                  <span className="tag">{MATCH_MODE_LABELS[item.matchMode]}</span>
                  <span className="ms-highlight-score">
                    第 {item.placement} 位 · {item.rawScore} 点
                  </span>
                  {item.isYakuman && !item.screenshotUrl ? (
                    <span className="honor-badge honor-badge-crimson">役满</span>
                  ) : null}
                </div>

                <h3 className="ms-highlight-title">
                  {item.highlightTitle || `${item.playerName} 的高光对局`}
                </h3>

                {item.highlightNote ? (
                  <p className="ms-highlight-note">{item.highlightNote}</p>
                ) : null}

                <div className="ms-highlight-author">
                  <UserAvatar name={item.playerName} avatar={item.avatar} size={24} />
                  <span>{item.playerName}</span>
                  {item.badges.slice(0, 1).map((b) => (
                    <span key={b.id} className={`honor-badge honor-badge-${b.tone}`}>
                      {b.label}
                    </span>
                  ))}
                  {item.paipuUrl ? (
                    <a
                      className="ms-paipu-link"
                      href={item.paipuUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      观看牌谱 ↗
                    </a>
                  ) : null}
                </div>

                <div className="ms-highlight-reactions">
                  {REACTIONS.map((r) => {
                    const active = item.myReactions.includes(r.key);
                    const count = item.reactionCounts[r.key] ?? 0;
                    return (
                      <button
                        key={r.key}
                        type="button"
                        className={active ? "reaction-btn is-active" : "reaction-btn"}
                        disabled={busyId !== null}
                        onClick={() => toggleReaction(item.id, r.key)}
                      >
                        <span>{r.label}</span>
                        {count > 0 ? <span className="reaction-count">{count}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
