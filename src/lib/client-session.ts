"use client";

export type ClientSessionInfo = {
  name: string;
  email: string;
  isAdmin: boolean;
  avatar: string | null;
};

let cachedSession: { user: ClientSessionInfo | null; at: number } | null = null;
let inflight: Promise<ClientSessionInfo | null> | null = null;

export function invalidateClientSession(): void {
  cachedSession = null;
}

export async function fetchClientSession(force = false): Promise<ClientSessionInfo | null> {
  if (!force && cachedSession && Date.now() - cachedSession.at < 5000) {
    return cachedSession.user;
  }
  if (!force && inflight) {
    return inflight;
  }

  inflight = fetch("/api/session", { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : { user: null }))
    .then((data: { user?: ClientSessionInfo | null }) => {
      const user = data.user ?? null;
      cachedSession = { user, at: Date.now() };
      return user;
    })
    .catch(() => cachedSession?.user ?? null)
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
