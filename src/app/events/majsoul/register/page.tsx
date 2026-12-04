import type { Metadata } from "next";
import MajsoulRegisterPanel from "@/components/majsoul/MajsoulRegisterPanel";
import { getActiveUser } from "@/lib/auth";
import { getUserRegistration } from "@/lib/majsoul";
import { getCachedMajsoulConfig, getCachedRegistrations } from "@/lib/majsoul-cache";

export const metadata: Metadata = {
  title: "报名参赛 · 文文杯雀魂校园赛",
};

export const dynamic = "force-dynamic";

export default async function MajsoulRegisterPage() {
  const [config, activeUser] = await Promise.all([getCachedMajsoulConfig(), getActiveUser()]);
  const [registrations, myRegistration] = await Promise.all([
    getCachedRegistrations(config.season),
    activeUser ? getUserRegistration(config.season, activeUser.id) : Promise.resolve(null),
  ]);

  return (
    <div className="ms-subpage">
      <MajsoulRegisterPanel
        loggedIn={Boolean(activeUser)}
        eventStatus={config.status}
        myRegistration={myRegistration}
        registrations={registrations}
      />
    </div>
  );
}
