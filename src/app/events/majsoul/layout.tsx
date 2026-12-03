import Link from "next/link";
import type { ReactNode } from "react";
import MajsoulSubNav from "@/components/majsoul/MajsoulSubNav";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { getSiteEvent } from "@/lib/events";
import { getMajsoulConfig } from "@/lib/majsoul";
import { EVENT_STATUS_LABELS } from "@/lib/majsoul-types";

export const dynamic = "force-dynamic";

export default async function MajsoulLayout({ children }: { children: ReactNode }) {
  const [eventRecord, config, activeUser] = await Promise.all([
    getSiteEvent("majsoul"),
    getMajsoulConfig(),
    getActiveUser(),
  ]);

  const admin = activeUser ? isAdminEmail(activeUser.email) : false;
  const published = eventRecord ? eventRecord.published : true;

  if (!published && !admin) {
    return (
      <div className="ms-page">
        <div className="ms-card ms-empty-card">
          <h1 className="section-title">该活动暂未上架</h1>
          <p className="ms-muted">「{config.title}」当前已由编辑部下架或暂未开放访问。</p>
          <div style={{ marginTop: 16 }}>
            <Link className="btn btn-primary btn-sm" href="/events">
              返回活动广场 →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ms-page">
      {!published && admin ? (
        <div className="alert alert-error ms-unpublished-banner">
          <span>
            当前「文文杯」处于<strong>已下架</strong>状态（普通读者不可见，仅管理员可预览）。
          </span>
          <Link className="ms-link" href="/review/events">
            前往上架控制 →
          </Link>
        </div>
      ) : null}

      <div className="ms-shell-head">
        <div className="ms-shell-crumbs">
          <Link className="ms-back-link" href="/events">
            ← 活动广场
          </Link>
          <span className="ms-crumb-sep">/</span>
          <span className={`ms-status-pill is-${config.status}`}>
            {EVENT_STATUS_LABELS[config.status]}
          </span>
          <span className="ms-season-tag">赛季 {config.season.toUpperCase()}</span>
        </div>

        {admin ? (
          <div className="ms-shell-admin-links">
            <Link className="btn btn-ghost btn-sm" href="/review/events">
              上下架管理
            </Link>
            <Link className="btn btn-ghost btn-sm" href="/review/majsoul">
              赛事与自动导入后台
            </Link>
          </div>
        ) : null}
      </div>

      <MajsoulSubNav />

      {children}
    </div>
  );
}
