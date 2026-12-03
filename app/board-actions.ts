"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import { sql } from "@/lib/db";
import { currentUser, ensureUserId, isAdmin } from "@/lib/user";
import { EVENT_KINDS, isBoard } from "@/lib/board";
import { gateProgress, gateText } from "@/lib/gate";

type Res = { error: string } | void;

// 접속 주소는 원래 값을 저장하지 않고 되돌릴 수 없는 해시로만 (도배 방지·차단용)
async function ipHash(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "").split(",")[0].trim() || "unknown";
  return createHash("sha256").update(`qa-ip:${process.env.ADMIN_PASSWORD ?? ""}:${ip}`).digest("hex").slice(0, 16);
}

// 글쓴이: 회원이면 아이디, 비회원이면 닉네임 (브라우저 쿠키로 본인 글 구분)
async function author(nickname?: string) {
  const admin = await isAdmin();
  const ip = await ipHash();
  const me = await currentUser();
  const userId = me?.id ?? (await ensureUserId());
  if (!admin) {
    const [u] = await sql`select banned from users where id = ${userId}`;
    const [b] = await sql`select 1 from banned_ips where ip_hash = ${ip}`;
    if (u?.banned || b) return { error: "운영 규칙 위반으로 글쓰기가 제한됐어요." } as const;
    const g = await gateProgress(userId);
    if (!g.ok) return { error: `${gateText} (오늘 ${g.done}/2번 완료)` } as const;
  }
  const nick = String(nickname ?? "").replace(/\s+/g, " ").trim().slice(0, 12) || "익명";
  return { userId, admin, member: !!me?.username, nick: me?.username ? "" : nick, ip } as const;
}

async function tooMany(userId: string, ip: string, table: "posts" | "comments", perHour: number) {
  const [{ n }] = table === "posts"
    ? await sql`select count(*)::int as n from posts where (user_id = ${userId} or ip_hash = ${ip}) and created_at > now() - interval '1 hour'`
    : await sql`select count(*)::int as n from comments where (user_id = ${userId} or ip_hash = ${ip}) and created_at > now() - interval '1 hour'`;
  return n >= perHour;
}

export async function writePostAction(_prev: Res, form: FormData): Promise<Res> {
  const a = await author(String(form.get("nickname") ?? ""));
  if ("error" in a) return { error: a.error ?? "" };
  const board = String(form.get("board"));
  const title = String(form.get("title") ?? "").trim().slice(0, 80);
  const body = String(form.get("body") ?? "").trim().slice(0, 5000);
  const notice = a.admin && form.get("notice") === "on";
  if (!isBoard(board) && !notice) return { error: "말머리를 골라 주세요." };
  if (!title || !body) return { error: "제목과 내용을 입력해 주세요." };
  if (!a.admin && (await tooMany(a.userId, a.ip, "posts", 8))) return { error: "잠시 후에 다시 써 주세요. (1시간에 8개까지)" };
  const files = form.getAll("image").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > 4) return { error: "사진은 4장까지 올릴 수 있어요." };
  const images: { mime: string; data: Buffer }[] = [];
  for (const f of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return { error: "사진(JPG·PNG)만 올릴 수 있어요." };
    if (f.size > 1_200_000) return { error: "사진 용량이 너무 커요." };
    images.push({ mime: f.type, data: Buffer.from(await f.arrayBuffer()) });
  }
  // 관리자가 회원으로 로그인하지 않았으면 '관리자'로 표시
  const byAdmin = a.admin && (notice || !a.member);
  const p = await sql.begin(async (tx) => {
    const [row] = await tx`
      insert into posts (user_id, by_admin, board, title, body, is_notice, nickname, ip_hash)
      values (${a.userId}, ${byAdmin}, ${isBoard(board) ? board : "free"}, ${title}, ${body}, ${notice}, ${a.nick}, ${a.ip})
      returning id`;
    for (const im of images) await tx`insert into post_images (post_id, mime, data) values (${row.id}, ${im.mime}, ${im.data})`;
    return row;
  });
  revalidatePath("/board");
  redirect(`/board/${p.id}`);
}

