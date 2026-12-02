import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { listAllBadges } from "@/lib/badges";
import {
  getMajsoulConfig,
  listMatchRecords,
  listRegistrations,
  listWwydPuzzles,
} from "@/lib/majsoul";
import {
  adminBulkImportMajsoulAction,
  adminCreateMajsoulRecordAction,
  adminCreateWwydAction,
  adminDeleteWwydAction,
  adminGrantBadgeAction,
  adminRevokeBadgeAction,
  adminToggleWwydAction,
  approveMajsoulRecordAction,
  deleteMajsoulRecordAction,
  rejectMajsoulRecordAction,
  updateMajsoulConfigAction,
} from "@/lib/majsoul-actions";
import {
  BADGE_PRESETS,
  EVENT_STATUS_LABELS,
  MATCH_MODE_LABELS,
  RANKING_RULE_LABELS,
  tileDisplayName,
  type MajsoulEventStatus,
  type MajsoulMatchMode,
  type MajsoulRankingRule,
} from "@/lib/majsoul-types";
import { listUsers } from "@/lib/users";

export const metadata: Metadata = {
  title: "雀魂活动管理",
};

export const dynamic = "force-dynamic";

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  }).format(new Date(iso));

const MSG_TEXT: Record<string, { ok: boolean; text: string }> = {
  config_saved: { ok: true, text: "赛事配置已保存并立即生效。" },
  record_approved: { ok: true, text: "战绩已审核通过并计入积分榜。" },
  record_rejected: { ok: true, text: "已退回该条战绩提报。" },
  record_deleted: { ok: true, text: "已删除该条战绩记录。" },
  record_created: { ok: true, text: "已手动补录战绩并计入积分榜。" },
  invalid_record: { ok: false, text: "战绩格式不正确，请检查昵称、顺位和点数。" },
  wwyd_created: { ok: true, text: "「文文何切」新题目已创建。" },
  wwyd_invalid: { ok: false, text: "何切题目参数无效：请检查手牌/宝牌/摸牌/选项的 MPSZ 格式。" },
  wwyd_updated: { ok: true, text: "何切题目状态已更新。" },
  wwyd_deleted: { ok: true, text: "何切题目已删除。" },
  badge_granted: { ok: true, text: "荣誉徽章已颁发。" },
  badge_revoked: { ok: true, text: "荣誉徽章已撤销。" },
  badge_invalid: { ok: false, text: "请选择有效用户并填写徽章名称。" },
};

