"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CATEGORIES } from "@/lib/categories";

const NAV = [
  { href: "/", label: "头版", match: "/" },
  ...CATEGORIES.map((category) => ({
    href: `/sections/${category.slug}`,
    label: category.name,
    match: `/sections/${category.slug}`,
  })),
  { href: "/events/majsoul", label: "活动", match: "/events" },
];

export default function SectionNav() {
  const pathname = usePathname() ?? "";

  return (
    <nav className="sectionnav" aria-label="栏目">
      {NAV.map((item) => {
        const active = item.match === "/" ? pathname === "/" : pathname.startsWith(item.match);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={active ? "is-active" : undefined}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
