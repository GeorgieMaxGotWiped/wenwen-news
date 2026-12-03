import type { Metadata } from "next";
import Link from "next/link";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { listSiteEvents } from "@/lib/events";
import { getMajsoulSummary } from "@/lib/majsoul";

export const metadata: Metadata = {
  title: "活动广场",
  description: "《文文。新闻》校园活动与同好赛事栏目",
};

export const dynamic = "force-dynamic";

export default async function EventsCenterPage() {
  const activeUser = await getActiveUser();
  const admin = activeUser ? isAdminEmail(activeUser.email) : false;

  const [events, majsoulSummary] = await Promise.all([
    listSiteEvents({ includeUnpublished: admin }),
    getMajsoulSummary(),
  ]);

  return (
    <div className="ms-page">
      <div className="page-head">
        <div>
          <h1 className="section-title">活动广场</h1>
          <p className="ms-section-desc">
            《文文。新闻》策划的校园同好活动、赛事专版与互动栏目，均由此进入。
          </p>
        </div>
        {admin ? (
          <div className="page-head-actions">
            <Link className="btn btn-ghost btn-sm" href="/review/events">
              管理活动上下架
            </Link>
            <Link className="btn btn-ghost btn-sm" href="/review/majsoul">
              雀魂赛事后台
            </Link>
          </div>
        ) : null}
      </div>

      {events.length === 0 ? (
        <div className="ms-card ms-empty-card">
          <p className="ms-muted">当前暂无正在上架的校园活动，敬请期待下一期特刊！</p>
        </div>
      ) : (
        <div className="events-grid">
          {events.map((event) => {
            const isMajsoul = event.slug === "majsoul";
            return (
              <article
                key={event.slug}
                className={event.published ? "event-card" : "event-card is-unpublished"}
              >
                {event.coverUrl ? (
                  <Link className="event-card-cover" href={event.href}>
                    <img src={event.coverUrl} alt={event.title} />
                  </Link>
                ) : null}

                <div className="event-card-body">
                  <div className="event-card-meta">
                    <span className="tag">{event.categoryLabel}</span>
                    <span className="ms-status-pill is-ongoing">{event.statusLabel}</span>
                    {!event.published ? (
                      <span className="chip chip-rejected">已下架 · 仅管理员可见</span>
                    ) : null}
                  </div>

                  <h2 className="event-card-title">
                    <Link href={event.href}>{event.title}</Link>
                  </h2>

                  {event.subtitle ? (
                    <p className="event-card-sub">{event.subtitle}</p>
                  ) : null}

                  {event.summary ? (
                    <p className="event-card-summary">{event.summary}</p>
                  ) : null}

                  {isMajsoul ? (
                    <div className="event-card-stats">
                      <span>大会室：{majsoulSummary.config.lobbyCode || "待公布"}</span>
                      <span>·</span>
                      <span>{majsoulSummary.registeredCount} 人报名</span>
                      <span>·</span>
                      <span>{majsoulSummary.approvedMatchesCount} 局已入榜</span>
                    </div>
                  ) : event.scheduleText ? (
                    <p className="event-card-schedule">{event.scheduleText}</p>
                  ) : null}

                  <div className="event-card-foot">
                    <Link className="btn btn-primary btn-sm" href={event.href}>
                      {isMajsoul ? "进入文文杯专版 →" : "查看活动 →"}
                    </Link>
                    {isMajsoul && event.published ? (
                      <div className="event-card-sublinks">
                        <Link href="/events/majsoul/leaderboard">积分榜</Link>
                        <Link href="/events/majsoul/register">报名</Link>
                        <Link href="/events/majsoul/wwyd">文文何切</Link>
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
