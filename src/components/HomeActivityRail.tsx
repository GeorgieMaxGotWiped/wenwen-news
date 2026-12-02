"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type HotPost = {
  slug: string;
  title: string;
  categoryName: string;
  reactionCount: number;
  commentCount: number;
};

type RecentComment = {
  id: string;
  postSlug: string;
  postTitle: string;
  href?: string;
  authorName: string;
  excerpt: string;
  createdAt: string;
};

type ActivityPayload = {
  hotPosts: HotPost[];
  recentComments: RecentComment[];
};

export default function HomeActivityRail() {
  const [data, setData] = useState<ActivityPayload | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/activity", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: ActivityPayload | null) => {
        if (active && payload) setData(payload);
      })
      .catch(() => {
        if (active) setData({ hotPosts: [], recentComments: [] });
      });
    return () => {
      active = false;
    };
  }, []);

  if (!data) {
    return (
      <section>
        <h2 className="kicker">最近讨论</h2>
        <p className="rail-note">正在看看大家聊什么…</p>
      </section>
    );
  }

  return (
    <>
      {data.hotPosts.length > 0 ? (
        <section>
          <h2 className="kicker">大家在看</h2>
          <ul className="rail-activity-list">
            {data.hotPosts.map((post) => (
              <li className="rail-activity-item" key={post.slug}>
                <Link className="rail-activity-title" href={`/posts/${post.slug}`}>
                  {post.title}
                </Link>
                <span className="rail-activity-meta">
                  {post.categoryName} · {post.reactionCount} 表态 · {post.commentCount} 评论
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="kicker">最近讨论</h2>
        {data.recentComments.length === 0 ? (
          <p className="rail-note">暂无新讨论，去文章底下聊聊吧。</p>
        ) : (
          <ul className="rail-activity-list">
            {data.recentComments.map((item) => (
              <li className="rail-activity-item" key={item.id}>
                <Link
                  className="rail-activity-link"
                  href={item.href ?? `/posts/${item.postSlug}#comment-${item.id}`}
                >
                  <span className="rail-activity-excerpt">
                    <strong>{item.authorName}</strong>：{item.excerpt}
                  </span>
                  <span className="rail-activity-meta">在《{item.postTitle}》</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
