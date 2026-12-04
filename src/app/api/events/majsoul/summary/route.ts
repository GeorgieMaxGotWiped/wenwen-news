import { NextResponse } from "next/server";
import { getCachedMajsoulSummary, getCachedSiteEvents } from "@/lib/majsoul-cache";

export const dynamic = "force-dynamic";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
};

export async function GET() {
  const events = await getCachedSiteEvents(false);
  const featured = events.find((e) => e.featured) ?? events[0] ?? null;

  if (!featured) {
    return NextResponse.json({ visible: false }, { headers: CACHE_HEADERS });
  }

  if (featured.slug === "majsoul") {
    const summary = await getCachedMajsoulSummary();
    return NextResponse.json(
      {
        visible: true,
        kind: "majsoul",
        href: featured.href,
        categoryLabel: featured.categoryLabel,
        ...summary,
      },
      { headers: CACHE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      visible: true,
      kind: "generic",
      href: featured.href,
      categoryLabel: featured.categoryLabel,
      event: {
        title: featured.title,
        subtitle: featured.subtitle ?? "",
        statusLabel: featured.statusLabel,
        scheduleText: featured.scheduleText ?? "",
        summary: featured.summary ?? "",
      },
    },
    { headers: CACHE_HEADERS },
  );
}
