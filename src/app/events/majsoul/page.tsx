import type { Metadata } from "next";
import Link from "next/link";
import CopyLobbyButton from "@/components/majsoul/CopyLobbyButton";
import PostRow from "@/components/PostRow";
import UserAvatar from "@/components/UserAvatar";
import { getCachedMajsoulConfig, getCachedMajsoulSummary } from "@/lib/majsoul-cache";
import { RANKING_RULE_LABELS } from "@/lib/majsoul-types";
import { getAllPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const config = await getCachedMajsoulConfig();
  return {
    title: `${config.title} · 总览`,
    description: config.subtitle,
  };
}

function formatPt(pt: number): string {
  const rounded = Math.round(pt * 10) / 10;
  return rounded > 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
}

export default async function MajsoulOverviewPage() {
  const summary = await getCachedMajsoulSummary();
  const { config, registeredCount, approvedMatchesCount, yakumanCount, highlightCount, topThree } =
    summary;

  const allPosts = getAllPosts();
  const explicitSet = new Set(config.relatedPostSlugs);
  const relatedPosts = allPosts
    .filter((post) => {
      if (explicitSet.has(post.slug)) return true;
      const text = `${post.title} ${post.excerpt}`.toLowerCase();
      return text.includes("雀魂") || text.includes("文文杯") || text.includes("麻将");
    })
    .slice(0, 3);

  return (
    <div className="ms-overview">
      {/* 精简版头图与大会室赛事码 */}
      <section className="ms-hero" aria-label="赛事总览">
        <div className="ms-hero-bg">
          <img src="/media/majsoul-banner.webp" alt="" />
        </div>
        <div className="ms-hero-inner">
          <h1 className="ms-hero-title">{config.title}</h1>
          <p className="ms-hero-sub">{config.subtitle}</p>

          {config.announcement ? (
            <div className="ms-announcement">
              <span className="ms-announcement-tag">编辑部公告</span>
              <p>{config.announcement}</p>
            </div>
          ) : null}

          <div className="ms-lobby-bar">
            <div className="ms-lobby-code-box">
              <span className="ms-lobby-label">{config.lobbyName} · 大会室赛事码</span>
              <div className="ms-lobby-code-row">
                <strong className="ms-lobby-code ms-mono">
                  {config.lobbyCode || "待公布"}
                </strong>
                {config.lobbyCode ? <CopyLobbyButton code={config.lobbyCode} /> : null}
              </div>
            </div>

            <div className="ms-lobby-meta-grid">
              <div>
                <span className="ms-lobby-label">开放时间</span>
                <p>{config.scheduleText}</p>
              </div>
              <div>
                <span className="ms-lobby-label">计分方式</span>
                <p>{RANKING_RULE_LABELS[config.rankingRule]}</p>
              </div>
              <div>
                <span className="ms-lobby-label">赛况统计</span>
                <p>
                  {registeredCount} 人参赛 · {approvedMatchesCount} 局已入榜
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 双栏概览：左侧榜首速览，右侧四板块直达 */}
      <div className="ms-overview-grid">
        <section className="ms-card ms-overview-rank-card" aria-label="积分榜速览">
          <div className="ms-overview-card-head">
            <h2 className="kicker">积分榜前三速览</h2>
            <Link className="ms-link" href="/events/majsoul/leaderboard">
              完整榜单 →
            </Link>
          </div>
          {topThree.length === 0 ? (
            <p className="ms-muted">暂未产生有效榜单积分，欢迎报名后上桌切磋！</p>
          ) : (
            <ol className="ms-podium-list">
              {topThree.map((item, idx) => (
                <li key={`${item.playerName}-${idx}`} className={`ms-podium-item is-pos-${idx + 1}`}>
                  <span className="ms-rank-num">{idx + 1}</span>
                  <UserAvatar name={item.playerName} avatar={item.avatar} size={28} />
                  <div className="ms-podium-info">
                    <strong>{item.playerName}</strong>
                    <span>{item.games} 局</span>
                  </div>
                  <span className={item.validPt >= 0 ? "ms-pt-pos ms-mono" : "ms-pt-neg ms-mono"}>
                    {formatPt(item.validPt)} pt
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="ms-portal-grid" aria-label="功能板块入口">
          <Link className="ms-portal-card" href="/events/majsoul/register">
            <span className="ms-portal-kicker">01 · 报名参战</span>
            <strong>绑定雀魂 ID 与参赛名册</strong>
            <span className="ms-portal-meta">当前已报名 {registeredCount} 位选手 →</span>
          </Link>

          <Link className="ms-portal-card" href="/events/majsoul/highlights">
            <span className="ms-portal-kicker">02 · 名场面墙</span>
            <strong>牌桌高光与战绩提报</strong>
            <span className="ms-portal-meta">
              {highlightCount} 则名场面 · {yakumanCount} 次役满 →
            </span>
          </Link>

          <Link className="ms-portal-card" href="/events/majsoul/wwyd">
            <span className="ms-portal-kicker">03 · 牌理互动</span>
            <strong>文文何切 · 雀魂实牌投票</strong>
            <span className="ms-portal-meta">雀魂原生牌面 · 点击投票看点评 →</span>
          </Link>

          <Link className="ms-portal-card" href="/events/majsoul/discuss">
            <span className="ms-portal-kicker">04 · 赛事茶馆</span>
            <strong>约桌喊话与复盘讨论</strong>
            <span className="ms-portal-meta">分享牌谱心得与赛后吐槽 →</span>
          </Link>
        </section>
      </div>

      {/* 参赛引导与细则 */}
      <details className="ms-rules-box">
        <summary>如何进入雀魂大会室 & 赛制细则（首次参赛必看）</summary>
        <div className="ms-rules-grid">
          <div>
            <h3>一、三步上桌打牌</h3>
            <ol>
              <li>前往「报名参赛」绑定你的雀魂游戏昵称与数字 ID。</li>
              <li>打开《雀魂麻将》→ 主界面右侧「比赛场」→「大会室」→ 输入上方赛事码加入。</li>
              <li>在规定开放时段点击「准备匹配」，系统自动随机配桌；大会室战绩支持自动同步入榜。</li>
            </ol>
          </div>
          <div>
            <h3>二、积分计算说明</h3>
            <ul>
              <li>四人半庄/东风：<code>(终局点数 - 25000) ÷ 1000 + 顺位马 (+15 / +5 / -5 / -15)</code>。</li>
              <li>三人半庄/东风：<code>(终局点数 - 35000) ÷ 1000 + 顺位马 (+15 / 0 / -15)</code>。</li>
              <li>排行榜采用「{RANKING_RULE_LABELS[config.rankingRule]}」，兼顾碎片时间。</li>
              <li>最终名次以大会室后台记录为准，严禁刷分、代打或恶意挂机。</li>
            </ul>
          </div>
        </div>
      </details>

      {/* 相关刊物报道 */}
      {relatedPosts.length > 0 ? (
        <section className="ms-section" aria-label="刊物相关报道">
          <div className="ms-section-head">
            <h2 className="kicker">文文号外 · 相关战报</h2>
            <Link className="btn btn-ghost btn-sm" href="/submit">
              投稿赛事复盘 →
            </Link>
          </div>
          <ol className="post-rows">
            {relatedPosts.map((post) => (
              <PostRow key={post.slug} post={post} />
            ))}
          </ol>
        </section>
      ) : null}

      <aside className="ms-disclaimer" aria-label="活动声明">
        <strong>活动声明：</strong>
        本活动为泰州中学学生兴趣同好纯娱乐交流，严禁任何形式的金钱往来、赌博或代打行为；本页面及赛事不代表学校官方立场。
      </aside>
    </div>
  );
}
