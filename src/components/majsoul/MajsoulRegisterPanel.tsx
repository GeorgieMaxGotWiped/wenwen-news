"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import { registerMajsoulAction, withdrawMajsoulAction } from "@/lib/majsoul-actions";
import {
  RANK_PRESETS,
  type MajsoulEventStatus,
  type MajsoulRegistration,
} from "@/lib/majsoul-types";

export default function MajsoulRegisterPanel({
  loggedIn,
  eventStatus,
  myRegistration,
  registrations,
}: {
  loggedIn: boolean;
  eventStatus: MajsoulEventStatus;
  myRegistration: MajsoulRegistration | null;
  registrations: MajsoulRegistration[];
}) {
  const [state, formAction, pending] = useActionState(registerMajsoulAction, {});
  const [editing, setEditing] = useState(!myRegistration || myRegistration.status === "withdrawn");
  const canSignup = eventStatus === "signup" || eventStatus === "ongoing";

  return (
    <section id="register" className="ms-section">
      <div className="ms-section-head">
        <div>
          <h2 className="kicker">报名与参赛名册</h2>
          <p className="ms-section-desc">
            绑定雀魂昵称与数字 ID 后即可凭大会室赛事码自由匹配，系统会自动关联你的站内头像与荣誉徽章。
          </p>
        </div>
        <span className="ms-pill-stat">已报名 {registrations.length} 人</span>
      </div>

      <div className="ms-register-grid">
        <div className="ms-card">
          {!loggedIn ? (
            <div className="ms-login-box">
              <p className="ms-card-title">登录站内账号即可参赛</p>
              <p className="ms-muted">
                报名、提报战绩与投稿名场面都需要登录《文文。新闻》账号，防止冒名顶替。
              </p>
              <div className="ms-inline-actions">
                <Link className="btn btn-primary btn-sm" href="/login?next=/events/majsoul/register">
                  去登录
                </Link>
                <Link className="btn btn-ghost btn-sm" href="/register">
                  注册账号
                </Link>
              </div>
            </div>
          ) : myRegistration && myRegistration.status === "approved" && !editing ? (
            <div className="ms-reg-status">
              <div className="ms-reg-status-head">
                <span className="chip chip-approved">已报名本赛季</span>
                {myRegistration.rankLabel ? (
                  <span className="ms-rank-chip">{myRegistration.rankLabel}</span>
                ) : null}
              </div>
              <dl className="ms-kv-list">
                <div>
                  <dt>雀魂昵称</dt>
                  <dd>{myRegistration.majsoulName}</dd>
                </div>
                <div>
                  <dt>雀魂数字 ID</dt>
                  <dd className="ms-mono">{myRegistration.majsoulUid}</dd>
                </div>
                {myRegistration.note ? (
                  <div>
                    <dt>参赛宣言</dt>
                    <dd>{myRegistration.note}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="ms-inline-actions">
                {canSignup ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEditing(true)}
                  >
                    修改报名信息
                  </button>
                ) : null}
                <form action={withdrawMajsoulAction}>
                  <button type="submit" className="btn btn-danger btn-sm">
                    退出本赛季
                  </button>
                </form>
              </div>
            </div>
          ) : !canSignup ? (
            <p className="ms-muted">当前赛段暂未开放报名或已截止，请联系编辑部。</p>
          ) : (
            <form action={formAction} className="ms-form">
              <p className="ms-card-title">
                {myRegistration?.status === "approved" ? "更新参赛信息" : "填写雀魂报名信息"}
              </p>
              <div className="field-row">
                <label className="field">
                  <span className="label">雀魂游戏昵称 *</span>
                  <input
                    className="input"
                    name="majsoulName"
                    required
                    maxLength={30}
                    defaultValue={myRegistration?.majsoulName ?? ""}
                    placeholder="与大会室中显示一致"
                  />
                </label>
                <label className="field">
                  <span className="label">雀魂数字 ID *</span>
                  <input
                    className="input"
                    name="majsoulUid"
                    required
                    pattern="\d{5,15}"
                    defaultValue={myRegistration?.majsoulUid ?? ""}
                    placeholder="5~15位数字（好友界面查看）"
                  />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  <span className="label">当前段位（选填）</span>
                  <select
                    className="select"
                    name="rankLabel"
                    defaultValue={myRegistration?.rankLabel ?? ""}
                  >
                    <option value="">保密 / 不填</option>
                    {RANK_PRESETS.map((rank) => (
                      <option key={rank} value={rank}>
                        {rank}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="label">一句话参赛宣言（选填）</span>
                  <input
                    className="input"
                    name="note"
                    maxLength={80}
                    defaultValue={myRegistration?.note ?? ""}
                    placeholder="比如：高二(3)班 · 目标国士无双"
                  />
                </label>
              </div>
              {state.error ? <p className="alert alert-error">{state.error}</p> : null}
              {state.ok && state.message ? <p className="alert alert-ok">{state.message}</p> : null}
              <div className="ms-inline-actions">
                <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>
                  {pending ? "保存中…" : "确认报名"}
                </button>
                {myRegistration?.status === "approved" ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEditing(false)}
                  >
                    取消
                  </button>
                ) : null}
              </div>
            </form>
          )}
        </div>

        <div className="ms-card">
          <p className="ms-card-title">参赛名册（{registrations.length}）</p>
          {registrations.length === 0 ? (
            <p className="ms-muted">还没有同学报名，快来抢占一号位！</p>
          ) : (
            <ul className="ms-roster-list">
              {registrations.map((reg) => (
                <li key={reg.userId} className="ms-roster-item">
                  <UserAvatar name={reg.majsoulName} avatar={reg.userAvatar} size={32} />
                  <div className="ms-roster-body">
                    <div className="ms-roster-top">
                      <span className="ms-roster-name">{reg.majsoulName}</span>
                      {reg.rankLabel ? <span className="ms-rank-chip">{reg.rankLabel}</span> : null}
                      {reg.badges && reg.badges.length > 0 ? (
                        <span className="badge-row">
                          {reg.badges.slice(0, 2).map((b) => (
                            <span key={b.id} className={`honor-badge honor-badge-${b.tone}`}>
                              {b.label}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </div>
                    <p className="ms-roster-meta">
                      ID: <span className="ms-mono">{reg.majsoulUid}</span>
                      {reg.note ? ` · ${reg.note}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
