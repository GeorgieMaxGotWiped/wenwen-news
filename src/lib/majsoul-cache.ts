import { revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import { getSiteEvent, listSiteEvents } from "@/lib/events";
import {
  computeAllLeaderboards,
  getMajsoulConfig,
  getMajsoulSummary,
  getWwydPuzzleViews,
  listHighlights,
  listRegistrations,
} from "@/lib/majsoul";
import type { MajsoulRankingRule } from "@/lib/majsoul-types";

export const TAG_SITE_EVENTS = "site-events";
export const TAG_MAJSOUL_CONFIG = "majsoul-config";
export const TAG_MAJSOUL_DATA = "majsoul-data";
export const TAG_MAJSOUL_WWYD = "majsoul-wwyd";

export function invalidateMajsoulTags(tags: string[]): void {
  for (const tag of tags) {
    revalidateTag(tag, { expire: 0 });
  }
}

const cachedConfig = unstable_cache(
  async () => getMajsoulConfig(),
  ["majsoul-config-v1"],
  { tags: [TAG_MAJSOUL_CONFIG], revalidate: 60 },
);

export const getCachedMajsoulConfig = cache(async () => cachedConfig());

const cachedSiteEvents = unstable_cache(
  async (includeUnpublished: boolean) => listSiteEvents({ includeUnpublished }),
  ["site-events-list-v1"],
  { tags: [TAG_SITE_EVENTS], revalidate: 60 },
);

export const getCachedSiteEvents = cache(async (includeUnpublished: boolean) =>
  cachedSiteEvents(includeUnpublished),
);

const cachedSiteEvent = unstable_cache(
  async (slug: string) => getSiteEvent(slug),
  ["site-event-item-v1"],
  { tags: [TAG_SITE_EVENTS], revalidate: 60 },
);

export const getCachedSiteEvent = cache(async (slug: string) => cachedSiteEvent(slug));

const cachedAllLeaderboards = unstable_cache(
  async (season: string, rankingRule: MajsoulRankingRule) =>
    computeAllLeaderboards(season, rankingRule),
  ["majsoul-leaderboards-v1"],
  { tags: [TAG_MAJSOUL_DATA], revalidate: 60 },
);

export const getCachedAllLeaderboards = cache(
  async (season: string, rankingRule: MajsoulRankingRule) =>
    cachedAllLeaderboards(season, rankingRule),
);

const cachedMajsoulSummary = unstable_cache(
  async () => getMajsoulSummary(),
  ["majsoul-summary-v1"],
  { tags: [TAG_MAJSOUL_CONFIG, TAG_MAJSOUL_DATA], revalidate: 60 },
);

export const getCachedMajsoulSummary = cache(async () => cachedMajsoulSummary());

const cachedRegistrations = unstable_cache(
  async (season: string) => listRegistrations(season, false),
  ["majsoul-registrations-v1"],
  { tags: [TAG_MAJSOUL_DATA], revalidate: 60 },
);

export const getCachedRegistrations = cache(async (season: string) =>
  cachedRegistrations(season),
);

const cachedHighlightsBase = unstable_cache(
  async (season: string, limit: number) => listHighlights(season, null, limit),
  ["majsoul-highlights-base-v1"],
  { tags: [TAG_MAJSOUL_DATA], revalidate: 60 },
);

export const getCachedHighlightsBase = cache(async (season: string, limit = 24) =>
  cachedHighlightsBase(season, limit),
);

const cachedWwydPublicViews = unstable_cache(
  async () => getWwydPuzzleViews(null, true),
  ["majsoul-wwyd-public-v1"],
  { tags: [TAG_MAJSOUL_WWYD], revalidate: 60 },
);

export const getCachedWwydPublicViews = cache(async () => cachedWwydPublicViews());
