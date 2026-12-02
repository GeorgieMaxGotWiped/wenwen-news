import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import CommentSection from "@/components/CommentSection";
import CopyLobbyButton from "@/components/majsoul/CopyLobbyButton";
import MajsoulHighlightWall from "@/components/majsoul/MajsoulHighlightWall";
import MajsoulLeaderboard from "@/components/majsoul/MajsoulLeaderboard";
import MajsoulRecordForm from "@/components/majsoul/MajsoulRecordForm";
import MajsoulRegisterPanel from "@/components/majsoul/MajsoulRegisterPanel";
import MajsoulWwydWidget from "@/components/majsoul/MajsoulWwydWidget";
import PostRow from "@/components/PostRow";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import {
  computeLeaderboard,
  getMajsoulConfig,
  getUserRegistration,
  getWwydPuzzleViews,
  listHighlights,
  listMatchRecords,
  listRegistrations,
} from "@/lib/majsoul";
import { EVENT_STATUS_LABELS, RANKING_RULE_LABELS } from "@/lib/majsoul-types";
import { getAllPosts } from "@/lib/posts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const config = await getMajsoulConfig();
  return {
    title: config.title,
    description: config.subtitle,
  };
}

export default async function MajsoulEventPage() {
  const [config, activeUser, cookieStore] = await Promise.all([
    getMajsoulConfig(),
    getActiveUser(),
    cookies(),
  ]);

  const visitorId = cookieStore.get("wenwen_visitor")?.value;
  const actorKey = activeUser
    ? `u:${activeUser.id}`
    : visitorId && /^[a-f0-9]{24,64}$/.test(visitorId)
      ? `g:${visitorId}`
      : null;

  const [
    registrations,
    myRegistration,
    allLeaderboard,
    fourLeaderboard,
    threeLeaderboard,
    highlights,
    wwydPuzzles,
    myRecords,
  ] = await Promise.all([
    listRegistrations(config.season, false),
    activeUser ? getUserRegistration(config.season, activeUser.id) : Promise.resolve(null),
    computeLeaderboard(config.season, config.rankingRule, "all"),
    computeLeaderboard(config.season, config.rankingRule, "4p"),
    computeLeaderboard(config.season, config.rankingRule, "3p"),
    listHighlights(config.season, actorKey),
    getWwydPuzzleViews(actorKey, true),
    activeUser
      ? listMatchRecords(config.season, { userId: activeUser.id, limit: 10 })
      : Promise.resolve([]),
  ]);

  const admin = activeUser ? isAdminEmail(activeUser.email) : false;

  const allPosts = getAllPosts();
  const explicitSet = new Set(config.relatedPostSlugs);
  const relatedPosts = allPosts
    .filter((post) => {
      if (explicitSet.has(post.slug)) return true;
      const text = `${post.title} ${post.excerpt}`.toLowerCase();
      return text.includes("雀魂") || text.includes("文文杯") || text.includes("麻将");
    })
    .slice(0, 4);

  return (
    <div className="ms-page">
      {/* 头图与赛事号外看板 */}
      <section className="ms-hero" aria-label="赛事总览">
        <div className="ms-hero-bg">
          <img src="/media/majsoul-banner.webp" alt="" />
        </div>
        <div className="ms-hero-inner">
          <div className="ms-hero-top">
            <span className={`ms-status-pill is-${config.status}`}>
              {EVENT_STATUS_LABELS[config.status]}
            </span>
            <span className="ms-season-tag">赛季 {config.season.toUpperCase()}</span>
            {admin ? (
              <Link className="btn btn-ghost btn-sm ms-admin-jump" href="/review/majsoul">
                赛事管理后台 →
              </Link>
            ) : null}
          </div>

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
              <span className="ms-lobby-label">
                {config.lobbyName} · 大会室赛事码
              </span>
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
                <span className="ms-lobby-label">参与概况</span>
                <p>
                  {registrations.length} 人报名 · {allLeaderboard.reduce((s, e) => s + e.games, 0)} 局已核验
                </p>
              </div>
            </div>
          </div>

          <nav className="ms-quick-nav" aria-label="页面锚点导航">
            <a href="#leaderboard">实时积分榜</a>
            <a href="#register">报名与名册</a>
            <a href="#submit-record">提报战绩</a>
            <a href="#highlights">牌桌名场面</a>
            <a href="#wwyd">文文何切</a>
            <a href="#comments">赛事茶馆</a>
          </nav>
        </div>
      </section>

      {/* 大会室参赛流程与规则说明 */}
      <details className="ms-rules-box">
        <summary>如何进入雀魂大会室 & 赛制细则（首次参赛必看）</summary>
        <div className="ms-rules-grid">
          <div>
            <h3>一、三步上桌打牌</h3>
            <ol>
              <li>在本页「报名与参赛名册」绑定你的雀魂游戏昵称与数字 ID。</li>
              <li>打开《雀魂麻将》→ 主界面右侧「比赛场」→「大会室」→ 输入上方赛事码加入。</li>
              <li>在规定开放时段点击「准备匹配」，系统自动随机配桌；打完可在下方提报牌谱/名场面。</li>
            </ol>
          </div>
          <div>
            <h3>二、积分计算说明</h3>
            <ul>
              <li>四人半庄/东风：<code>(终局点数 - 25000) ÷ 1000 + 顺位马 (+15 / +5 / -5 / -15)</code>。</li>
              <li>三人半庄/东风：<code>(终局点数 - 35000) ÷ 1000 + 顺位马 (+15 / 0 / -15)</code>。</li>
              <li>排行榜采用「{RANKING_RULE_LABELS[config.rankingRule]}」，避免靠肝场次碾压课业忙的同学。</li>
              <li>最终名次以编辑部核验大会室后台记录为准，发现刷分、代打或恶意挂机将取消资格。</li>
            </ul>
          </div>
        </div>
      </details>

      {/* 实时积分榜 */}
      <MajsoulLeaderboard
        rankingRule={config.rankingRule}
        allEntries={allLeaderboard}
        fourPlayerEntries={fourLeaderboard}
        threePlayerEntries={threeLeaderboard}
      />

      {/* 报名与参赛名册 */}
      <MajsoulRegisterPanel
        loggedIn={Boolean(activeUser)}
        eventStatus={config.status}
        myRegistration={myRegistration}
        registrations={registrations}
      />

      {/* 提报战绩与名场面 */}
      <MajsoulRecordForm
        loggedIn={Boolean(activeUser)}
        eventStatus={config.status}
        registration={myRegistration}
        myRecords={myRecords}
      />

      {/* 牌桌名场面墙 */}
      <MajsoulHighlightWall initialItems={highlights} />

      {/* 文文何切互动 */}
      <MajsoulWwydWidget initialPuzzles={wwydPuzzles} />

      {/* 相关刊物报道与征稿联动 */}
      <section className="ms-section" aria-label="刊物战报与征稿">
        <div className="ms-section-head">
          <div>
            <h2 className="kicker">文文号外 · 相关战报与征稿</h2>
            <p className="ms-section-desc">
              欢迎把你的赛后复盘、对局心理战或冠军专访写成文章投给编辑部，入选将在副刊/校园栏目刊登。
            </p>
          </div>
          <Link className="btn btn-ghost btn-sm" href="/submit">
            投稿赛事复盘 →
          </Link>
        </div>

        {relatedPosts.length > 0 ? (
          <ol className="post-rows">
            {relatedPosts.map((post) => (
              <PostRow key={post.slug} post={post} />
            ))}
          </ol>
        ) : (
          <div className="ms-card ms-empty-card">
            <p className="ms-muted">
              首届「文文杯」特约战报征集中！欢迎前往{" "}
              <Link className="ms-link" href="/submit">
                投稿页面
              </Link>{" "}
              撰写你的牌桌故事，标题或正文提及「雀魂」或「文文杯」即可自动关联到本专版。
            </p>
          </div>
        )}
      </section>

      {/* 合规声明 */}
      <aside className="ms-disclaimer" aria-label="活动声明">
        <strong>活动声明：</strong>
        本活动为泰州中学学生兴趣同好纯娱乐交流，严禁任何形式的金钱往来、赌博或代打行为；本页面及赛事不代表学校官方立场。
      </aside>

      {/* 赛事茶馆（复用站内评论区） */}
      <CommentSection slug="event-majsoul" loginNext="/events/majsoul#comments" />
    </div>
  );
}
