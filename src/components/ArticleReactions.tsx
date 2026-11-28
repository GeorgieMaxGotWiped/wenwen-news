"use client";

import { useCallback, useEffect, useState } from "react";
import { REACTIONS, type ReactionKey, type ReactionSummary } from "@/lib/reaction-types";

export default function ArticleReactions({ slug, title }: { slug: string; title: string }) {
  const [summary, setSummary] = useState<ReactionSummary>({
    counts: { good: 0, scoop: 0, resonate: 0 },
    mine: [],
  });
  const [loaded, setLoaded] = useState(false);
  const [pendingKey, setPendingKey] = useState<ReactionKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareState, setShareState] = useState<"idle" | "copied">("idle");

  useEffect(() => {
    let active = true;
    fetch(`/api/reactions?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ReactionSummary | null) => {
        if (!active || !data) return;
        setSummary(data);
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const toggle = useCallback(
    async (reaction: ReactionKey) => {
      if (pendingKey) return;
      setPendingKey(reaction);
      setError(null);
      try {
        const res = await fetch("/api/reactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, reaction }),
        });
        const data = (await res.json().catch(() => ({}))) as Partial<ReactionSummary> & {
          error?: string;
        };
        if (!res.ok) {
          setError(data.error ?? "操作失败，请稍后再试。");
          return;
        }
        if (data.counts && Array.isArray(data.mine)) {
          setSummary({ counts: data.counts, mine: data.mine });
        }
      } catch {
        setError("网络似乎断开了，请稍后再试。");
      } finally {
        setPendingKey(null);
      }
    },
    [slug, pendingKey],
  );

  const share = useCallback(async () => {
    const url = window.location.href;
    const isTouch = window.matchMedia?.("(pointer: coarse)").matches;
    if (isTouch && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // 用户取消分享或不支持时回退到复制链接
      }
    }
    try {
      await navigator.clipboard.writeText(`${title} ${url}`);
      setShareState("copied");
      window.setTimeout(() => setShareState("idle"), 2000);
    } catch {
      setError("复制失败，请直接复制浏览器地址栏链接。");
    }
  }, [title]);

  return (
    <div className="article-reactions" aria-label="文章表态与分享">
      <div className="reaction-bar">
        <div className="reaction-group">
          {REACTIONS.map((item) => {
            const active = summary.mine.includes(item.key);
            const count = summary.counts[item.key] ?? 0;
            return (
              <button
                key={item.key}
                type="button"
                className={active ? "reaction-btn is-active" : "reaction-btn"}
                aria-pressed={active}
                disabled={pendingKey !== null}
                onClick={() => toggle(item.key)}
              >
                <span>{item.label}</span>
                {loaded && count > 0 ? <span className="reaction-count">{count}</span> : null}
              </button>
            );
          })}
        </div>
        <button type="button" className="reaction-share" onClick={share}>
          {shareState === "copied" ? "已复制链接" : "分享链接"}
        </button>
      </div>
      {error ? <p className="alert alert-error reaction-error">{error}</p> : null}
    </div>
  );
}
