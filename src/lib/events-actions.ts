"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getActiveUser, isAdminEmail } from "@/lib/auth";
import {
  deleteSiteEvent,
  getSiteEvent,
  setEventFeatured,
  setEventPublished,
  upsertSiteEvent,
} from "@/lib/events";
import { invalidateMajsoulTags, TAG_MAJSOUL_CONFIG, TAG_SITE_EVENTS } from "@/lib/majsoul-cache";

const asString = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

function sanitizeHref(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return "/events";
}

function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export async function toggleEventPublishAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const slug = asString(formData.get("slug")).trim();
  const published = asString(formData.get("published")) === "1";
  if (slug) {
    await setEventPublished(slug, published);
  }
  invalidateMajsoulTags([TAG_SITE_EVENTS, TAG_MAJSOUL_CONFIG]);
  revalidatePath("/", "layout");
  revalidatePath("/events", "layout");
  revalidatePath("/review/events");
  redirect(`/review/events?msg=${published ? "published" : "unpublished"}`);
}

export async function toggleEventFeaturedAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const slug = asString(formData.get("slug")).trim();
  const featured = asString(formData.get("featured")) === "1";
  if (slug) {
    await setEventFeatured(slug, featured);
  }
  invalidateMajsoulTags([TAG_SITE_EVENTS, TAG_MAJSOUL_CONFIG]);
  revalidatePath("/", "layout");
  revalidatePath("/events", "layout");
  revalidatePath("/review/events");
  redirect("/review/events?msg=updated");
}

export async function updateSiteEventAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const slug = asString(formData.get("slug")).trim();
  const existing = slug ? await getSiteEvent(slug) : null;
  if (!existing) redirect("/review/events?msg=missing");

  const title = asString(formData.get("title")).trim().slice(0, 60) || existing.title;
  const subtitle = asString(formData.get("subtitle")).trim().slice(0, 100);
  const summary = asString(formData.get("summary")).trim().slice(0, 240);
  const categoryLabel = asString(formData.get("categoryLabel")).trim().slice(0, 24) || "校园活动";
  const statusLabel = asString(formData.get("statusLabel")).trim().slice(0, 20) || "进行中";
  const scheduleText = asString(formData.get("scheduleText")).trim().slice(0, 120);
  const href = existing.slug === "majsoul" ? "/events/majsoul" : sanitizeHref(asString(formData.get("href")));
  const sortOrder = Number(asString(formData.get("sortOrder")));

  await upsertSiteEvent({
    slug: existing.slug,
    title,
    subtitle: subtitle || undefined,
    summary: summary || undefined,
    coverUrl: existing.coverUrl,
    href,
    categoryLabel,
    statusLabel,
    scheduleText: scheduleText || undefined,
    published: existing.published,
    featured: existing.featured,
    sortOrder: Number.isFinite(sortOrder) ? Math.round(sortOrder) : existing.sortOrder,
  });

  invalidateMajsoulTags([TAG_SITE_EVENTS, TAG_MAJSOUL_CONFIG]);
  revalidatePath("/", "layout");
  revalidatePath("/events", "layout");
  revalidatePath("/review/events");
  redirect("/review/events?msg=updated");
}

export async function createSiteEventAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const title = asString(formData.get("title")).trim().slice(0, 60);
  const rawSlug = sanitizeSlug(asString(formData.get("slug")));
  const slug = rawSlug && rawSlug !== "majsoul" ? rawSlug : `event-${Date.now().toString(36)}`;
  const subtitle = asString(formData.get("subtitle")).trim().slice(0, 100);
  const summary = asString(formData.get("summary")).trim().slice(0, 240);
  const href = sanitizeHref(asString(formData.get("href")));
  const categoryLabel = asString(formData.get("categoryLabel")).trim().slice(0, 24) || "校园活动";
  const statusLabel = asString(formData.get("statusLabel")).trim().slice(0, 20) || "报名中";
  const scheduleText = asString(formData.get("scheduleText")).trim().slice(0, 120);
  const published = formData.get("published") === "on";
  const featured = formData.get("featured") === "on";
  const sortOrder = Number(asString(formData.get("sortOrder")));

  if (!title) redirect("/review/events?msg=invalid");

  await upsertSiteEvent({
    slug,
    title,
    subtitle: subtitle || undefined,
    summary: summary || undefined,
    href,
    categoryLabel,
    statusLabel,
    scheduleText: scheduleText || undefined,
    published,
    featured,
    sortOrder: Number.isFinite(sortOrder) ? Math.round(sortOrder) : 50,
  });

  invalidateMajsoulTags([TAG_SITE_EVENTS]);
  revalidatePath("/", "layout");
  revalidatePath("/events", "layout");
  revalidatePath("/review/events");
  redirect("/review/events?msg=created");
}

export async function deleteSiteEventAction(formData: FormData): Promise<void> {
  const user = await getActiveUser();
  if (!user || !isAdminEmail(user.email)) redirect("/");

  const slug = asString(formData.get("slug")).trim();
  if (slug) {
    await deleteSiteEvent(slug);
  }
  invalidateMajsoulTags([TAG_SITE_EVENTS]);
  revalidatePath("/", "layout");
  revalidatePath("/events", "layout");
  revalidatePath("/review/events");
  redirect("/review/events?msg=deleted");
}
