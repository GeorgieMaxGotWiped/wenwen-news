"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  authConfigured,
  banMessage,
  clearSessionCookie,
  getActiveUser,
  getSessionState,
  isAdminEmail,
  isInviteCodeRequired,
  setSessionCookie,
  verifyInviteCode,
} from "@/lib/auth";
import { isCategory } from "@/lib/categories";
import {
  approveComment,
  createComment,
  deleteComment,
  getCommentById,
  isValidPostSlug,
} from "@/lib/comments";
import { isCommentModerationEnabled, setCommentModerationEnabled } from "@/lib/moderation";
import { verifyPassword } from "@/lib/password";
import { isSafePostSlug, updatePublishedPostCategory } from "@/lib/post-category";
import { getAllPosts } from "@/lib/posts";
import { publishSubmission, slugify } from "@/lib/publish";
import { checkRateLimit, formatRetryAfter, getClientIpKey, hashKey } from "@/lib/rate-limit";
import { storeDelete, storePut } from "@/lib/store";
import {
  createSubmission,
  findApprovedSubmissionBySlug,
  getSubmission,
  updateSubmission,
} from "@/lib/submissions";
import { validateImageBuffer } from "@/lib/upload";
import { createUser, findUserByEmail, findUserById, saveUser, setUserBan } from "@/lib/users";

const asString = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

const safeNext = (value: string) => (value.startsWith("/") && !value.startsWith("//") ? value : "/my");

export async function registerAction(
  _prev: { error?: string },
  formData: FormData,
): Promise<{ error?: string }> {
  if (!authConfigured()) {
    return { error: "服务器还没有配置 AUTH_SECRET，暂时无法注册。" };
  }

  const ipKey = await getClientIpKey();
  const limit = await checkRateLimit(`reg:ip:${ipKey}`, 5, 60 * 60 * 1000);
  if (!limit.ok) {
    return { error: `注册请求过于频繁，请 ${formatRetryAfter(limit.retryAfterSec)}后再试。` };
  }

  if (isInviteCodeRequired()) {
    const inviteCode = asString(formData.get("inviteCode"));
    if (!verifyInviteCode(inviteCode)) {
      return { error: "校内邀请码不正确，请向编辑部或同学确认。" };
    }
  }

  const name = asString(formData.get("name")).trim();
  const email = asString(formData.get("email")).trim().toLowerCase();
  const password = asString(formData.get("password"));
  const confirm = asString(formData.get("password2"));

  if (name.length < 1 || name.length > 24) return { error: "昵称需要 1 到 24 个字符。" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    return { error: "请输入有效的邮箱地址。" };
  }
  if (password.length < 8) return { error: "密码至少 8 位。" };
  if (password.length > 72) return { error: "密码太长了，请控制在 72 位以内。" };
  if (password !== confirm) return { error: "两次输入的密码不一致。" };
  if (await findUserByEmail(email)) return { error: "这个邮箱已经注册过，可以直接登录。" };

  const user = await createUser({ email, name, password });
  const ok = await setSessionCookie({ id: user.id, email: user.email, name: user.name });
  if (!ok) return { error: "服务器还没有配置 AUTH_SECRET，暂时无法注册。" };
  redirect("/my");
}

