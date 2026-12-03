import { NextResponse } from "next/server";
import { listSiteEvents } from "@/lib/events";
import { getMajsoulSummary } from "@/lib/majsoul";

export const dynamic = "force-dynamic";

export async function GET() {
  const events = await listSiteEvents({ includeUnpublished: false });
  const featured = events.find((e) => e.featured) ?? events[0] ?? null;

  if (!featured) {
    return NextResponse.json({ visible: false });
  }

  if (featured.slug === "majsoul") {
    const summary = await getMajsoulSummary();
    return NextResponse.json({
      visible: true,
      kind: "majsoul",
      href: featured.href,
      categoryLabel: featured.categoryLabel,
      ...summary,
    });
  }

  return NextResponse.json({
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
  });
}
