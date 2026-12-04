import { getDatabase } from "@/lib/database";
import { getMajsoulConfig } from "@/lib/majsoul";
import { EVENT_STATUS_LABELS, type MajsoulConfig } from "@/lib/majsoul-types";

export type SiteEvent = {
  slug: string;
  title: string;
  subtitle?: string;
  summary?: string;
  coverUrl?: string;
  href: string;
  categoryLabel: string;
  statusLabel: string;
  scheduleText?: string;
  published: boolean;
  featured: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

function toSiteEvent(row: Record<string, unknown>): SiteEvent {
  return {
    slug: String(row.slug),
    title: String(row.title),
    subtitle: row.subtitle == null ? undefined : String(row.subtitle),
    summary: row.summary == null ? undefined : String(row.summary),
    coverUrl: row.cover_url == null ? undefined : String(row.cover_url),
    href: String(row.href),
    categoryLabel: String(row.category_label ?? "校园活动"),
    statusLabel: String(row.status_label ?? "进行中"),
    scheduleText: row.schedule_text == null ? undefined : String(row.schedule_text),
    published: Number(row.published) === 1,
    featured: Number(row.featured) === 1,
    sortOrder: Number(row.sort_order) || 100,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const globalEvents = globalThis as typeof globalThis & {
  __wenwenSiteEventsSeeded?: Promise<void>;
};

export async function ensureSeededSiteEvents(): Promise<void> {
  if (!globalEvents.__wenwenSiteEventsSeeded) {
    globalEvents.__wenwenSiteEventsSeeded = (async () => {
      const db = await getDatabase();
      const existing = await db.execute({
        sql: "SELECT slug FROM site_events WHERE slug = 'majsoul' LIMIT 1",
        args: [],
      });
      if (existing.rows.length > 0) return;

      const config = await getMajsoulConfig();
      const now = new Date().toISOString();
      await db.execute({
        sql: `INSERT OR IGNORE INTO site_events
          (slug, title, subtitle, summary, cover_url, href, category_label, status_label, schedule_text,
           published, featured, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          "majsoul",
          config.title,
          config.subtitle,
          "雀魂大会室自由积分赛、牌桌名场面墙与「文文何切」牌理互动。",
          "/media/majsoul-banner.webp",
          "/events/majsoul",
          "雀魂赛事",
          EVENT_STATUS_LABELS[config.status],
          config.scheduleText,
          1,
          config.showHomeBanner ? 1 : 0,
          10,
          now,
          now,
        ],
      });
    })().catch((err) => {
      globalEvents.__wenwenSiteEventsSeeded = undefined;
      throw err;
    });
  }
  return globalEvents.__wenwenSiteEventsSeeded;
}

export async function listSiteEvents(options?: { includeUnpublished?: boolean }): Promise<SiteEvent[]> {
  await ensureSeededSiteEvents();
  const db = await getDatabase();
  const sql = options?.includeUnpublished
    ? "SELECT * FROM site_events ORDER BY sort_order ASC, created_at DESC"
    : "SELECT * FROM site_events WHERE published = 1 ORDER BY sort_order ASC, created_at DESC";
  const result = await db.execute(sql);
  return result.rows.map(toSiteEvent);
}

export async function getSiteEvent(slug: string): Promise<SiteEvent | null> {
  await ensureSeededSiteEvents();
  const db = await getDatabase();
  const result = await db.execute({
    sql: "SELECT * FROM site_events WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  const row = result.rows[0];
  return row ? toSiteEvent(row) : null;
}

export async function setEventPublished(slug: string, published: boolean): Promise<boolean> {
  await ensureSeededSiteEvents();
  const db = await getDatabase();
  const result = await db.execute({
    sql: "UPDATE site_events SET published = ?, updated_at = ? WHERE slug = ?",
    args: [published ? 1 : 0, new Date().toISOString(), slug],
  });
  return result.rowsAffected > 0;
}

export async function setEventFeatured(slug: string, featured: boolean): Promise<boolean> {
  await ensureSeededSiteEvents();
  const db = await getDatabase();
  const result = await db.execute({
    sql: "UPDATE site_events SET featured = ?, updated_at = ? WHERE slug = ?",
    args: [featured ? 1 : 0, new Date().toISOString(), slug],
  });
  return result.rowsAffected > 0;
}

export async function upsertSiteEvent(input: {
  slug: string;
  title: string;
  subtitle?: string;
  summary?: string;
  coverUrl?: string;
  href: string;
  categoryLabel?: string;
  statusLabel?: string;
  scheduleText?: string;
  published?: boolean;
  featured?: boolean;
  sortOrder?: number;
}): Promise<SiteEvent> {
  await ensureSeededSiteEvents();
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO site_events
      (slug, title, subtitle, summary, cover_url, href, category_label, status_label, schedule_text,
       published, featured, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        title = excluded.title,
        subtitle = excluded.subtitle,
        summary = excluded.summary,
        cover_url = excluded.cover_url,
        href = excluded.href,
        category_label = excluded.category_label,
        status_label = excluded.status_label,
        schedule_text = excluded.schedule_text,
        published = excluded.published,
        featured = excluded.featured,
        sort_order = excluded.sort_order,
        updated_at = excluded.updated_at`,
    args: [
      input.slug,
      input.title,
      input.subtitle || null,
      input.summary || null,
      input.coverUrl || null,
      input.href,
      input.categoryLabel || "校园活动",
      input.statusLabel || "进行中",
      input.scheduleText || null,
      input.published === false ? 0 : 1,
      input.featured === false ? 0 : 1,
      input.sortOrder ?? 100,
      now,
      now,
    ],
  });
  const saved = await getSiteEvent(input.slug);
  return saved!;
}

export async function syncMajsoulSiteEvent(config: MajsoulConfig): Promise<void> {
  await ensureSeededSiteEvents();
  const db = await getDatabase();
  await db.execute({
    sql: `UPDATE site_events
      SET title = ?, subtitle = ?, status_label = ?, schedule_text = ?, featured = ?, updated_at = ?
      WHERE slug = 'majsoul'`,
    args: [
      config.title,
      config.subtitle,
      EVENT_STATUS_LABELS[config.status],
      config.scheduleText,
      config.showHomeBanner ? 1 : 0,
      new Date().toISOString(),
    ],
  });
}

export async function deleteSiteEvent(slug: string): Promise<boolean> {
  if (slug === "majsoul") return false;
  const db = await getDatabase();
  const result = await db.execute({
    sql: "DELETE FROM site_events WHERE slug = ?",
    args: [slug],
  });
  return result.rowsAffected > 0;
}