export default async function MajsoulReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; imported?: string; skipped?: string }>;
}) {
  const user = await getActiveUser();
  if (!user) redirect("/login?next=/review/majsoul");
  if (!isAdminEmail(user.email)) notFound();

  const params = await searchParams;
  const config = await getMajsoulConfig();
  const [registrations, allRecords, puzzles, allUsers, allBadges] = await Promise.all([
    listRegistrations(config.season, true),
    listMatchRecords(config.season, { limit: 200 }),
    listWwydPuzzles(false),
    listUsers(),
    listAllBadges(),
  ]);

  const pendingRecords = allRecords.filter((r) => r.status === "pending");
  const approvedRecords = allRecords.filter((r) => r.status === "approved").slice(0, 30);
  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  const msgInfo = params.msg ? MSG_TEXT[params.msg] : undefined;

  return (
    <div className="page-narrow page-narrow-wide">
      <div className="page-head">
        <h1 className="section-title">雀魂活动管理</h1>
        <div className="page-head-actions">
          <Link className="btn btn-ghost btn-sm" href="/events/majsoul">
            查看活动专版 →
          </Link>
          <Link className="btn btn-ghost btn-sm" href="/review">
            返回投稿审核
          </Link>
        </div>
      </div>

      {params.msg === "imported" ? (
        <p className="alert alert-ok">
          批量导入完成：成功导入 {params.imported ?? 0} 条，跳过 {params.skipped ?? 0} 条。
        </p>
      ) : msgInfo ? (
        <p className={msgInfo.ok ? "alert alert-ok" : "alert alert-error"}>{msgInfo.text}</p>
      ) : null}

      {/* 1. 赛事配置 */}
      <section className="ms-admin-section">
        <h2 className="review-heading">赛事与大会室配置</h2>
        <form action={updateMajsoulConfigAction} className="ms-card ms-form">
          <div className="field-row">
            <label className="field">
              <span className="label">赛事标题</span>
              <input className="input" name="title" defaultValue={config.title} required maxLength={60} />
            </label>
            <label className="field">
              <span className="label">赛季标识（切换即开启新榜单）</span>
              <input
                className="input ms-mono"
                name="season"
                defaultValue={config.season}
                required
                pattern="[A-Za-z0-9_-]{1,24}"
              />
            </label>
          </div>

          <div className="field-row">
            <label className="field">
              <span className="label">副标题</span>
              <input className="input" name="subtitle" defaultValue={config.subtitle} maxLength={100} />
            </label>
            <label className="field">
              <span className="label">当前状态</span>
              <select className="select" name="status" defaultValue={config.status}>
                {(Object.keys(EVENT_STATUS_LABELS) as MajsoulEventStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {EVENT_STATUS_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="field-row">
            <label className="field">
              <span className="label">大会室赛事码</span>
              <input className="input ms-mono" name="lobbyCode" defaultValue={config.lobbyCode} maxLength={24} />
            </label>
            <label className="field">
              <span className="label">大会室名称</span>
              <input className="input" name="lobbyName" defaultValue={config.lobbyName} maxLength={48} />
            </label>
          </div>

          <div className="field-row">
            <label className="field">
              <span className="label">开放时间说明</span>
              <input className="input" name="scheduleText" defaultValue={config.scheduleText} maxLength={120} />
            </label>
            <label className="field">
              <span className="label">积分榜规则</span>
              <select className="select" name="rankingRule" defaultValue={config.rankingRule}>
                {(Object.keys(RANKING_RULE_LABELS) as MajsoulRankingRule[]).map((key) => (
                  <option key={key} value={key}>
                    {RANKING_RULE_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span className="label">顶部公告</span>
            <textarea className="textarea" name="announcement" rows={2} maxLength={400} defaultValue={config.announcement} />
          </label>

          <label className="field">
            <span className="label">关联文章 slug（逗号分隔，留空则自动匹配含「雀魂/文文杯」的文章）</span>
            <input
              className="input ms-mono"
              name="relatedPostSlugs"
              defaultValue={config.relatedPostSlugs.join(", ")}
              placeholder="例如: majsoul-s1-open, campus-daily-01"
            />
          </label>

          <label className="ms-checkbox">
            <input type="checkbox" name="showHomeBanner" defaultChecked={config.showHomeBanner} />
            <span>在首页右侧栏展示「校园雀魂活动」号外入口卡片</span>
          </label>

          <div>
            <button className="btn btn-primary btn-sm" type="submit">
              保存赛事配置
            </button>
          </div>
        </form>
      </section>

      {/* 2. 待核验战绩与名场面 */}
      <section className="ms-admin-section">
        <h2 className="review-heading">待核验战绩与名场面（{pendingRecords.length}）</h2>
        {pendingRecords.length === 0 ? (
          <p className="empty-note">当前没有待核验的提报记录。</p>
        ) : (
          <ul className="sub-list">
            {pendingRecords.map((rec) => (
              <li className="sub-item" key={rec.id}>
                <div className="sub-head">
                  <h3 className="sub-title">
                    {rec.playerName} · {MATCH_MODE_LABELS[rec.matchMode]} · 第 {rec.placement} 位
                  </h3>
                  <span className="chip chip-pending">待核验</span>
                </div>
                <p className="sub-meta">
                  终局 {rec.rawScore} 点 · 自动计分{" "}
                  <strong>{rec.pt > 0 ? `+${rec.pt.toFixed(1)}` : rec.pt.toFixed(1)} pt</strong>
                  {rec.majsoulUid ? ` · UID ${rec.majsoulUid}` : ""}
                  {rec.isYakuman ? " · ★ 含役满" : ""}
                  {" · "}
                  {formatTime(rec.createdAt)}
                </p>
                {rec.highlightTitle ? (
                  <p className="sub-note">
                    名场面标题：<strong>{rec.highlightTitle}</strong>
                    {rec.highlightNote ? ` — ${rec.highlightNote}` : ""}
                  </p>
                ) : null}
                {rec.paipuUrl ? (
                  <p className="sub-meta">
                    牌谱：
                    <a className="ms-link" href={rec.paipuUrl} target="_blank" rel="noreferrer">
                      {rec.paipuUrl}
                    </a>
                  </p>
                ) : null}
                {rec.screenshotUrl ? (
                  <img className="sub-cover" src={rec.screenshotUrl} alt="结算截图" />
                ) : null}

                <div className="review-actions">
                  <form action={approveMajsoulRecordAction}>
                    <input type="hidden" name="id" value={rec.id} />
                    <input
                      className="input ms-pt-input"
                      name="pt"
                      type="number"
                      step="0.1"
                      defaultValue={rec.pt}
                      aria-label="微调 PT"
                    />
                    <button className="btn btn-primary btn-sm" type="submit">
                      通过入榜
                    </button>
                  </form>
                  <form action={rejectMajsoulRecordAction} className="reject-form">
                    <input type="hidden" name="id" value={rec.id} />
                    <input className="input" name="note" maxLength={200} placeholder="退回原因（可选）" />
                    <button className="btn btn-danger btn-sm" type="submit">
                      退回
                    </button>
                  </form>
                  <form action={deleteMajsoulRecordAction}>
                    <input type="hidden" name="id" value={rec.id} />
                    <button className="btn btn-ghost btn-sm" type="submit">
                      删除
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 3. 大会室成绩录入 / 批量导入 */}
      <section className="ms-admin-section">
        <h2 className="review-heading">大会室战绩补录与批量导入</h2>
        <div className="ms-register-grid">
          <form action={adminCreateMajsoulRecordAction} className="ms-card ms-form">
            <p className="ms-card-title">单条直录（立即上榜）</p>
            <div className="field-row">
              <label className="field">
                <span className="label">选手昵称 *</span>
                <input className="input" name="playerName" required maxLength={30} placeholder="雀魂昵称" />
              </label>
              <label className="field">
                <span className="label">关联站内账号（可选）</span>
                <select className="select" name="userId" defaultValue="">
                  <option value="">不关联 / 按昵称或 UID 匹配</option>
                  {allUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="label">对局模式</span>
                <select className="select" name="matchMode" defaultValue="4p_hanchan">
                  {(Object.keys(MATCH_MODE_LABELS) as MajsoulMatchMode[]).map((k) => (
                    <option key={k} value={k}>
                      {MATCH_MODE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">顺位 (1-4)</span>
                <input className="input" name="placement" type="number" min={1} max={4} defaultValue={1} required />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="label">终局点数</span>
                <input className="input" name="rawScore" type="number" step={100} defaultValue={35000} required />
              </label>
              <label className="field">
                <span className="label">雀魂 UID（选填）</span>
                <input className="input ms-mono" name="majsoulUid" placeholder="数字 ID" />
              </label>
            </div>
            <label className="field">
              <span className="label">名场面标题（选填，填写即上名场面墙）</span>
              <input className="input" name="highlightTitle" maxLength={60} />
            </label>
            <label className="ms-checkbox">
              <input type="checkbox" name="isYakuman" />
              <span>含役满</span>
            </label>
            <div>
              <button className="btn btn-primary btn-sm" type="submit">
                直接录入
              </button>
            </div>
          </form>

          <form action={adminBulkImportMajsoulAction} className="ms-card ms-form">
            <p className="ms-card-title">批量导入大会室流水</p>
            <p className="sub-meta">
              每行一条，逗号或制表符分隔：
              <code>选手昵称或UID, 顺位, 终局点数 [, 模式, 牌谱URL, 1(役满)]</code>
            </p>
            <label className="field">
              <span className="label">默认对局模式</span>
              <select className="select" name="defaultMode" defaultValue="4p_hanchan">
                {(Object.keys(MATCH_MODE_LABELS) as MajsoulMatchMode[]).map((k) => (
                  <option key={k} value={k}>
                    {MATCH_MODE_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="label">批量数据</span>
              <textarea
                className="textarea ms-mono"
                name="csvText"
                rows={6}
                required
                placeholder={"射命丸文, 1, 43200\n琪露诺, 2, 27100\n灵梦, 3, 19800\n魔理沙, 4, 9900"}
              />
            </label>
            <div>
              <button className="btn btn-primary btn-sm" type="submit">
                开始批量导入
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* 4. 荣誉徽章颁发 */}
      <section className="ms-admin-section">
        <h2 className="review-heading">荣誉徽章管理</h2>
        <div className="ms-register-grid">
          <form action={adminGrantBadgeAction} className="ms-card ms-form">
            <p className="ms-card-title">颁发站内荣誉徽章（展示于评论区、榜单与个人主页）</p>
            <label className="field">
              <span className="label">选择用户 *</span>
              <select className="select" name="userId" required defaultValue="">
                <option value="" disabled>
                  请选择用户
                </option>
                {allUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
            </label>
            <div className="field-row">
              <label className="field">
                <span className="label">徽章名称 *</span>
                <input
                  className="input"
                  name="label"
                  required
                  maxLength={32}
                  placeholder="例如：文文杯 S1 冠军"
                  list="badge-presets"
                />
                <datalist id="badge-presets">
                  {BADGE_PRESETS.map((b) => (
                    <option key={b.label} value={b.label} />
                  ))}
                </datalist>
              </label>
              <label className="field">
                <span className="label">配色风格</span>
                <select className="select" name="tone" defaultValue="gold">
                  <option value="gold">荣耀金</option>
                  <option value="crimson">役满绯红</option>
                  <option value="jade">文文翠玉</option>
                </select>
              </label>
            </div>
            <div>
              <button className="btn btn-primary btn-sm" type="submit">
                颁发徽章
              </button>
            </div>
          </form>

          <div className="ms-card">
            <p className="ms-card-title">已颁发徽章（{allBadges.length}）</p>
            {allBadges.length === 0 ? (
              <p className="empty-note">暂未颁发任何徽章。</p>
            ) : (
              <ul className="ms-mini-list">
                {allBadges.map((badge) => {
                  const owner = userMap.get(badge.userId);
                  return (
                    <li key={badge.id} className="ms-mini-item">
                      <span>
                        <span className={`honor-badge honor-badge-${badge.tone}`}>
                          {badge.label}
                        </span>{" "}
                        — {owner ? owner.name : badge.userId}
                      </span>
                      <form action={adminRevokeBadgeAction}>
                        <input type="hidden" name="id" value={badge.id} />
                        <button className="btn btn-danger btn-sm" type="submit">
                          撤销
                        </button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* 5. 「文文何切」题目管理 */}
      <section className="ms-admin-section">
        <h2 className="review-heading">「文文何切」题库管理（{puzzles.length}）</h2>
        <form action={adminCreateWwydAction} className="ms-card ms-form">
          <p className="ms-card-title">新增何切题目（使用 MPSZ 牌面代码，如 2m 0p 7z，0 表示赤宝牌）</p>
          <div className="field-row">
            <label className="field">
              <span className="label">题目标题 *</span>
              <input className="input" name="title" required maxLength={80} placeholder="第 3 期 · 一向听进张与安全度抉择" />
            </label>
            <label className="field">
              <span className="label">场况信息 *</span>
              <input className="input" name="roundInfo" required maxLength={80} placeholder="东一局 0本场 · 东家 · 7巡目" />
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="label">手牌 13 张 *</span>
              <input className="input ms-mono" name="handTiles" required placeholder="2m 3m 4m 5m 0m 3p 4p 5p 6p 7s 8s 9s 1z" />
            </label>
            <label className="field">
              <span className="label">摸牌 / 宝牌指示牌 *</span>
              <div className="field-row">
                <input className="input ms-mono" name="tsumoTile" required placeholder="摸牌如 6m" />
                <input className="input ms-mono" name="doraIndicator" required placeholder="宝牌如 4p" />
              </div>
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="label">候选切牌（2~6 张）*</span>
              <input className="input ms-mono" name="options" required placeholder="1z 3p 6p 5m" />
            </label>
            <label className="field">
              <span className="label">推荐切牌（选填）</span>
              <input className="input ms-mono" name="recommendedTile" placeholder="如 1z" />
            </label>
          </div>
          <label className="field">
            <span className="label">牌理点评 *</span>
            <textarea className="textarea" name="analysis" rows={2} required maxLength={600} />
          </label>
          <label className="ms-checkbox">
            <input type="checkbox" name="isActive" defaultChecked />
            <span>立即上线展示</span>
          </label>
          <div>
            <button className="btn btn-primary btn-sm" type="submit">
              发布何切题目
            </button>
          </div>
        </form>

        <ul className="sub-list">
          {puzzles.map((p) => (
            <li className="sub-item" key={p.id}>
              <div className="sub-head">
                <h3 className="sub-title">{p.title}</h3>
                <span className={p.isActive ? "chip chip-approved" : "chip chip-rejected"}>
                  {p.isActive ? "展示中" : "已隐藏"}
                </span>
              </div>
              <p className="sub-meta">
                {p.roundInfo} · 选项：{p.options.map(tileDisplayName).join(" / ")}
              </p>
              <div className="review-actions">
                <form action={adminToggleWwydAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="active" value={p.isActive ? "0" : "1"} />
                  <button className="btn btn-ghost btn-sm" type="submit">
                    {p.isActive ? "下线隐藏" : "上线展示"}
                  </button>
                </form>
                <form action={adminDeleteWwydAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn btn-danger btn-sm" type="submit">
                    删除
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* 6. 最近已入榜记录 & 报名表预览 */}
      <section className="ms-admin-section">
        <details className="preview-toggle">
          <summary>最近已入榜战绩（{approvedRecords.length}）与报名表（{registrations.length}）</summary>
          {approvedRecords.length > 0 ? (
            <ul className="sub-list">
              {approvedRecords.map((rec) => (
                <li className="sub-item" key={rec.id}>
                  <div className="sub-head">
                    <h3 className="sub-title">
                      {rec.playerName} · {MATCH_MODE_LABELS[rec.matchMode]} · 第 {rec.placement} 位 ·{" "}
                      {rec.rawScore} 点（{rec.pt > 0 ? `+${rec.pt.toFixed(1)}` : rec.pt.toFixed(1)} pt）
                    </h3>
                    <form action={deleteMajsoulRecordAction}>
                      <input type="hidden" name="id" value={rec.id} />
                      <button className="btn btn-danger btn-sm" type="submit">
                        删除
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-note">暂无已入榜记录。</p>
          )}
        </details>
      </section>
    </div>
  );
}
