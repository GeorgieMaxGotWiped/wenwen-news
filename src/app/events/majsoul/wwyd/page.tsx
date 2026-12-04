import type { Metadata } from "next";
import { cookies } from "next/headers";
import MajsoulWwydWidget from "@/components/majsoul/MajsoulWwydWidget";
import { getActiveUser } from "@/lib/auth";
import { getMyWwydVotes } from "@/lib/majsoul";
import { getCachedWwydPublicViews } from "@/lib/majsoul-cache";

export const metadata: Metadata = {
  title: "文文何切 · 文文杯雀魂校园赛",
};

export const dynamic = "force-dynamic";

export default async function MajsoulWwydPage() {
  const [activeUser, cookieStore, basePuzzles] = await Promise.all([
    getActiveUser(),
    cookies(),
    getCachedWwydPublicViews(),
  ]);

  const visitorId = cookieStore.get("wenwen_visitor")?.value;
  const actorKey = activeUser
    ? `u:${activeUser.id}`
    : visitorId && /^[a-f0-9]{24,64}$/.test(visitorId)
      ? `g:${visitorId}`
      : null;

  const myVotes =
    actorKey && basePuzzles.length > 0
      ? await getMyWwydVotes(
          basePuzzles.map((p) => p.id),
          actorKey,
        )
      : {};

  const wwydPuzzles = basePuzzles.map((p) => ({
    ...p,
    myVote: myVotes[p.id] ?? null,
  }));

  return (
    <div className="ms-subpage">
      <MajsoulWwydWidget initialPuzzles={wwydPuzzles} />
    </div>
  );
}
