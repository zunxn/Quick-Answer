"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { currentUser, getUserId, hashPassword, setUserCookie, verifyPassword } from "@/lib/user";

const NAME = /^[a-zA-Z0-9_가-힣]{3,20}$/;
type Result = { error: string; username?: string } | void;

function readForm(form: FormData) {
  return {
    username: String(form.get("username") ?? "").trim(),
    password: String(form.get("password") ?? ""),
    next: safeNext(String(form.get("next") ?? "/")),
  };
}
const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") ? n : "/");

// 로그인 전 이 브라우저에서 푼 기록을 계정으로 옮긴다.
async function mergeAnonymous(fromId: string | null, toId: string) {
  if (!fromId || fromId === toId) return;
  await sql.begin(async (tx) => {
    const [from] = await tx`select username from users where id = ${fromId}`;
    if (!from || from.username) return; // 다른 계정이면 건드리지 않음
    await tx`update attempts set user_id = ${toId} where user_id = ${fromId}`;
    await tx`update books set created_by = ${toId} where created_by = ${fromId}`;
    await tx`update feedback set user_id = ${toId} where user_id = ${fromId}`;
    await tx`update ai_calls set user_id = ${toId} where user_id = ${fromId}`;
    await tx`update reports set user_id = ${toId} where user_id = ${fromId}`;
    await tx`insert into marks (user_id, question_id, created_at)
             select ${toId}, question_id, created_at from marks where user_id = ${fromId}
             on conflict do nothing`;
    await tx`insert into exam_scopes (user_id, event_id, section_id)
             select ${toId}, event_id, section_id from exam_scopes where user_id = ${fromId} on conflict do nothing`;
    await tx`update posts set user_id = ${toId} where user_id = ${fromId}`;
    await tx`delete from users where id = ${fromId}`;
  });
}

export async function signupAction(_prev: Result, form: FormData): Promise<Result> {
  const { username, password, next } = readForm(form);
  if (!NAME.test(username)) return { error: "아이디는 3~20자의 한글·영문·숫자·밑줄(_)만 쓸 수 있어요.", username };
  if (password.length < 6 || password.length > 100) return { error: "비밀번호는 6자 이상으로 정해 주세요.", username };
  if (password !== String(form.get("password2") ?? "")) return { error: "비밀번호 확인이 일치하지 않아요.", username };
  const [taken] = await sql`select 1 from users where lower(username) = lower(${username})`;
  if (taken) return { error: "이미 쓰고 있는 아이디예요.", username };

  const hash = await hashPassword(password);
  const current = await getUserId();
  const [me] = current ? await sql`select id, username from users where id = ${current}` : [];
  try {
    if (me && !me.username) {
      // 지금까지의 익명 기록을 그대로 새 계정으로
      await sql`update users set username = ${username}, password_hash = ${hash} where id = ${me.id}`;
    } else {
      const [u] = await sql`insert into users (username, password_hash) values (${username}, ${hash}) returning id`;
      await setUserCookie(u.id);
    }
  } catch {
    return { error: "이미 쓰고 있는 아이디예요.", username };
  }
  revalidatePath("/", "layout");
  redirect(next);
}

export async function loginAction(_prev: Result, form: FormData): Promise<Result> {
  const { username, password, next } = readForm(form);
  if (!username || !password) return { error: "아이디와 비밀번호를 입력해 주세요.", username };
  const [{ n }] = await sql`
    select count(*)::int as n from login_attempts
    where lower(username) = lower(${username}) and created_at > now() - interval '15 minutes'`;
  if (n >= 10) return { error: "로그인 시도가 너무 많아요. 15분 뒤에 다시 해 주세요.", username };

  const [user] = await sql<{ id: string; password_hash: string | null }[]>`
    select id, password_hash from users where lower(username) = lower(${username})`;
  if (!(await verifyPassword(password, user?.password_hash ?? null))) {
    await sql`insert into login_attempts (username) values (${username})`;
    return { error: "아이디 또는 비밀번호가 맞지 않아요.", username };
  }
  await sql`delete from login_attempts where lower(username) = lower(${username})`;
  await mergeAnonymous(await getUserId(), user.id);
  await setUserCookie(user.id);
  revalidatePath("/", "layout");
  redirect(next);
}

export async function logoutAction() {
  (await cookies()).delete("uid");
  revalidatePath("/", "layout");
  redirect("/");
}

// 비밀번호 바꾸기 (임시 비밀번호를 받은 뒤 등)
export async function changePasswordAction(_prev: { error?: string; ok?: boolean } | undefined, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const me = await currentUser();
  if (!me?.username) return { error: "로그인해 주세요." };
  const cur = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (next.length < 6 || next.length > 100) return { error: "새 비밀번호는 6자 이상으로 정해 주세요." };
  if (next !== String(form.get("next2") ?? "")) return { error: "새 비밀번호 확인이 일치하지 않아요." };
  const [u] = await sql<{ password_hash: string | null }[]>`select password_hash from users where id = ${me.id}`;
  if (!(await verifyPassword(cur, u?.password_hash ?? null))) return { error: "지금 비밀번호가 맞지 않아요." };
  await sql`update users set password_hash = ${await hashPassword(next)} where id = ${me.id}`;
  return { ok: true };
}
