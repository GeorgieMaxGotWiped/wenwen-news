import type { Metadata } from "next";
import CommentSection from "@/components/CommentSection";

export const metadata: Metadata = {
  title: "赛事茶馆 · 文文杯雀魂校园赛",
};

export const dynamic = "force-dynamic";

export default function MajsoulDiscussPage() {
  return (
    <div className="ms-subpage">
      <div className="ms-section-head">
        <div>
          <h2 className="kicker">赛事茶馆 · 约桌与复盘</h2>
          <p className="ms-section-desc">
            凑缺角、分享牌谱链接、赛后复盘讨论或反馈建议，都可以在这里留言。
          </p>
        </div>
      </div>
      <CommentSection slug="event-majsoul" loginNext="/events/majsoul/discuss" />
    </div>
  );
}
