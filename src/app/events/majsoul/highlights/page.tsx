import type { Metadata } from "next";
import { cookies } from "next/headers";
import MajsoulHighlightWall from "@/components/majsoul/MajsoulHighlightWall";
import MajsoulRecordForm from "@/components/majsoul/MajsoulRecordForm";
import { getActiveUser } from "@/lib/auth";
import {
  getMajsoulConfig,
  getUserRegistration,
  listHighlights,
  listMatchRecords,
} from "@/lib/majsoul";

export const metadata: Metadata = {
  title: "名场面与提报 · 文文杯雀魂校园赛",
};

export const dynamic = "force-dynamic";

export default async function MajsoulHighlightsPage() {
  const [config, activeUser, cookieStore] = await Promise.all([
    getMajsoulConfig(),
    getActiveUser(),
    cookies(),
  ]);

  const visitorId = cookieStore.get("wenwen_visitor")?.value;
  const actorKey = activeUser
    ? `u:${activeUser.id}`
    : visitorId && /^[a-f0-9]{24,64}$/.test(visitorId)
      ? `g:${visitorId}`
      : null;

  const [highlights, myRegistration, myRecords] = await Promise.all([
    listHighlights(config.season, actorKey),
    activeUser ? getUserRegistration(config.season, activeUser.id) : Promise.resolve(null),
    activeUser
      ? listMatchRecords(config.season, { userId: activeUser.id, limit: 10 })
      : Promise.resolve([]),
  ]);

  return (
    <div className="ms-subpage">
      <MajsoulHighlightWall initialItems={highlights} />
      <details className="ms-rules-box ms-submit-drawer" open={highlights.length === 0}>
        <summary>+ 提报个人战绩 / 投稿牌桌名场面</summary>
        <div className="ms-submit-drawer-body">
          <MajsoulRecordForm
            loggedIn={Boolean(activeUser)}
            eventStatus={config.status}
            registration={myRegistration}
            myRecords={myRecords}
          />
        </div>
      </details>
    </div>
  );
}
