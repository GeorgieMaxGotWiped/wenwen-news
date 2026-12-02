import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import ProfileForm from "@/components/ProfileForm";
import { getActiveUser } from "@/lib/auth";
import { listUserBadges } from "@/lib/badges";
import { getMajsoulConfig, getUserRegistration } from "@/lib/majsoul";

export const metadata: Metadata = {
  title: "个人资料",
};

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getActiveUser();
  if (!user) redirect("/login?next=/profile");

  const config = await getMajsoulConfig();
  const [badges, registration] = await Promise.all([
    listUserBadges(user.id),
    getUserRegistration(config.season, user.id),
  ]);

  return (
    <div className="page-narrow">
      <h1 className="section-title">个人资料</h1>
      <ProfileForm
        user={{
          name: user.name,
          email: user.email,
          bio: user.bio ?? "",
          avatar: user.avatar ?? null,
        }}
      />

      <section className="ms-profile-box" aria-label="活动荣誉与雀魂参赛信息">
        <h2 className="ms-subhead">站内荣誉徽章</h2>
        {badges.length === 0 ? (
          <p className="ms-muted">暂未获得活动徽章，参与「文文杯」雀魂校园赛或达成役满即可解锁。</p>
        ) : (
          <div className="badge-row">
            {badges.map((badge) => (
              <span key={badge.id} className={`honor-badge honor-badge-${badge.tone}`}>
                {badge.label}
              </span>
            ))}
          </div>
        )}

        <h2 className="ms-subhead">雀魂校园赛状态（{config.title}）</h2>
        {registration && registration.status === "approved" ? (
          <p className="ms-muted">
            已报名 · 雀魂昵称：<strong>{registration.majsoulName}</strong>（UID{" "}
            <span className="ms-mono">{registration.majsoulUid}</span>） ·{" "}
            <Link className="ms-link" href="/events/majsoul">
              前往活动专版 →
            </Link>
          </p>
        ) : (
          <p className="ms-muted">
            尚未报名本赛季 ·{" "}
            <Link className="ms-link" href="/events/majsoul#register">
              去报名参赛 →
            </Link>
          </p>
        )}
      </section>

      <p className="profile-links">
        <Link href="/my">我的投稿</Link>
        <Link href="/submit">写新投稿</Link>
        <Link href="/events/majsoul">雀魂活动</Link>
      </p>
    </div>
  );
}
