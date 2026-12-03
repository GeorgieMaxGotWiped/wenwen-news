import type { Metadata } from "next";
import { cookies } from "next/headers";
import MajsoulWwydWidget from "@/components/majsoul/MajsoulWwydWidget";
import { getActiveUser } from "@/lib/auth";
import { getWwydPuzzleViews } from "@/lib/majsoul";

export const metadata: Metadata = {
  title: "文文何切 · 文文杯雀魂校园赛",
};

export const dynamic = "force-dynamic";

export default async function MajsoulWwydPage() {
  const [activeUser, cookieStore] = await Promise.all([getActiveUser(), cookies()]);
  const visitorId = cookieStore.get("wenwen_visitor")?.value;
  const actorKey = activeUser
    ? `u:${activeUser.id}`
    : visitorId && /^[a-f0-9]{24,64}$/.test(visitorId)
      ? `g:${visitorId}`
      : null;

  const wwydPuzzles = await getWwydPuzzleViews(actorKey, true);

  return (
    <div className="ms-subpage">
      <MajsoulWwydWidget initialPuzzles={wwydPuzzles} />
    </div>
  );
}