export async function loginAction(
  _prev: { error?: string },
  formData: FormData,
): Promise<{ error?: string }> {
  if (!authConfigured()) {
    return { error: "服务器还没有配置 AUTH_SECRET，暂时无法登录。" };
  }

  const email = asString(formData.get("email")).trim().toLowerCase();
  const password = asString(formData.get("password"));
  const next = safeNext(asString(formData.get("next")) || "/my");

  const ipKey = await getClientIpKey();
  const ipLimit = await checkRateLimit(`login:ip:${ipKey}`, 25, 15 * 60 * 1000);
  if (!ipLimit.ok) {
    return { error: `登录尝试过于频繁，请 ${formatRetryAfter(ipLimit.retryAfterSec)}后再试。` };
  }
  if (email) {
    const emailLimit = await checkRateLimit(`login:email:${hashKey(email)}`, 10, 15 * 60 * 1000);
    if (!emailLimit.ok) {
      return { error: `该邮箱登录尝试过于频繁，请 ${formatRetryAfter(emailLimit.retryAfterSec)}后再试。` };
    }
  }

  const user = await findUserByEmail(email);
  if (!user || !verifyPassword(password, user.salt, user.hash)) {
    return { error: "邮箱或密码不正确。" };
  }
  if (user.bannedAt) {
    return { error: banMessage(user) };
  }

  const ok = await setSessionCookie({ id: user.id, email: user.email, name: user.name });
  if (!ok) return { error: "服务器还没有配置 AUTH_SECRET，暂时无法登录。" };
  redirect(next);
}

export async function logoutAction(): Promise<void> {
  await clearSessionCookie();
  redirect("/");
}

export async function submitAction(
  _prev: { error?: string },
  formData: FormData,
): Promise<{ error?: string }> {
  const state = await getSessionState();
  if (state.status === "guest") return { error: "登录状态已失效，请重新登录后再投稿。" };
  if (state.status === "banned") return { error: banMessage(state.user) };
  const user = state.user;

  if (!isAdminEmail(user.email)) {
    const burst = await checkRateLimit(`submit:burst:${user.id}`, 1, 2 * 60 * 1000);
    if (!burst.ok) {
      return { error: `投稿太快了，请 ${formatRetryAfter(burst.retryAfterSec)}后再试。` };
    }
    const daily = await checkRateLimit(`submit:day:${user.id}`, 3, 24 * 60 * 60 * 1000);
    if (!daily.ok) {
      return { error: `每天最多提交 3 篇投稿，请 ${formatRetryAfter(daily.retryAfterSec)}后再试。` };
    }
  }

  const title = asString(formData.get("title")).trim();
  const category = asString(formData.get("category"));
  const author = asString(formData.get("author")).trim() || user.name;
  const slugInput = asString(formData.get("slug")).trim();
  const excerpt = asString(formData.get("excerpt")).trim();
  const content = asString(formData.get("content"));

  if (title.length < 2 || title.length > 80) return { error: "标题需要 2 到 80 个字符。" };
  if (!isCategory(category)) return { error: "请选择栏目。" };
  if (author.length > 24) return { error: "署名请不要超过 24 个字符。" };
  if (excerpt.length > 200) return { error: "摘要请不要超过 200 字。" };
  if (content.trim().length < 10) return { error: "正文有点短，至少写满 10 个字再提交。" };
  if (content.length > 60000) return { error: "正文太长了（超过 6 万字），请删减后再试。" };

  let coverUrl: string | undefined;
  const cover = formData.get("cover");
  if (cover instanceof File && cover.size > 0) {
    if (cover.size > 4 * 1024 * 1024) return { error: "题图不能超过 4MB。" };
    const buf = Buffer.from(await cover.arrayBuffer());
    const validated = validateImageBuffer(buf, 4 * 1024 * 1024);
    if (!validated.ok) return { error: `题图${validated.error}` };
    const stored = await storePut(
      `uploads/${randomUUID()}.${validated.ext}`,
      buf,
      validated.contentType,
    );
    coverUrl = stored.url;
  }

  await createSubmission({
    title,
    slug: slugInput ? slugify(slugInput, "") : "",
    category,
    excerpt,
    contentMd: content.trim(),
    coverUrl,
    authorId: user.id,
    authorName: author,
    authorEmail: user.email,
  });
  redirect("/my?ok=1");
}

