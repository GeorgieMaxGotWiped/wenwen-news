import type { Metadata } from "next";
import MajsoulRegisterPanel from "@/components/majsoul/MajsoulRegisterPanel";
import { getActiveUser } from "@/lib/auth";
import { getMajsoulConfig, getUserRegistration, listRegistrations } from "@/lib/majsoul";

export const metadata: Metadata = {
  title: "报名参赛 · 文文杯雀魂校园赛",
};

export const dynamic = "force-dynamic";

export default async function MajsoulRegisterPage() {
  const [config, activeUser] = await Promise.all([getMajsoulConfig(), getActiveUser()]);
  const [registrations, myRegistration] = await Promise.all([
    listRegistrations(config.season, false),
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
