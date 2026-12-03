import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { listAllBadges } from "@/lib/badges";
import { getSiteEvent } from "@/lib/events";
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
  adminRunRemoteSyncAction,
  adminToggleWwydAction,
  adminUploadSyncFileAction,
  approveMajsoulRecordAction,
  deleteMajsoulRecordAction,
  rejectMajsoulRecordAction,
  updateMajsoulConfigAction,
  updateMajsoulSyncConfigAction,
} from "@/lib/majsoul-actions";
import { listSyncLogs } from "@/lib/majsoul-sync";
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
  sync_config_saved: { ok: true, text: "大会室自动同步配置已保存。" },
  secret_rotated: { ok: true, text: "Webhook 同步密钥已轮换更新。" },
};

export default async function MajsoulReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; imported?: string; skipped?: string; detail?: string }>;
}) {
  const user = await getActiveUser();
  if (!user) redirect("/login?next=/review/majsoul");
  if (!isAdminEmail(user.email)) notFound();

  const params = await searchParams;
  const config = await getMajsoulConfig();
  const [registrations, allRecords, puzzles, allUsers, allBadges, syncLogs, siteEvent] =
    await Promise.all([
      listRegistrations(config.season, true),
      listMatchRecords(config.season, { limit: 200 }),
      listWwydPuzzles(false),
      listUsers(),
      listAllBadges(),
      listSyncLogs(config.season, 12),
      getSiteEvent("majsoul"),
    ]);

  const pendingRecords = allRecords.filter((r) => r.status === "pending");
  const approvedRecords = allRecords.filter((r) => r.status === "approved").slice(0, 30);
  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  const msgInfo = params.msg ? MSG_TEXT[params.msg] : undefined;

  return (
    <div className="page-narrow page-narrow-wide">
      <div className="page-head">
        <div className="ms-inline-actions">
          <h1 className="section-title">雀魂活动管理</h1>
          <span className={siteEvent?.published ? "chip chip-approved" : "chip chip-rejected"}>
            {siteEvent?.published ? "已上架" : "已下架"}
          </span>
        </div>
        <div className="page-head-actions">
          <Link className="btn btn-ghost btn-sm" href="/review/events">
            上下架管理
          </Link>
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
          自动导入完成：新增 {params.imported ?? 0} 条记录，自动跳过重复 {params.skipped ?? 0} 条。
        </p>
      ) : params.msg === "sync_error" ? (
        <p className="alert alert-error">同步失败：{params.detail ?? "未知错误"}</p>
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

      {/* 3.5 官方雀魂大会室直连与自动化同步 */}
      <section className="ms-admin-section">
        <h2 className="review-heading">官方大会室数据自动化导入（去重入库）</h2>
        <div className="ms-register-grid">
          <form action={updateMajsoulSyncConfigAction} className="ms-card ms-form">
            <div className="ms-overview-card-head" style={{ marginBottom: 0 }}>
              <p className="ms-card-title" style={{ marginBottom: 0 }}>
                直连雀魂赛事管理后台
              </p>
              <a
                className="ms-link"
                href={config.contestDashboardUrl}
                target="_blank"
                rel="noreferrer"
              >
                打开官方后台 ↗
              </a>
            </div>
            <p className="sub-meta">
              当前对接赛事码 <strong className="ms-mono">{config.lobbyCode}</strong> · 后台 ID{" "}
              <strong className="ms-mono">{config.contestUniqueId}</strong>
              {config.contestDashboardToken || process.env.MAJSOUL_CONTEST_TOKEN ? (
                <>
                  {" · "}
                  <span className="chip chip-approved">已配置 Token ✓</span>
                </>
              ) : (
                <>
                  {" · "}
                  <span className="chip chip-pending">待填入 dhs-token</span>
                </>
              )}
            </p>

            <div className="field-row">
              <label className="field">
                <span className="label">官方赛事 Unique ID *</span>
                <input
                  className="input ms-mono"
                  name="contestUniqueId"
                  defaultValue={config.contestUniqueId}
                  required
                  pattern="\d{1,16}"
                />
              </label>
              <label className="field">
                <span className="label">指定赛季 ID（留空自动抓最新赛季）</span>
                <input
                  className="input ms-mono"
                  name="contestSeasonId"
                  defaultValue={config.contestSeasonId}
                  pattern="\d{0,16}"
                  placeholder="留空自动识别"
                />
              </label>
            </div>

            <label className="field">
              <span className="label">
                雀魂赛事后台 <code>dhs-token</code>（留空则保留当前已存密钥）
              </span>
              <input
                className="input ms-mono"
                type="password"
                name="contestDashboardToken"
                autoComplete="off"
                placeholder={
                  config.contestDashboardToken
                    ? "•••••••• 已保存（如需更新请重新粘贴）"
                    : "在官方后台控制台运行 copy(localStorage.getItem('dhs-token')) 获取"
                }
              />
            </label>

            {config.contestDashboardToken ? (
              <label className="ms-checkbox">
                <input type="checkbox" name="clearContestToken" />
                <span>清空已保存的 Token</span>
              </label>
            ) : null}

            <div className="field-row">
              <label className="field">
                <span className="label">默认对局模式</span>
                <select className="select" name="syncDefaultMode" defaultValue={config.syncDefaultMode}>
                  {(Object.keys(MATCH_MODE_LABELS) as MajsoulMatchMode[]).map((k) => (
                    <option key={k} value={k}>
                      {MATCH_MODE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">自动同步间隔（分钟）</span>
                <input
                  className="input ms-mono"
                  type="number"
                  name="syncIntervalMinutes"
                  min={5}
                  max={1440}
                  defaultValue={config.syncIntervalMinutes}
                />
              </label>
            </div>

            <label className="ms-checkbox">
              <input type="checkbox" name="autoSyncEnabled" defaultChecked={config.autoSyncEnabled} />
              <span>访问积分榜时若超过间隔自动从雀魂后台增量同步</span>
            </label>

            <details className="preview-toggle">
              <summary>高级设置：接口网关 / 自定义远程源 / Webhook 密钥</summary>
              <div className="ms-form" style={{ marginTop: 10 }}>
                <label className="field">
                  <span className="label">官方后台 API Host</span>
                  <input
                    className="input ms-mono"
                    type="url"
                    name="contestApiHost"
                    defaultValue={config.contestApiHost}
                  />
                </label>
                <label className="field">
                  <span className="label">官方后台页面链接</span>
                  <input
                    className="input ms-mono"
                    type="url"
                    name="contestDashboardUrl"
                    defaultValue={config.contestDashboardUrl}
                  />
                </label>
                <label className="field">
                  <span className="label">备用远程 JSON / CSV 拉取地址（选填）</span>
                  <input
                    className="input ms-mono"
                    type="url"
                    name="syncSourceUrl"
                    defaultValue={config.syncSourceUrl}
                    placeholder="https://your-relay.example.com/contest.json"
                  />
                </label>
                <label className="field">
                  <span className="label">备用拉取鉴权 Header（选填）</span>
                  <input
                    className="input ms-mono"
                    name="syncAuthHeader"
                    defaultValue={config.syncAuthHeader}
                    placeholder="Bearer xxx"
                  />
                </label>
                <div className="ms-sync-secret-box">
                  <span className="label">Webhook 推送接口与密钥</span>
                  <code className="ms-code-block">
                    POST /api/events/majsoul/sync · Bearer {config.syncWebhookSecret}
                  </code>
                </div>
              </div>
            </details>

            <div className="ms-inline-actions">
              <button className="btn btn-primary btn-sm" type="submit">
                保存同步配置
              </button>
              <button
                className="btn btn-ghost btn-sm"
                type="submit"
                name="regenSecret"
                value="1"
              >
                重置 Webhook 密钥
              </button>
            </div>
          </form>

          <div className="ms-card ms-form">
            <p className="ms-card-title">立即同步 & 官方 CSV 文件直传</p>
            <div className="ms-sync-guide">
              <strong>3 秒获取直连 Token：</strong>
              <ol>
                <li>
                  登录并打开{" "}
                  <a className="ms-link" href={config.contestDashboardUrl} target="_blank" rel="noreferrer">
                    雀魂赛事管理后台
                  </a>
                  。
                </li>
                <li>
                  按 <code>F12</code> 打开控制台运行{" "}
                  <code>copy(localStorage.getItem(&apos;dhs-token&apos;))</code>，粘贴到左侧保存即可直连。
                </li>
              </ol>
            </div>

            <form action={adminRunRemoteSyncAction}>
              <button
                className="btn btn-primary btn-sm"
                type="submit"
                disabled={
                  !(
                    config.contestDashboardToken ||
                    process.env.MAJSOUL_CONTEST_TOKEN ||
                    config.syncSourceUrl
                  )
                }
              >
                立即从雀魂后台同步战绩
              </button>
            </form>

            {config.lastSyncAt ? (
              <p className="sub-meta">
                最近同步：{formatTime(config.lastSyncAt)} · {config.lastSyncSummary}
              </p>
            ) : null}

            <div className="ms-sync-divider">
              <p className="ms-card-title" style={{ fontSize: 14 }}>
                或直接上传官方导出的 17 列 CSV / JSON
              </p>
              <p className="sub-meta">
                自动识别官方导出的 <code>[区服][UID]昵称</code>、分数、终局点数、牌谱链接并按 UUID 自动去重。
              </p>
              <form action={adminUploadSyncFileAction} className="ms-form">
                <label className="field">
                  <span className="label">选择导出的 .csv / .json 文件</span>
                  <input
                    className="input ms-file-input"
                    type="file"
                    name="syncFile"
                    accept=".csv,.tsv,.json,text/csv,application/json"
                    required
                  />
                </label>
                <label className="field">
                  <span className="label">缺省对局模式</span>
                  <select className="select" name="defaultMode" defaultValue={config.syncDefaultMode}>
                    {(Object.keys(MATCH_MODE_LABELS) as MajsoulMatchMode[]).map((k) => (
                      <option key={k} value={k}>
                        {MATCH_MODE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn btn-ghost btn-sm" type="submit">
                  上传并自动解析入榜
                </button>
              </form>
            </div>
          </div>
        </div>

        {syncLogs.length > 0 ? (
          <details className="preview-toggle" style={{ marginTop: 12 }}>
            <summary>最近同步日志（{syncLogs.length}）</summary>
            <ul className="ms-mini-list" style={{ marginTop: 10 }}>
              {syncLogs.map((log) => (
                <li key={log.id} className="ms-mini-item">
                  <span>
                    <span className={log.status === "ok" ? "chip chip-approved" : "chip chip-rejected"}>
                      {log.triggerType}
                    </span>{" "}
                    {log.sourceLabel} — 新增 {log.importedCount} / 跳过 {log.skippedCount}
                    {log.message ? `（${log.message}）` : ""}
                  </span>
                  <span className="sub-meta">{formatTime(log.createdAt)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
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
