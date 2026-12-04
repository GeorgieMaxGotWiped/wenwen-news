"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import UserAvatar from "@/components/UserAvatar";
import { CATEGORIES } from "@/lib/categories";
import {
  fetchClientSession,
  invalidateClientSession,
  type ClientSessionInfo,
} from "@/lib/client-session";

const SECTION_LINKS = [
  { href: "/", label: "头版", match: "/" },
  ...CATEGORIES.map((category) => ({
    href: `/sections/${category.slug}`,
    label: category.name,
    match: `/sections/${category.slug}`,
  })),
  { href: "/events", label: "活动广场", match: "/events" },
];

export default function MobileMenu() {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [user, setUser] = useState<ClientSessionInfo | null>(null);

  const loadSession = useCallback((force = false) => {
    fetchClientSession(force)
      .then((next) => {
        setUser(next);
      })
      .catch(() => {
        // 保持已有会话状态
      });
  }, []);

  useEffect(() => {
    setMounted(true);
    loadSession(false);
  }, [loadSession]);

  useEffect(() => {
    setOpen(false);
    loadSession(false);
  }, [pathname, loadSession]);

  useEffect(() => {
    const refresh = () => {
      invalidateClientSession();
      loadSession(true);
    };
    window.addEventListener("account:refresh", refresh);
    return () => window.removeEventListener("account:refresh", refresh);
  }, [loadSession]);

  useEffect(() => {
    if (!open) return;
    loadSession(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, loadSession]);

  const logout = useCallback(async () => {
    invalidateClientSession();
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/";
  }, []);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <>
      <div className="mobile-header-actions">
        <Link className="mobile-icon-btn" href="/search" aria-label="搜索" title="搜索">
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M12 12l3.8 3.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </Link>
        <button
          type="button"
          className="mobile-icon-btn"
          aria-label="打开菜单"
          title="菜单"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path
              d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      {mounted && open
        ? createPortal(
            <div className="drawer-root" role="dialog" aria-modal="true" aria-label="导航菜单">
              <div className="drawer-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
              <aside className="drawer-panel">
                <div className="drawer-head">
                  <span className="drawer-title">
                    文文<span className="brand-dot">。</span>新闻
                  </span>
                  <button
                    type="button"
                    className="mobile-icon-btn"
                    aria-label="关闭菜单"
                    onClick={() => setOpen(false)}
                  >
                    <svg viewBox="0 0 18 18" aria-hidden="true">
                      <path
                        d="M4.2 4.2l9.6 9.6M13.8 4.2l-9.6 9.6"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>

                <div className="drawer-scroll">
                  {user ? (
                    <Link
                      className="drawer-account"
                      href="/profile"
                      onClick={() => setOpen(false)}
                    >
                      <UserAvatar name={user.name} avatar={user.avatar} size={34} />
                      <div className="drawer-account-meta">
                        <span className="drawer-account-name">{user.name}</span>
                        <span className="drawer-account-email">{user.email}</span>
                      </div>
                    </Link>
                  ) : (
                    <div className="drawer-auth">
                      <Link
                        className="btn btn-primary btn-sm"
                        href="/login"
                        onClick={() => setOpen(false)}
                      >
                        登录
                      </Link>
                      <Link
                        className="btn btn-ghost btn-sm"
                        href="/register"
                        onClick={() => setOpen(false)}
                      >
                        注册
                      </Link>
                    </div>
                  )}

                  <div className="drawer-group">
                    <div className="drawer-kicker">栏目</div>
                    <nav className="drawer-nav" aria-label="栏目">
                      {SECTION_LINKS.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={isActive(item.match) ? "drawer-link is-active" : "drawer-link"}
                          onClick={() => setOpen(false)}
                        >
                          {item.label}
                        </Link>
                      ))}
                    </nav>
                  </div>

                  <div className="drawer-group">
                    <div className="drawer-kicker">投稿与账号</div>
                    <nav className="drawer-nav" aria-label="投稿与账号">
                      <Link
                        href="/submit"
                        className={isActive("/submit") ? "drawer-link is-active" : "drawer-link"}
                        onClick={() => setOpen(false)}
                      >
                        投稿
                      </Link>
                      {user ? (
                        <>
                          <Link
                            href="/my"
                            className={isActive("/my") ? "drawer-link is-active" : "drawer-link"}
                            onClick={() => setOpen(false)}
                          >
                            我的投稿
                          </Link>
                          {user.isAdmin ? (
                            <>
                              <Link
                                href="/review"
                                className={
                                  isActive("/review") && pathname === "/review"
                                    ? "drawer-link is-active"
                                    : "drawer-link"
                                }
                                onClick={() => setOpen(false)}
                              >
                                审稿
                              </Link>
                              <Link
                                href="/review/events"
                                className={
                                  isActive("/review/events") ? "drawer-link is-active" : "drawer-link"
                                }
                                onClick={() => setOpen(false)}
                              >
                                活动上下架
                              </Link>
                              <Link
                                href="/review/majsoul"
                                className={
                                  isActive("/review/majsoul") ? "drawer-link is-active" : "drawer-link"
                                }
                                onClick={() => setOpen(false)}
                              >
                                雀魂活动管理
                              </Link>
                              <Link
                                href="/manage"
                                className={
                                  isActive("/manage") ? "drawer-link is-active" : "drawer-link"
                                }
                                onClick={() => setOpen(false)}
                              >
                                修改分区
                              </Link>
                            </>
                          ) : null}
                          <Link
                            href="/profile"
                            className={
                              isActive("/profile") ? "drawer-link is-active" : "drawer-link"
                            }
                            onClick={() => setOpen(false)}
                          >
                            个人资料
                          </Link>
                          <button type="button" className="drawer-logout" onClick={logout}>
                            退出登录
                          </button>
                        </>
                      ) : null}
                    </nav>
                  </div>

                  <div className="drawer-group">
                    <div className="drawer-kicker">站务</div>
                    <nav className="drawer-nav" aria-label="站务">
                      <Link
                        href="/search"
                        className={isActive("/search") ? "drawer-link is-active" : "drawer-link"}
                        onClick={() => setOpen(false)}
                      >
                        搜索
                      </Link>
                      <Link
                        href="/about"
                        className={isActive("/about") ? "drawer-link is-active" : "drawer-link"}
                        onClick={() => setOpen(false)}
                      >
                        关于本刊
                      </Link>
                      <a
                        href="/feed.xml"
                        className="drawer-link"
                        onClick={() => setOpen(false)}
                      >
                        RSS 订阅
                      </a>
                    </nav>
                  </div>
                </div>
              </aside>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