export async function approveAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id"));
  const submission = id ? await getSubmission(id) : null;
  if (!submission || submission.status !== "pending") redirect("/review?msg=missing");

  const result = await publishSubmission(submission);
  if (!result.ok) redirect(`/review?msg=error&detail=${encodeURIComponent(result.error)}`);

  const publishedSlug = result.filePath.split("/").pop()?.replace(/\.md$/, "") ?? "";
  await updateSubmission(submission.id, {
    status: "approved",
    reviewedAt: new Date().toISOString(),
    publishedAt: new Date().toISOString(),
    publishedSlug,
  });
  revalidatePath("/review");
  redirect(`/review?msg=published&slug=${encodeURIComponent(publishedSlug)}`);
}

export async function rejectAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id"));
  const note = asString(formData.get("note")).trim().slice(0, 200);
  const submission = id ? await getSubmission(id) : null;
  if (!submission || submission.status !== "pending") redirect("/review?msg=missing");

  await updateSubmission(submission.id, {
    status: "rejected",
    reviewNote: note || undefined,
    reviewedAt: new Date().toISOString(),
  });
  revalidatePath("/review");
  redirect("/review?msg=rejected");
}

export async function updatePostCategoryAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user) redirect("/login?next=/manage");

  const slug = asString(formData.get("slug")).trim();
  const category = asString(formData.get("category")).trim();
  if (!isSafePostSlug(slug)) redirect("/manage?msg=missing");
  if (!isCategory(category)) redirect("/manage?msg=invalid");

  const published = await findApprovedSubmissionBySlug(slug);
  const admin = isAdminEmail(user.email);
  if (!admin && published?.authorId !== user.id) {
    redirect("/manage?msg=forbidden");
  }

  if (!admin) {
    const limit = await checkRateLimit(`cat:day:${user.id}`, 2, 24 * 60 * 60 * 1000);
    if (!limit.ok) {
      redirect("/manage?msg=ratelimit");
    }
  }

  const result = await updatePublishedPostCategory(slug, category);
  if (!result.ok) {
    redirect(
      `/manage?msg=${result.missing ? "missing" : "error"}&detail=${encodeURIComponent(result.error)}`,
    );
  }

  if (published && published.category !== category) {
    await updateSubmission(published.id, { category });
  }

  revalidatePath("/", "layout");
  redirect(
    `/manage?msg=${result.changed ? "updated" : "same"}&slug=${encodeURIComponent(slug)}&category=${encodeURIComponent(category)}`,
  );
}

export async function commentAction(
  _prev: { error?: string; ok?: boolean; pending?: boolean },
  formData: FormData,
): Promise<{ error?: string; ok?: boolean; pending?: boolean }> {
  const state = await getSessionState();
  if (state.status === "guest") return { error: "请先登录再发表评论。" };
  if (state.status === "banned") return { error: banMessage(state.user) };
  const user = state.user;

  const postSlug = asString(formData.get("postSlug")).trim();
  const body = asString(formData.get("body")).trim();
  if (!body) return { error: "评论内容不能为空。" };
  if (body.length > 800) return { error: "评论请控制在 800 字以内。" };

  if (!isValidPostSlug(postSlug) || !getAllPosts().some((post) => post.slug === postSlug)) {
    return { error: "文章不存在或已下线。" };
  }

  const admin = isAdminEmail(user.email);
  if (!admin) {
    const burst = await checkRateLimit(`comment:burst:${user.id}`, 1, 20 * 1000);
    if (!burst.ok) {
      return { error: `发言太快了，请 ${formatRetryAfter(burst.retryAfterSec)}后再试。` };
    }
    const hourly = await checkRateLimit(`comment:hour:${user.id}`, 15, 60 * 60 * 1000);
    if (!hourly.ok) {
      return { error: `评论过于频繁，请 ${formatRetryAfter(hourly.retryAfterSec)}后再试。` };
    }
  }

  let replyToId: string | undefined;
  let replyToName: string | undefined;
  const rawReplyId = asString(formData.get("replyToId")).trim();
  if (rawReplyId) {
    const target = await getCommentById(rawReplyId);
    if (target && target.postSlug === postSlug && target.status === "approved") {
      const targetUser = await findUserById(target.authorId);
      replyToId = target.id;
      replyToName = targetUser?.name ?? target.authorName;
    }
  }

  const needsModeration = !admin && (await isCommentModerationEnabled());
  const created = await createComment({
    postSlug,
    authorId: user.id,
    authorName: user.name,
    authorAvatar: user.avatar,
    replyToId,
    replyToName,
    body,
    status: needsModeration ? "pending" : "approved",
  });
  if (!created) return { error: "文章不存在或已下线。" };
  return { ok: true, pending: needsModeration };
}

