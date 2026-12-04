"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/events/majsoul", label: "总览" },
  { href: "/events/majsoul/leaderboard", label: "积分榜" },
  { href: "/events/majsoul/register", label: "报名参赛" },
  { href: "/events/majsoul/highlights", label: "名场面与提报" },
  { href: "/events/majsoul/wwyd", label: "文文何切" },
  { href: "/events/majsoul/discuss", label: "赛事茶馆" },
] as const;

export default function MajsoulSubNav() {
  const pathname = usePathname() ?? "";

  return (
    <nav className="ms-subnav" aria-label="文文杯子页面导航">
      {TABS.map((tab) => {
        const active =
          tab.href === "/events/majsoul"
            ? pathname === "/events/majsoul"
            : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            prefetch={true}
            className={active ? "ms-subnav-link is-active" : "ms-subnav-link"}
            aria-current={active ? "page" : undefined}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
