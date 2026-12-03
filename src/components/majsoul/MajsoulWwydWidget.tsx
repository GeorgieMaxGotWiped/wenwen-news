"use client";

import { useCallback, useState } from "react";
import MahjongTile from "@/components/MahjongTile";
import { tileDisplayName, type WwydPuzzleView } from "@/lib/majsoul-types";

export default function MajsoulWwydWidget({
  initialPuzzles,
}: {
  initialPuzzles: WwydPuzzleView[];
}) {
  const [puzzles, setPuzzles] = useState(initialPuzzles);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const puzzle = puzzles[activeIndex];

  const vote = useCallback(
    async (puzzleId: string, tile: string) => {
      if (pending) return;
      setPending(true);
      setError(null);
      try {
        const res = await fetch("/api/events/majsoul/wwyd", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ puzzleId, tile }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          puzzle?: WwydPuzzleView;
          error?: string;
        };
        if (!res.ok || !data.puzzle) {
          setError(data.error ?? "投票失败，请稍后再试。");
          return;
        }
        setPuzzles((prev) =>
          prev.map((item) => (item.id === data.puzzle!.id ? data.puzzle! : item)),
        );
      } catch {
        setError("网络似乎断开了，请稍后再试。");
      } finally {
        setPending(false);
      }
    },
    [pending],
  );

  if (!puzzle) return null;

  const hasVoted = puzzle.myVote !== null;

  return (
    <section id="wwyd" className="ms-section">
      <div className="ms-section-head">
        <div>
          <h2 className="kicker">文文何切 · 牌理互动</h2>
          <p className="ms-section-desc">
            点击下方候选切牌即可投票（无需登录也能参与），投票后即时揭晓全站选择分布与编辑部牌理点评。
          </p>
        </div>
        {puzzles.length > 1 ? (
          <div className="ms-tab-group" role="tablist" aria-label="切换何切题目">
            {puzzles.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                className={idx === activeIndex ? "ms-tab is-active" : "ms-tab"}
                onClick={() => {
                  setActiveIndex(idx);
                  setError(null);
                }}
              >
                第 {idx + 1} 题
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="ms-card ms-wwyd-card">
        <div className="ms-wwyd-header">
          <div>
            <h3 className="ms-wwyd-title">{puzzle.title}</h3>
            <p className="ms-wwyd-round">{puzzle.roundInfo}</p>
          </div>
          <div className="ms-dora-box">
            <span className="ms-dora-label">宝牌指示牌</span>
            <MahjongTile code={puzzle.doraIndicator} size="sm" />
          </div>
        </div>

        <div className="ms-hand-table" aria-label="当前手牌">
          <div className="ms-hand-tiles">
            {puzzle.handTiles.map((code, idx) => (
              <MahjongTile key={`${code}-${idx}`} code={code} size="md" />
            ))}
          </div>
          <div className="ms-tsumo-slot">
            <span className="ms-tsumo-label">摸牌</span>
            <MahjongTile code={puzzle.tsumoTile} size="md" />
          </div>
        </div>

        <div className="ms-wwyd-choices">
          <span className="ms-choices-label">你会切哪一张？（点击牌面投票）</span>
          <div className="ms-choice-tiles">
            {puzzle.options.map((tile) => (
              <div key={tile} className="ms-choice-item">
                <MahjongTile
                  code={tile}
                  size="lg"
                  selected={puzzle.myVote === tile}
                  recommended={hasVoted && puzzle.recommendedTile === tile}
                  disabled={pending}
                  onClick={() => vote(puzzle.id, tile)}
                />
                <span className="ms-choice-name">{tileDisplayName(tile)}</span>
              </div>
            ))}
          </div>
        </div>

        {error ? <p className="alert alert-error">{error}</p> : null}

        {hasVoted ? (
          <div className="ms-wwyd-result">
            <div className="ms-wwyd-bars">
              <div className="ms-wwyd-result-head">
                <span>
                  你选择了 <strong>{tileDisplayName(puzzle.myVote!)}</strong>
                </span>
                <span className="ms-muted">共 {puzzle.totalVotes} 票（可点击其他牌改票）</span>
              </div>
              {puzzle.options.map((tile) => {
                const votes = puzzle.votesByTile[tile] ?? 0;
                const pct =
                  puzzle.totalVotes > 0 ? Math.round((votes / puzzle.totalVotes) * 100) : 0;
                const isRec = puzzle.recommendedTile === tile;
                const isMine = puzzle.myVote === tile;
                return (
                  <div key={tile} className="ms-vote-row">
                    <div className="ms-vote-label">
                      <span>
                        {tileDisplayName(tile)}
                        {isRec ? <em className="ms-rec-tag">推荐</em> : null}
                        {isMine ? <em className="ms-mine-tag">你的选择</em> : null}
                      </span>
                      <span className="ms-mono">
                        {votes} 票 ({pct}%)
                      </span>
                    </div>
                    <div className="ms-vote-track">
                      <div
                        className={isRec ? "ms-vote-fill is-rec" : "ms-vote-fill"}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="ms-wwyd-analysis">
              <div className="ms-analysis-kicker">编辑部牌理点评</div>
              <p>{puzzle.analysis}</p>
            </div>
          </div>
        ) : (
          <p className="ms-wwyd-hint">选择一张候选手牌后，将显示大家的投票分布与参考解析。</p>
        )}
      </div>
    </section>
  );
}
