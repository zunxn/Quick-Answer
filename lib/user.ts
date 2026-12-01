import { cookies } from "next/headers";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "./db";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const UUID = /^[0-9a-f-]{36}$/;
const COOKIE = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 400,
  path: "/",
};

// 브라우저 쿠키로 사용자를 구분한다. 로그인하지 않아도 쓸 수 있고, 로그인하면 같은 계정 id가 쿠키에 들어간다.
export async function getUserId(): Promise<string | null> {
  const v = (await cookies()).get("uid")?.value;
  return v && UUID.test(v) ? v : null;
}

export async function setUserCookie(id: string) {
  (await cookies()).set("uid", id, COOKIE);
}

// 서버 액션 안에서만 호출 (쿠키를 쓰기 때문)
export async function ensureUserId(): Promise<string> {
  const existing = await getUserId();
  if (existing) {
    const [row] = await sql`select id from users where id = ${existing}`;
    if (row) return existing;
  }
  const [u] = await sql`insert into users default values returning id`;
  await setUserCookie(u.id);
  return u.id;
}

export async function currentUser(): Promise<{ id: string; username: string | null } | null> {
  const id = await getUserId();
  if (!id) return null;
  const [row] = await sql<{ id: string; username: string | null }[]>`select id, username from users where id = ${id}`;
  return row ?? null;
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 32);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  const [kind, salt, hash] = (stored ?? "").split("$");
  if (kind !== "scrypt" || !salt || !hash) {
    await scrypt(pw, randomBytes(16), 32); // 없는 아이디도 같은 시간 걸리게
    return false;
  }
  const expected = Buffer.from(hash, "base64");
  const got = await scrypt(pw, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(got, expected);
}

// 환경 변수에 실수로 들어간 앞뒤 공백·줄바꿈은 무시한다
export const adminPassword = () => (process.env.ADMIN_PASSWORD ?? "").trim() || null;

export function adminToken(): string | null {
  const pw = adminPassword();
  if (!pw) return null;
  return createHash("sha256").update("qa-admin:" + pw).digest("hex");
}

export async function isAdmin(): Promise<boolean> {
  const token = adminToken();
  const v = (await cookies()).get("admin")?.value;
  if (!token || !v || v.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(v), Buffer.from(token));
}
