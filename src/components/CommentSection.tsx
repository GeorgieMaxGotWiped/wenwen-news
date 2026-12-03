"use client";

import Link from "next/link";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import { commentAction } from "@/lib/actions";

type CommentBadge = {
  id: string;
  label: string;
  tone: "gold" | "jade" | "crimson";
};

type CommentView = {
  id: string;
  name: string;
  avatar: string | null;
  badges?: CommentBadge[];
  replyToId?: string | null;
  replyToName?: string | null;
  body: string;
  createdAt: string;
  canDelete?: boolean;
};

type SessionInfo = { name: string; avatar?: string | null } | null;

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  }).format(new Date(iso));

export default function CommentSection({
  slug,
  loginNext,
}: {
  slug: string;
  loginNext?: string;
}) {
  const [comments, setComments] = useState<CommentView[] | null>(null);
  const [user, setUser] = useState<SessionInfo | undefined>(undefined);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState(commentAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    try {
      const [commentsResponse, sessionResponse] = await Promise.all([
        fetch(`/api/comments?slug=${encodeURIComponent(slug)}`, { cache: "no-store" }),
        fetch("/api/session", { cache: "no-store" }),
      ]);
      const commentsData = (await commentsResponse.json()) as { comments?: CommentView[] };
      const sessionData = (await sessionResponse.json()) as { user?: SessionInfo };
      setComments(Array.isArray(commentsData.comments) ? commentsData.comments : []);
      setUser(sessionData.user ?? null);
    } catch {
      setComments([]);
      setUser(null);
    }
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!state.ok) return;
    formRef.current?.reset();
    setReplyTo(null);
    load();
  }, [state, load]);

  const startReply = useCallback((comment: CommentView) => {
    setReplyTo({ id: comment.id, name: comment.name });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    textareaRef.current?.focus();
  }, []);

  const handleDelete = useCallback(
    async (id: string) => {
      if (!window.confirm("确定要删除这条评论吗？")) return;
      setDeletingId(id);
      setDeleteError(null);
      try {
        const res = await fetch(`/api/comments?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setDeleteError(data.error ?? "删除失败，请稍后再试。");
          return;
        }
        await load();
      } catch {
        setDeleteError("删除失败，请检查网络后再试。");
      } finally {
        setDeletingId(null);
      }
    },
    [load],
  );

  return (
    <section id="comments" className="comment-section" aria-label="评论区">
      <h2 className="kicker">
        评论
        {comments && comments.length > 0 ? <span className="comment-count">{comments.length}</span> : null}
      </h2>
      <p className="comment-rules">
        请友善交流，勿刷屏、勿泄露他人隐私或发布 AI 批量生成内容；违规评论会被移除。
      </p>

      {user === undefined ? null : user ? (
        <form ref={formRef} action={formAction} className="comment-form">
          <input type="hidden" name="postSlug" value={slug} />
          <input type="hidden" name="replyToId" value={replyTo?.id ?? ""} />
          {replyTo ? (
            <div className="comment-reply-bar">
              <span>正在回复 @{replyTo.name}</span>
              <button type="button" className="comment-reply-cancel" onClick={() => setReplyTo(null)}>
                取消
              </button>
            </div>
          ) : null}
          <textarea
            ref={textareaRef}
            className="textarea comment-input"
            name="body"
            rows={3}
            maxLength={800}
            required
            placeholder={replyTo ? `回复 @${replyTo.name}……` : "写下你的评论……"}
          />
          {state.error ? <p className="alert alert-error">{state.error}</p> : null}
          {state.ok && state.pending ? (
            <p className="alert alert-ok">评论已提交，经编辑部审核后会显示。</p>
          ) : null}
          <div className="comment-actions">
            <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>
              {pending ? "发布中…" : "发表评论"}
            </button>
          </div>
        </form>
      ) : (
        <p className="comment-login">
          <Link href={`/login?next=${encodeURIComponent(loginNext ?? `/posts/${slug}`)}`}>登录</Link>{" "}
          后参与评论。
        </p>
      )}

      {deleteError ? <p className="alert alert-error">{deleteError}</p> : null}

      {comments === null ? (
        <p className="comment-empty">评论加载中…</p>
      ) : comments.length === 0 ? (
        <p className="comment-empty">还没有评论。</p>
      ) : (
        <ul className="comment-list">
          {comments.map((comment) => (
            <li className="comment" id={`comment-${comment.id}`} key={comment.id}>
              <UserAvatar name={comment.name} avatar={comment.avatar} size={34} />
              <div className="comment-body">
                <div className="comment-head">
                  <span className="comment-name">{comment.name}</span>
                  {comment.badges && comment.badges.length > 0 ? (
                    <span className="badge-row">
                      {comment.badges.slice(0, 2).map((badge) => (
                        <span key={badge.id} className={`honor-badge honor-badge-${badge.tone}`}>
                          {badge.label}
                        </span>
                      ))}
                    </span>
                  ) : null}
                  <time className="comment-time" dateTime={comment.createdAt}>
                    {formatTime(comment.createdAt)}
                  </time>
                  <div className="comment-head-actions">
                    {user ? (
                      <button
                        type="button"
                        className="comment-reply"
                        onClick={() => startReply(comment)}
                      >
                        回复
                      </button>
                    ) : null}
                    {comment.canDelete ? (
                      <button
                        type="button"
                        className="comment-delete"
                        disabled={deletingId === comment.id}
                        onClick={() => handleDelete(comment.id)}
                      >
                        {deletingId === comment.id ? "删除中…" : "删除"}
                      </button>
                    ) : null}
                  </div>
                </div>
                {comment.replyToName ? (
                  <a
                    className="comment-reply-ref"
                    href={comment.replyToId ? `#comment-${comment.replyToId}` : "#comments"}
                  >
                    回复 @{comment.replyToName}
                  </a>
                ) : null}
                <p className="comment-text">{comment.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
