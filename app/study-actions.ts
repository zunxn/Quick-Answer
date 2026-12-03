"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { displayAnswer } from "@/lib/normalize";
import { ensureUserId, getUserId } from "@/lib/user";
import { REPORT_KINDS } from "@/lib/reports";

// 애매한 문제 표시 (맞았더라도 나중에 해설로 확인할 문제)
export async function markAction(questionId: number, on: boolean): Promise<{ ok: boolean }> {
  if (!Number.isInteger(questionId)) return { ok: false };
  const userId = await ensureUserId();
  if (on) {
    const [q] = await sql`select 1 from questions where id = ${questionId}`;
    if (!q) return { ok: false };
    await sql`insert into marks (user_id, question_id) values (${userId}, ${questionId}) on conflict do nothing`;
  } else {
    await sql`delete from marks where user_id = ${userId} and question_id = ${questionId}`;
  }
  revalidatePath("/me");
  return { ok: true };
}

// 표시해 둔 문제의 정답 확인 (서술형은 채점 포인트)
export async function revealMarkedAction(questionId: number): Promise<{ answer?: string; points?: string[] }> {
  const userId = await getUserId();
  if (!userId || !Number.isInteger(questionId)) return {};
  const [q] = await sql<{ kind: string; answer: string; points: string }[]>`
    select q.kind, q.answer, q.points from marks m join questions q on q.id = m.question_id
    where m.user_id = ${userId} and m.question_id = ${questionId}`;
  if (!q) return {};
  if (q.kind === "essay") {
    try {
      return { points: JSON.parse(q.points || "[]") };
    } catch {
      return { points: [] };
    }
  }
  return { answer: displayAnswer(q.answer) };
}


// 정답 오류 신고
export async function reportAction(questionId: number, kind: string, body: string): Promise<{ ok: boolean; message: string }> {
  if (!Number.isInteger(questionId) || !(kind in REPORT_KINDS)) return { ok: false, message: "잘못된 요청입니다." };
  const userId = await ensureUserId();
  const [{ n }] = await sql`select count(*)::int as n from reports where user_id = ${userId} and created_at > now() - interval '1 day'`;
  if (n >= 20) return { ok: false, message: "오늘은 신고를 너무 많이 보냈어요. 내일 다시 보내 주세요." };
  const [q] = await sql`select 1 from questions where id = ${questionId}`;
  if (!q) return { ok: false, message: "문항을 찾을 수 없습니다." };
  await sql`insert into reports (question_id, user_id, kind, body) values (${questionId}, ${userId}, ${kind}, ${String(body ?? "").trim().slice(0, 500)})`;
  return { ok: true, message: "신고가 접수됐어요. 확인 후 고칠게요. 고마워요!" };
}

// 복습 완료: 지금 복습 목록에 있는 문제를 목록에서 뺀다 (sectionId 없으면 전부)
export async function clearReviewAction(sectionId?: number): Promise<{ cleared: number }> {
  const userId = await getUserId();
  if (!userId) return { cleared: 0 };
  const sec = Number.isInteger(sectionId) ? sectionId! : null;
  const rows = await sql`
    insert into review_clears (user_id, question_id, cleared_at)
    select ${userId}, t.question_id, now() from (
      select distinct on (i.question_id) i.question_id, i.is_correct, a.created_at
      from attempt_items i join attempts a on a.id = i.attempt_id
      where a.user_id = ${userId} and i.is_correct is not null
      order by i.question_id, a.id desc
    ) t join questions q on q.id = t.question_id
    where not t.is_correct and t.created_at < now() - interval '1 day' and (${sec}::int is null or q.section_id = ${sec}::int)
    on conflict (user_id, question_id) do update set cleared_at = now()
    returning question_id`;
  revalidatePath("/", "layout");
  return { cleared: rows.length };
}
