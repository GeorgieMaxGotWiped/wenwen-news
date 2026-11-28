import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { findUserById, type StoredUser } from "@/lib/users";

export const SESSION_COOKIE = "wenwen_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
const DEV_SECRET = "wenwen-dev-secret-not-for-production";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
};

function authSecret(): string | null {
  const fromEnv = process.env.AUTH_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (process.env.NODE_ENV !== "production") return DEV_SECRET;
  return null;
}

export function authConfigured(): boolean {
  return authSecret() !== null;
}

const b64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

export function createSessionToken(user: SessionUser): string | null {
  const secret = authSecret();
  if (!secret) return null;
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = b64url(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      iat: issuedAt,
      exp: issuedAt + SESSION_MAX_AGE,
    }),
  );
  const body = `${header}.${payload}`;
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function readSessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const secret = authSecret();
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = createHmac("sha256", secret).update(`${header}.${payload}`).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      email?: string;
      name?: string;
      exp?: number;
    };
    if (!data.sub || !data.email || !data.name) return null;
    if (typeof data.exp === "number" && data.exp * 1000 < Date.now()) return null;
    return { id: data.sub, email: data.email, name: data.name };
  } catch {
    return null;
  }
}

export async function setSessionCookie(user: SessionUser): Promise<boolean> {
  const token = createSessionToken(user);
  if (!token) return false;
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return true;
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", { maxAge: 0, path: "/" });
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return readSessionToken(store.get(SESSION_COOKIE)?.value);
}

function parseEmailList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  const list = [
    ...parseEmailList(process.env.ADMIN_EMAILS),
    ...parseEmailList(process.env.ADMIN_EMAILS_EXTRA),
  ];
  return list.includes(email.trim().toLowerCase());
}

export function getInviteCodes(): string[] {
  return (process.env.INVITE_CODE ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isInviteCodeRequired(): boolean {
  return getInviteCodes().length > 0;
}

const codeDigest = (value: string) =>
  createHash("sha256").update(value.trim().toLowerCase()).digest();

export function verifyInviteCode(input: string): boolean {
  const codes = getInviteCodes();
  if (codes.length === 0) return true;
  const normalized = input.trim();
  if (!normalized) return false;
  const actual = codeDigest(normalized);
  return codes.some((code) => timingSafeEqual(actual, codeDigest(code)));
}

export type SessionState =
  | { status: "guest" }
  | { status: "banned"; user: StoredUser }
  | { status: "active"; user: StoredUser };

export async function getSessionState(): Promise<SessionState> {
  const session = await getSessionUser();
  if (!session) return { status: "guest" };
  const record = await findUserById(session.id);
  if (!record) return { status: "guest" };
  if (record.bannedAt) return { status: "banned", user: record };
  return { status: "active", user: record };
}

export async function getActiveUser(): Promise<StoredUser | null> {
  const state = await getSessionState();
  return state.status === "active" ? state.user : null;
}

export function banMessage(user: Pick<StoredUser, "banReason">): string {
  return user.banReason
    ? `该账号已被限制使用：${user.banReason}`
    : "该账号已被限制使用，如有疑问请联系编辑部。";
}