export async function commentAction(postId: number, body: string, nickname?: string, parentId?: number): Promise<{ error?: string }> {
  const a = await author(nickname);
  if ("error" in a) return { error: a.error };
  const text = String(body ?? "").trim().slice(0, 1000);
  if (!text) return { error: "댓글을 입력해 주세요." };
  if (!a.admin && (await tooMany(a.userId, a.ip, "comments", 40))) return { error: "잠시 후에 다시 써 주세요." };
  const [p] = await sql`select 1 from posts where id = ${postId} and not deleted`;
  if (!p) return { error: "삭제된 글이에요." };
  // 답글은 한 단계만: 답글에 답글을 달면 원 댓글 아래로
  let parent: number | null = null;
  if (Number.isInteger(parentId)) {
    const [c] = await sql`select id, parent_id from comments where id = ${parentId!} and post_id = ${postId}`;
    if (!c) return { error: "원 댓글을 찾을 수 없어요." };
    parent = c.parent_id ?? c.id;
  }
  await sql.begin(async (tx) => {
    await tx`insert into comments (post_id, user_id, by_admin, body, nickname, ip_hash, parent_id)
             values (${postId}, ${a.userId}, ${a.admin && !a.member}, ${text}, ${a.nick}, ${a.ip}, ${parent})`;
    await tx`update posts set comment_count = comment_count + 1 where id = ${postId}`;
  });
  revalidatePath(`/board/${postId}`);
  return {};
}

export async function likeAction(postId: number): Promise<{ likes?: number; error?: string }> {
  const userId = (await currentUser())?.id ?? (await ensureUserId());
  const likes = await sql.begin(async (tx) => {
    const r = await tx`insert into post_likes (post_id, user_id) values (${postId}, ${userId}) on conflict do nothing returning post_id`;
    if (r.length) await tx`update posts set likes = likes + 1 where id = ${postId}`;
    const [p] = await tx`select likes from posts where id = ${postId}`;
    return p?.likes ?? 0;
  });
  return { likes };
}

// 본인(같은 브라우저) 또는 관리자만 삭제
export async function deletePostAction(postId: number): Promise<{ ok: boolean }> {
  const admin = await isAdmin();
  const me = (await currentUser())?.id ?? null;
  const r = admin
    ? await sql`update posts set deleted = true where id = ${postId} returning id`
    : await sql`update posts set deleted = true where id = ${postId} and user_id = ${me} returning id`;
  revalidatePath("/board");
  return { ok: r.length > 0 };
}

export async function deleteCommentAction(commentId: number): Promise<{ ok: boolean }> {
  const admin = await isAdmin();
  const me = (await currentUser())?.id ?? null;
  const r = admin
    ? await sql`update comments set deleted = true where id = ${commentId} and not deleted returning post_id`
    : await sql`update comments set deleted = true where id = ${commentId} and not deleted and user_id = ${me} returning post_id`;
  if (r.length) await sql`update posts set comment_count = greatest(comment_count - 1, 0) where id = ${r[0].post_id}`;
  return { ok: r.length > 0 };
}

export async function reportPostAction(target: { postId?: number; commentId?: number }, reason: string): Promise<{ message: string }> {
  const userId = (await currentUser())?.id ?? (await ensureUserId());
  await sql`insert into post_reports (post_id, comment_id, user_id, reason)
            values (${target.postId ?? null}, ${target.commentId ?? null}, ${userId}, ${String(reason ?? "").slice(0, 300)})`;
  return { message: "신고가 접수됐어요. 관리자가 확인할게요." };
}

// 관리자: 글·댓글 작성자 차단 (계정과 접속 주소 모두)
export async function banAuthorAction(target: { postId?: number; commentId?: number }): Promise<{ message: string }> {
  if (!(await isAdmin())) return { message: "권한이 없습니다." };
  const [row] = target.postId
    ? await sql`select user_id, ip_hash from posts where id = ${target.postId}`
    : await sql`select user_id, ip_hash from comments where id = ${target.commentId ?? 0}`;
  if (!row) return { message: "작성자를 찾을 수 없어요." };
  if (row.user_id) await sql`update users set banned = true where id = ${row.user_id}`;
  if (row.ip_hash) await sql`insert into banned_ips (ip_hash) values (${row.ip_hash}) on conflict do nothing`;
  return { message: "작성자를 차단했어요. (관리자 페이지에서 해제 가능)" };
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

export async function unbanAllIpsAction() {
  if (!(await isAdmin())) throw new Error("권한이 없습니다.");
  await sql`delete from banned_ips`;
  await sql`update users set banned = false where username is null`;
  revalidatePath("/admin");
}