export async function updateProfileAction(
  _prev: { error?: string; ok?: boolean },
  formData: FormData,
): Promise<{ error?: string; ok?: boolean }> {
  const state = await getSessionState();
  if (state.status === "guest") return { error: "登录状态已失效，请重新登录。" };
  if (state.status === "banned") return { error: banMessage(state.user) };
  const record = state.user;

  const name = asString(formData.get("name")).trim();
  const bio = asString(formData.get("bio")).replace(/\r\n?/g, "\n").trim();
  if (name.length < 1 || name.length > 24) return { error: "昵称需要 1 到 24 个字符。" };
  if (bio.length > 500) return { error: "简介请控制在 500 字以内。" };

  let avatarUrl = record.avatar;
  const file = formData.get("avatar");
  if (file instanceof File && file.size > 0) {
    if (!isAdminEmail(record.email)) {
      const limit = await checkRateLimit(`avatar:day:${record.id}`, 5, 24 * 60 * 60 * 1000);
      if (!limit.ok) {
        return { error: `今天更换头像次数过多，请 ${formatRetryAfter(limit.retryAfterSec)}后再试。` };
      }
    }
    if (file.size > 2 * 1024 * 1024) return { error: "头像不能超过 2MB。" };
    const buf = Buffer.from(await file.arrayBuffer());
    const validated = validateImageBuffer(buf, 2 * 1024 * 1024);
    if (!validated.ok) return { error: `头像${validated.error}` };
    const stored = await storePut(
      `avatars/${record.id}-${Date.now()}.${validated.ext}`,
      buf,
      validated.contentType,
    );
    avatarUrl = stored.url;
  } else if (formData.get("removeAvatar") === "on") {
    avatarUrl = undefined;
  }

  await saveUser({ ...record, name, bio, avatar: avatarUrl });

  if (record.avatar && record.avatar !== avatarUrl) {
    await storeDelete(record.avatar);
  }

  const ok = await setSessionCookie({ id: record.id, email: record.email, name });
  if (!ok) return { error: "资料已保存，但登录状态刷新失败，请重新登录。" };

  revalidatePath("/profile");
  revalidatePath("/my");
  return { ok: true };
}

export async function toggleCommentModerationAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const enabled = asString(formData.get("enabled")) === "1";
  await setCommentModerationEnabled(enabled);
  revalidatePath("/review");
  redirect("/review?msg=mod_updated");
}

export async function approveCommentAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  if (id) await approveComment(id);
  revalidatePath("/review");
  redirect("/review?msg=comment_approved");
}

export async function deleteCommentAdminAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  if (id) await deleteComment(id);
  revalidatePath("/review");
  redirect("/review?msg=comment_deleted");
}

export async function banUserAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  const reason = asString(formData.get("reason")).trim();
  const target = id ? await findUserById(id) : null;
  if (!target || isAdminEmail(target.email)) {
    redirect("/review?msg=missing");
  }

  await setUserBan(target.id, true, reason);
  revalidatePath("/review");
  redirect("/review?msg=user_banned");
}

export async function unbanUserAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const id = asString(formData.get("id")).trim();
  if (id) await setUserBan(id, false);
  revalidatePath("/review");
  redirect("/review?msg=user_unbanned");
}
