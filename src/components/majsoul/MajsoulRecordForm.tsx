"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { submitMajsoulRecordAction } from "@/lib/majsoul-actions";
import {
  calculateMajsoulPt,
  isThreePlayerMode,
  MATCH_MODE_LABELS,
  type MajsoulEventStatus,
  type MajsoulMatchMode,
  type MajsoulRecord,
  type MajsoulRegistration,
} from "@/lib/majsoul-types";

export default function MajsoulRecordForm({
  loggedIn,
  eventStatus,
  registration,
  myRecords,
}: {
  loggedIn: boolean;
  eventStatus: MajsoulEventStatus;
  registration: MajsoulRegistration | null;
  myRecords: MajsoulRecord[];
}) {
  const [state, formAction, pending] = useActionState(submitMajsoulRecordAction, {});
  const [mode, setMode] = useState<MajsoulMatchMode>("4p_hanchan");
  const [placement, setPlacement] = useState(1);
  const [rawScore, setRawScore] = useState(35000);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      setPreviewUrl(null);
    }
  }, [state]);

  const maxPlacement = isThreePlayerMode(mode) ? 3 : 4;
  const clampedPlacement = Math.min(placement, maxPlacement);
  const estimatedPt = calculateMajsoulPt(mode, clampedPlacement, Number.isFinite(rawScore) ? rawScore : 25000);
  const canSubmit = eventStatus === "ongoing" || eventStatus === "signup";

  return (
    <section id="submit-record" className="ms-section">
      <div className="ms-section-head">
        <div>
          <h2 className="kicker">提报战绩与名场面</h2>
          <p className="ms-section-desc">
            打完大会室对局后可补报牌谱/结算截图（也可只用来投稿役满或名场面），编辑部核对大会室后台后即计入积分榜。
          </p>
        </div>
      </div>

      <div className="ms-card">
        {!loggedIn ? (
          <div className="ms-login-box">
            <p className="ms-muted">
              <Link className="ms-link" href="/login?next=/events/majsoul#submit-record">
                登录站内账号
              </Link>{" "}
              后即可提报战绩或投稿名场面牌谱。
            </p>
          </div>
        ) : !canSubmit ? (
          <p className="ms-muted">当前赛段未开放战绩提报。</p>
        ) : (
          <form ref={formRef} action={formAction} className="ms-form">
            {!registration || registration.status !== "approved" ? (
              <div className="field-row">
                <label className="field">
                  <span className="label">雀魂游戏昵称 *</span>
                  <input className="input" name="playerName" required maxLength={30} placeholder="游戏内昵称" />
                </label>
                <label className="field">
                  <span className="label">雀魂数字 ID（选填）</span>
                  <input className="input" name="majsoulUid" pattern="\d{5,15}" placeholder="5~15位数字" />
                </label>
              </div>
            ) : (
              <p className="ms-bound-tip">
                当前绑定选手：<strong>{registration.majsoulName}</strong>（UID{" "}
                <span className="ms-mono">{registration.majsoulUid}</span>）
              </p>
            )}

            <div className="ms-record-row">
              <label className="field">
                <span className="label">对局模式</span>
                <select
                  className="select"
                  name="matchMode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as MajsoulMatchMode)}
                >
                  {(Object.keys(MATCH_MODE_LABELS) as MajsoulMatchMode[]).map((key) => (
                    <option key={key} value={key}>
                      {MATCH_MODE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="label">顺位</span>
                <select
                  className="select"
                  name="placement"
                  value={clampedPlacement}
                  onChange={(e) => setPlacement(Number(e.target.value))}
                >
                  {Array.from({ length: maxPlacement }, (_, i) => i + 1).map((pos) => (
                    <option key={pos} value={pos}>
                      第 {pos} 位
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="label">终局点数</span>
                <input
                  className="input"
                  type="number"
                  name="rawScore"
                  required
                  min={-100000}
                  max={300000}
                  step={100}
                  value={rawScore}
                  onChange={(e) => setRawScore(Number(e.target.value))}
                />
              </label>

              <div className="ms-pt-preview">
                <span className="label">预估得分</span>
                <strong className={estimatedPt >= 0 ? "ms-pt-pos" : "ms-pt-neg"}>
                  {estimatedPt > 0 ? `+${estimatedPt.toFixed(1)}` : estimatedPt.toFixed(1)} pt
                </strong>
              </div>
            </div>

            <div className="field-row">
              <label className="field">
                <span className="label">雀魂官方牌谱链接（与截图二选一或都填）</span>
                <input
                  className="input"
                  type="url"
                  name="paipuUrl"
                  placeholder="https://game.maj-soul.com/1/?paipu=..."
                />
              </label>

              <label className="field">
                <span className="label">结算 / 和牌截图（JPG/PNG/WebP，4MB 内）</span>
                <input
                  className="input ms-file-input"
                  type="file"
                  name="screenshot"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setPreviewUrl(URL.createObjectURL(file));
                    } else {
                      setPreviewUrl(null);
                    }
                  }}
                />
              </label>
            </div>

            {previewUrl ? (
              <div className="ms-upload-preview">
                <img src={previewUrl} alt="结算截图预览" />
              </div>
            ) : null}

            <div className="field-row">
              <label className="field">
                <span className="label">名场面新闻标题（填写即登上「名场面墙」，选填）</span>
                <input
                  className="input"
                  name="highlightTitle"
                  maxLength={60}
                  placeholder="例如：南四局海底捞月三倍满逆转一位！"
                />
              </label>
              <label className="field">
                <span className="label">名场面简评（选填）</span>
                <input
                  className="input"
                  name="highlightNote"
                  maxLength={240}
                  placeholder="一句话还原当时牌桌上的心跳瞬间"
                />
              </label>
            </div>

            <label className="ms-checkbox">
              <input type="checkbox" name="isYakuman" />
              <span>本局含役满 / 累计役满和牌（审核通过后自动加冕金色役满徽章）</span>
            </label>

            {state.error ? <p className="alert alert-error">{state.error}</p> : null}
            {state.ok && state.message ? <p className="alert alert-ok">{state.message}</p> : null}

            <div>
              <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>
                {pending ? "提交中…" : "提交战绩 / 名场面"}
              </button>
            </div>
          </form>
        )}

        {myRecords.length > 0 ? (
          <div className="ms-my-records">
            <h3 className="ms-subhead">我最近提交的记录</h3>
            <ul className="ms-mini-list">
              {myRecords.slice(0, 6).map((rec) => (
                <li key={rec.id} className="ms-mini-item">
                  <span>
                    {MATCH_MODE_LABELS[rec.matchMode]} · 第 {rec.placement} 位 · {rec.rawScore} 点（
                    {rec.pt > 0 ? `+${rec.pt.toFixed(1)}` : rec.pt.toFixed(1)} pt）
                    {rec.highlightTitle ? ` · 「${rec.highlightTitle}」` : ""}
                  </span>
                  <span
                    className={
                      rec.status === "approved"
                        ? "chip chip-approved"
                        : rec.status === "rejected"
                          ? "chip chip-rejected"
                          : "chip chip-pending"
                    }
                  >
                    {rec.status === "approved"
                      ? "已入榜"
                      : rec.status === "rejected"
                        ? `未通过${rec.reviewNote ? `：${rec.reviewNote}` : ""}`
                        : "待核验"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
