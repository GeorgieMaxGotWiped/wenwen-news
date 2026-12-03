import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ReviewActions from "@/components/ReviewActions";
import {
  approveCommentAction,
  banUserAction,
  deleteCommentAdminAction,
  toggleCommentModerationAction,
  unbanUserAction,
} from "@/lib/actions";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import { categoryName } from "@/lib/categories";
import { isEventCommentSlug, listPendingComments, listRecentComments } from "@/lib/comments";
import { renderMarkdown } from "@/lib/markdown";
import { isCommentModerationEnabled } from "@/lib/moderation";
import { getAllPosts } from "@/lib/posts";
import { listSubmissions, type SubmissionStatus } from "@/lib/submissions";
import { listUsers } from "@/lib/users";

export const metadata: Metadata = {
  title: "投稿审核",
};

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<SubmissionStatus, string> = {
  pending: "待审核",
  approved: "已发布",
  rejected: "未通过",
};

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  }).format(new Date(iso));

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; slug?: string; detail?: string }>;
}) {
  const user = await getActiveUser();
  if (!user) redirect("/login?next=/review");
  if (!isAdminEmail(user.email)) notFound();

  const params = await searchParams;
  const [submissions, moderationEnabled, pendingComments, recentComments, allUsers] =
    await Promise.all([
      listSubmissions(),
      isCommentModerationEnabled(),
      listPendingComments(50),
      listRecentComments(20),
      listUsers(),
    ]);

  const postTitles = new Map(getAllPosts().map((post) => [post.slug, post.title]));
  const managedUsers = allUsers.filter((item) => !isAdminEmail(item.email));
  const pending = submissions.filter((item) => item.status === "pending");
  const processed = submissions.filter((item) => item.status !== "pending").slice(0, 20);
  const previews = await Promise.all(pending.map((item) => renderMarkdown(item.contentMd)));

  return (
    <div className="page-narrow page-narrow-wide">
      <div className="page-head">
        <h1 className="section-title">投稿审核</h1>
        <div className="page-head-actions">
          <Link className="btn btn-ghost btn-sm" href="/review/events">
            活动上下架管理
          </Link>
          <Link className="btn btn-ghost btn-sm" href="/review/majsoul">
            雀魂活动管理
          </Link>
          <Link className="btn btn-ghost btn-sm" href="/manage">
            修改已发布文章分区
          </Link>
        </div>
      </div>
      <p className="auth-note">
        通过后会生成文章并提交到仓库，部署环境会自动重新构建，约 1 分钟后上线。
      </p>
      <p className="review-rules">
        审核要点：原创、非 AI 批量生成；无违法违规、人身攻击、隐私泄露和广告内容。一稿多投或已在其他平台发布的稿件请退回。
      </p>
      {params.msg === "published" ? (
        <p className="alert alert-ok">
          已通过并提交发布。{params.slug ? <Link href={`/posts/${params.slug}`}>查看文章 →</Link> : null}
        </p>
      ) : null}
      {params.msg === "rejected" ? <p className="alert alert-ok">已退回这篇投稿。</p> : null}
      {params.msg === "missing" ? (
        <p className="alert alert-error">目标记录不存在，或者已经被处理过了。</p>
      ) : null}
      {params.msg === "error" ? (
        <p className="alert alert-error">发布失败：{params.detail ?? "未知错误"}</p>
      ) : null}
      {params.msg === "mod_updated" ? (
        <p className="alert alert-ok">
          评论审核模式已更新为：{moderationEnabled ? "先审后发" : "直接显示"}。
        </p>
      ) : null}
      {params.msg === "comment_approved" ? (
        <p className="alert alert-ok">评论已通过审核并公开显示。</p>
      ) : null}
      {params.msg === "comment_deleted" ? <p className="alert alert-ok">评论已移除。</p> : null}
      {params.msg === "user_banned" ? <p className="alert alert-ok">已限制该账号使用。</p> : null}
      {params.msg === "user_unbanned" ? <p className="alert alert-ok">已解除该账号的限制。</p> : null}

      {pending.length === 0 ? (
        <p className="empty-note">没有待审核的投稿。</p>
      ) : (
        <ul className="sub-list">
          {pending.map((item, index) => (
            <li className="sub-item" key={item.id}>
              <div className="sub-head">
                <h2 className="sub-title">{item.title}</h2>
                <span className="chip chip-pending">待审核</span>
              </div>
              <p className="sub-meta">
                {item.authorName}（{item.authorEmail}） · {categoryName(item.category)} ·{" "}
                {formatTime(item.createdAt)}
              </p>
              {item.coverUrl ? <img className="sub-cover" src={item.coverUrl} alt="" /> : null}
              <details className="preview-toggle">
                <summary>预览正文</summary>
                <div className="prose review-preview" dangerouslySetInnerHTML={{ __html: previews[index] }} />
              </details>
              <ReviewActions id={item.id} />
            </li>
          ))}
        </ul>
      )}

      {processed.length > 0 ? (
        <>
          <h2 className="review-heading">最近处理</h2>
          <ul className="sub-list">
            {processed.map((item) => (
              <li className="sub-item" key={item.id}>
                <div className="sub-head">
                  <h2 className="sub-title">{item.title}</h2>
                  <span className={item.status === "approved" ? "chip chip-approved" : "chip chip-rejected"}>
                    {STATUS_LABEL[item.status]}
                  </span>
                </div>
                <p className="sub-meta">
                  {item.authorName} · {formatTime(item.reviewedAt ?? item.createdAt)}
                  {item.status === "approved" && item.publishedSlug ? (
                    <>
                      {" · "}
                      <Link href={`/posts/${item.publishedSlug}`}>查看文章</Link>
                    </>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <section aria-label="评论管理">
        <div className="review-section-bar">
          <div>
            <h2 className="review-heading">评论管理</h2>
            <p className="sub-meta">
              当前模式：{moderationEnabled ? "先审后发（普通用户评论需通过才显示）" : "直接显示（可直接删除违规评论）"}
            </p>
          </div>
          <form action={toggleCommentModerationAction}>
            <input type="hidden" name="enabled" value={moderationEnabled ? "0" : "1"} />
            <button className="btn btn-ghost btn-sm" type="submit">
              {moderationEnabled ? "切换为直接显示" : "开启先审后发"}
            </button>
          </form>
        </div>

        {pendingComments.length > 0 ? (
          <ul className="sub-list">
            {pendingComments.map((comment) => (
              <li className="sub-item" key={comment.id}>
                <div className="sub-head">
                  <h3 className="sub-title">{comment.authorName}</h3>
                  <span className="chip chip-pending">待审核评论</span>
                </div>
                <p className="sub-meta">
                  文章：
                  <Link
                    href={
                      isEventCommentSlug(comment.postSlug)
                        ? "/events/majsoul/discuss#comments"
                        : `/posts/${comment.postSlug}`
                    }
                  >
                    {isEventCommentSlug(comment.postSlug)
                      ? "「文文杯」雀魂校园赛"
                      : postTitles.get(comment.postSlug) ?? comment.postSlug}
                  </Link>{" "}
                  · {formatTime(comment.createdAt)}
                </p>
                <p className="comment-admin-body">{comment.body}</p>
                <div className="review-actions">
                  <form action={approveCommentAction}>
                    <input type="hidden" name="id" value={comment.id} />
                    <button className="btn btn-primary btn-sm" type="submit">
                      通过
                    </button>
                  </form>
                  <form action={deleteCommentAdminAction}>
                    <input type="hidden" name="id" value={comment.id} />
                    <button className="btn btn-danger btn-sm" type="submit">
                      删除
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : moderationEnabled ? (
          <p className="empty-note">暂无待审核评论。</p>
        ) : null}

        <details className="preview-toggle">
          <summary>最近已公开评论（{recentComments.length}）</summary>
          {recentComments.length === 0 ? (
            <p className="empty-note">暂无公开评论。</p>
          ) : (
            <ul className="sub-list">
              {recentComments.map((comment) => (
                <li className="sub-item" key={comment.id}>
                  <div className="sub-head">
                    <h3 className="sub-title">{comment.authorName}</h3>
                    <span className="sub-meta">
                      <Link
                        href={
                          isEventCommentSlug(comment.postSlug)
                            ? "/events/majsoul#comments"
                            : `/posts/${comment.postSlug}`
                        }
                      >
                        {isEventCommentSlug(comment.postSlug)
                          ? "「文文杯」雀魂校园赛"
                          : postTitles.get(comment.postSlug) ?? comment.postSlug}
                      </Link>{" "}
                      · {formatTime(comment.createdAt)}
                    </span>
                  </div>
                  <p className="comment-admin-body">{comment.body}</p>
                  <div className="review-actions">
                    <form action={deleteCommentAdminAction}>
                      <input type="hidden" name="id" value={comment.id} />
                      <button className="btn btn-danger btn-sm" type="submit">
                        删除
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>

      <section aria-label="账号管理">
        <h2 className="review-heading">账号管理</h2>
        <details className="preview-toggle">
          <summary>查看与限制普通账号（{managedUsers.length}）</summary>
          {managedUsers.length === 0 ? (
            <p className="empty-note">暂无普通注册账号。</p>
          ) : (
            <ul className="sub-list">
              {managedUsers.map((account) => (
                <li className="sub-item" key={account.id}>
                  <div className="sub-head">
                    <h3 className="sub-title">{account.name}</h3>
                    <span className={account.bannedAt ? "chip chip-rejected" : "chip chip-approved"}>
                      {account.bannedAt ? "已限制" : "正常"}
                    </span>
                  </div>
                  <p className="sub-meta">
                    {account.email} · 注册于 {formatTime(account.createdAt)}
                  </p>
                  {account.bannedAt && account.banReason ? (
                    <p className="sub-note">限制原因：{account.banReason}</p>
                  ) : null}
                  <div className="review-actions">
                    {account.bannedAt ? (
                      <form action={unbanUserAction}>
                        <input type="hidden" name="id" value={account.id} />
                        <button className="btn btn-ghost btn-sm" type="submit">
                          解除限制
                        </button>
                      </form>
                    ) : (
                      <form action={banUserAction} className="user-ban-form">
                        <input type="hidden" name="id" value={account.id} />
                        <input
                          className="input"
                          name="reason"
                          maxLength={200}
                          placeholder="限制原因（可选，对方可见）"
                        />
                        <button className="btn btn-danger btn-sm" type="submit">
                          限制使用
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>
    </div>
  );
}
