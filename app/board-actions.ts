"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { currentUser, isAdmin } from "@/lib/user";
import { EVENT_KINDS, isBoard } from "@/lib/board";

type Res = { error: string } | void;

// 글쓴이: 가입 회원 또는 관리자
async function author() {
  const admin = await isAdmin();
  const me = await currentUser();
  if (me?.username) {
    const [u] = await sql`select banned from users where id = ${me.id}`;
    if (u?.banned && !admin) return { error: "운영 규칙 위반으로 글쓰기가 제한된 계정이에요." } as const;
    return { userId: me.id, admin } as const;
  }
  if (admin) return { userId: null, admin } as const;
  return { error: "로그인한 회원만 글을 쓸 수 있어요." } as const;
}

async function tooMany(userId: string | null, table: "posts" | "comments", perHour: number) {
  if (!userId) return false;
  const [{ n }] = table === "posts"
    ? await sql`select count(*)::int as n from posts where user_id = ${userId} and created_at > now() - interval '1 hour'`
    : await sql`select count(*)::int as n from comments where user_id = ${userId} and created_at > now() - interval '1 hour'`;
  return n >= perHour;
}

export async function writePostAction(_prev: Res, form: FormData): Promise<Res> {
  const a = await author();
  if ("error" in a) return { error: a.error ?? "" };
  const board = String(form.get("board"));
  const title = String(form.get("title") ?? "").trim().slice(0, 80);
  const body = String(form.get("body") ?? "").trim().slice(0, 5000);
  const notice = a.admin && form.get("notice") === "on";
  if (!isBoard(board) && !notice) return { error: "말머리를 골라 주세요." };
  if (!title || !body) return { error: "제목과 내용을 입력해 주세요." };
  if (await tooMany(a.userId, "posts", 10)) return { error: "잠시 후에 다시 써 주세요. (1시간에 10개까지)" };
  const files = form.getAll("image").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > 4) return { error: "사진은 4장까지 올릴 수 있어요." };
  const images: { mime: string; data: Buffer }[] = [];
  for (const f of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return { error: "사진(JPG·PNG)만 올릴 수 있어요." };
    if (f.size > 1_200_000) return { error: "사진 용량이 너무 커요." };
    images.push({ mime: f.type, data: Buffer.from(await f.arrayBuffer()) });
  }
  const p = await sql.begin(async (tx) => {
    const [row] = await tx`
      insert into posts (user_id, by_admin, board, title, body, is_notice)
      values (${a.userId}, ${a.admin && !a.userId ? true : a.admin && notice}, ${isBoard(board) ? board : "free"}, ${title}, ${body}, ${notice})
      returning id`;
    for (const im of images) await tx`insert into post_images (post_id, mime, data) values (${row.id}, ${im.mime}, ${im.data})`;
    return row;
  });
  revalidatePath("/board");
  redirect(`/board/${p.id}`);
}

export async function commentAction(postId: number, body: string): Promise<{ error?: string }> {
  const a = await author();
  if ("error" in a) return { error: a.error ?? "" };
  const text = String(body ?? "").trim().slice(0, 1000);
  if (!text) return { error: "댓글을 입력해 주세요." };
  if (await tooMany(a.userId, "comments", 60)) return { error: "잠시 후에 다시 써 주세요." };
  const [p] = await sql`select 1 from posts where id = ${postId} and not deleted`;
  if (!p) return { error: "삭제된 글이에요." };
  await sql.begin(async (tx) => {
    await tx`insert into comments (post_id, user_id, by_admin, body) values (${postId}, ${a.userId}, ${a.admin && !a.userId}, ${text})`;
    await tx`update posts set comment_count = comment_count + 1 where id = ${postId}`;
  });
  revalidatePath(`/board/${postId}`);
  return {};
}

export async function likeAction(postId: number): Promise<{ likes?: number; error?: string }> {
  const me = await currentUser();
  if (!me?.username) return { error: "로그인하면 추천할 수 있어요." };
  const likes = await sql.begin(async (tx) => {
    const r = await tx`insert into post_likes (post_id, user_id) values (${postId}, ${me.id}) on conflict do nothing returning post_id`;
    if (r.length) await tx`update posts set likes = likes + 1 where id = ${postId}`;
    const [p] = await tx`select likes from posts where id = ${postId}`;
    return p?.likes ?? 0;
  });
  return { likes };
}

// 본인 또는 관리자만 삭제
export async function deletePostAction(postId: number): Promise<{ ok: boolean }> {
  const admin = await isAdmin();
  const me = await currentUser();
  const r = admin
    ? await sql`update posts set deleted = true where id = ${postId} returning id`
    : await sql`update posts set deleted = true where id = ${postId} and user_id = ${me?.id ?? null} returning id`;
  revalidatePath("/board");
  return { ok: r.length > 0 };
}

export async function deleteCommentAction(commentId: number): Promise<{ ok: boolean }> {
  const admin = await isAdmin();
  const me = await currentUser();
  const r = admin
    ? await sql`update comments set deleted = true where id = ${commentId} and not deleted returning post_id`
    : await sql`update comments set deleted = true where id = ${commentId} and not deleted and user_id = ${me?.id ?? null} returning post_id`;
  if (r.length) await sql`update posts set comment_count = greatest(comment_count - 1, 0) where id = ${r[0].post_id}`;
  return { ok: r.length > 0 };
}

export async function reportPostAction(target: { postId?: number; commentId?: number }, reason: string): Promise<{ message: string }> {
  const me = await currentUser();
  if (!me?.username) return { message: "로그인하면 신고할 수 있어요." };
  await sql`insert into post_reports (post_id, comment_id, user_id, reason)
            values (${target.postId ?? null}, ${target.commentId ?? null}, ${me.id}, ${String(reason ?? "").slice(0, 300)})`;
  return { message: "신고가 접수됐어요. 관리자가 확인할게요." };
}

// ── 관리자: 학사 일정, 신고 처리, 이용 제한 ──
export async function addEventAction(form: FormData) {
  if (!(await isAdmin())) throw new Error("권한이 없습니다.");
  const title = String(form.get("title") ?? "").trim().slice(0, 80);
  const date = String(form.get("date") ?? "");
  const kind = String(form.get("kind"));
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  await sql`insert into events (title, kind, on_date, note)
            values (${title}, ${(EVENT_KINDS as readonly string[]).includes(kind) ? kind : "기타"}, ${date}, ${String(form.get("note") ?? "").slice(0, 200)})`;
  revalidatePath("/", "layout");
}

export async function deleteEventAction(form: FormData) {
  if (!(await isAdmin())) throw new Error("권한이 없습니다.");
  await sql`delete from events where id = ${Number(form.get("id"))}`;
  revalidatePath("/", "layout");
}

export async function resolvePostReportAction(form: FormData) {
  if (!(await isAdmin())) throw new Error("권한이 없습니다.");
  await sql`update post_reports set status = 'resolved' where id = ${Number(form.get("id"))}`;
  revalidatePath("/admin");
}

export async function banUserAction(form: FormData) {
  if (!(await isAdmin())) throw new Error("권한이 없습니다.");
  const name = String(form.get("username") ?? "").trim();
  const on = form.get("on") === "1";
  await sql`update users set banned = ${on} where lower(username) = lower(${name})`;
  revalidatePath("/admin");
}
