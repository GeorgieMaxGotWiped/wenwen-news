import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { listSiteEvents } from "@/lib/events";
import {
  createSiteEventAction,
  deleteSiteEventAction,
  toggleEventFeaturedAction,
  toggleEventPublishAction,
  updateSiteEventAction,
} from "@/lib/events-actions";

export const metadata: Metadata = {
  title: "活动上架管理",
};

export const dynamic = "force-dynamic";

const MSG_LABELS: Record<string, { ok: boolean; text: string }> = {
  published: { ok: true, text: "活动已上架，所有读者现在可在「活动广场」和对应专版访问。" },
  unpublished: { ok: true, text: "活动已下架，普通用户将无法在活动广场或直链看到该活动。" },
  updated: { ok: true, text: "活动信息已更新。" },
  created: { ok: true, text: "新活动栏目已添加。" },
  deleted: { ok: true, text: "自定义活动已删除。" },
  missing: { ok: false, text: "目标活动不存在。" },
  invalid: { ok: false, text: "请至少填写活动标题。" },
};

export default async function ReviewEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string }>;
}) {
  const user = await getActiveUser();
  if (!user) redirect("/login?next=/review/events");
  if (!isAdminEmail(user.email)) notFound();

  const params = await searchParams;
  const events = await listSiteEvents({ includeUnpublished: true });
  const msgInfo = params.msg ? MSG_LABELS[params.msg] : undefined;

  return (
    <div className="page-narrow page-narrow-wide">
      <div className="page-head">
        <h1 className="section-title">活动上架与栏目管理</h1>
        <div className="page-head-actions">
          <Link className="btn btn-ghost btn-sm" href="/events">
            查看活动广场 →
          </Link>
          <Link className="btn btn-ghost btn-sm" href="/review/majsoul">
            雀魂赛事管理
          </Link>
          <Link className="btn btn-ghost btn-sm" href="/review">
            返回投稿审核
          </Link>
        </div>
      </div>

      <p className="auth-note">
        在这里统一控制所有校园活动的「上架 / 下架」与「首页右侧栏推荐」。下架后的活动不会在活动广场展示，其专属页面也会对非管理员隐藏。
      </p>

      {msgInfo ? (
        <p className={msgInfo.ok ? "alert alert-ok" : "alert alert-error"}>{msgInfo.text}</p>
      ) : null}

      <section className="ms-admin-section">
        <h2 className="review-heading">全部活动（{events.length}）</h2>
        <ul className="sub-list">
          {events.map((ev) => (
            <li className="sub-item" key={ev.slug}>
              <div className="sub-head">
                <h3 className="sub-title">
                  {ev.title} <span className="ms-season-tag">{ev.slug}</span>
                </h3>
                <div className="badge-row">
                  <span className={ev.published ? "chip chip-approved" : "chip chip-rejected"}>
                    {ev.published ? "已上架" : "已下架"}
                  </span>
                  {ev.featured ? <span className="honor-badge honor-badge-jade">首页推荐</span> : null}
                </div>
              </div>

              <p className="sub-meta">
                分类：{ev.categoryLabel} · 状态：{ev.statusLabel} · 跳转：{ev.href} · 排序：{ev.sortOrder}
              </p>

              <div className="review-actions">
                <form action={toggleEventPublishAction}>
                  <input type="hidden" name="slug" value={ev.slug} />
                  <input type="hidden" name="published" value={ev.published ? "0" : "1"} />
                  <button
                    className={ev.published ? "btn btn-danger btn-sm" : "btn btn-primary btn-sm"}
                    type="submit"
                  >
                    {ev.published ? "下架活动" : "立即上架"}
                  </button>
                </form>

                <form action={toggleEventFeaturedAction}>
                  <input type="hidden" name="slug" value={ev.slug} />
                  <input type="hidden" name="featured" value={ev.featured ? "0" : "1"} />
                  <button className="btn btn-ghost btn-sm" type="submit">
                    {ev.featured ? "取消首页推荐" : "设为首页推荐"}
                  </button>
                </form>

                {ev.slug === "majsoul" ? (
                  <Link className="btn btn-ghost btn-sm" href="/review/majsoul">
                    进入文文杯详细设置 →
                  </Link>
                ) : (
                  <form action={deleteSiteEventAction}>
                    <input type="hidden" name="slug" value={ev.slug} />
                    <button className="btn btn-danger btn-sm" type="submit">
                      删除活动
                    </button>
                  </form>
                )}
              </div>

              <details className="preview-toggle">
                <summary>编辑卡片文案与排序</summary>
                <form action={updateSiteEventAction} className="ms-form" style={{ marginTop: 12 }}>
                  <input type="hidden" name="slug" value={ev.slug} />
                  <div className="field-row">
                    <label className="field">
                      <span className="label">标题</span>
                      <input className="input" name="title" defaultValue={ev.title} required maxLength={60} />
                    </label>
                    <label className="field">
                      <span className="label">分类标签</span>
                      <input className="input" name="categoryLabel" defaultValue={ev.categoryLabel} maxLength={24} />
                    </label>
                  </div>
                  <div className="field-row">
                    <label className="field">
                      <span className="label">状态徽章文案</span>
                      <input className="input" name="statusLabel" defaultValue={ev.statusLabel} maxLength={20} />
                    </label>
                    <label className="field">
                      <span className="label">排序权重（越小越靠前）</span>
                      <input className="input" name="sortOrder" type="number" defaultValue={ev.sortOrder} />
                    </label>
                  </div>
                  <div className="field-row">
                    <label className="field">
                      <span className="label">副标题</span>
                      <input className="input" name="subtitle" defaultValue={ev.subtitle ?? ""} maxLength={100} />
                    </label>
                    <label className="field">
                      <span className="label">时间说明</span>
                      <input className="input" name="scheduleText" defaultValue={ev.scheduleText ?? ""} maxLength={120} />
                    </label>
                  </div>
                  {ev.slug !== "majsoul" ? (
                    <label className="field">
                      <span className="label">跳转链接</span>
                      <input className="input ms-mono" name="href" defaultValue={ev.href} />
                    </label>
                  ) : null}
                  <label className="field">
                    <span className="label">简介</span>
                    <textarea className="textarea" name="summary" rows={2} defaultValue={ev.summary ?? ""} maxLength={240} />
                  </label>
                  <div>
                    <button className="btn btn-primary btn-sm" type="submit">
                      保存修改
                    </button>
                  </div>
                </form>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <section className="ms-admin-section">
        <h2 className="review-heading">新增校园活动栏目</h2>
        <form action={createSiteEventAction} className="ms-card ms-form">
          <div className="field-row">
            <label className="field">
              <span className="label">活动标题 *</span>
              <input className="input" name="title" required maxLength={60} placeholder="例如：冬季东方同人征文大赛" />
            </label>
            <label className="field">
              <span className="label">英文标识 slug（选填）</span>
              <input className="input ms-mono" name="slug" maxLength={40} placeholder="例如：winter-writing" />
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="label">分类标签</span>
              <input className="input" name="categoryLabel" defaultValue="校园活动" maxLength={24} />
            </label>
            <label className="field">
              <span className="label">状态徽章</span>
              <input className="input" name="statusLabel" defaultValue="报名中" maxLength={20} />
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="label">跳转链接（站内路径如 /posts/xxx 或外链）</span>
              <input className="input ms-mono" name="href" defaultValue="/submit" />
            </label>
            <label className="field">
              <span className="label">活动时间说明</span>
              <input className="input" name="scheduleText" maxLength={120} placeholder="例如：12 月 1 日 – 12 月 20 日" />
            </label>
          </div>
          <label className="field">
            <span className="label">简介</span>
            <textarea className="textarea" name="summary" rows={2} maxLength={240} placeholder="简要介绍活动玩法、参与方式与奖励" />
          </label>
          <div className="ms-inline-actions">
            <label className="ms-checkbox">
              <input type="checkbox" name="published" defaultChecked />
              <span>创建后立即上架</span>
            </label>
            <label className="ms-checkbox">
              <input type="checkbox" name="featured" />
              <span>设为首页推荐</span>
            </label>
          </div>
          <div>
            <button className="btn btn-primary btn-sm" type="submit">
              创建活动
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
