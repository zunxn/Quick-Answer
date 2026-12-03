import { sql } from "./db";

// 문항별 "가장 최근 판정" (사용자 기준)
export type Latest = {
  question_id: number;
  is_correct: boolean;
  at: Date;
  label: string;
  section_id: number;
  section: string;
  grp: string;
  book_id: number;
  title: string;
  ref: string;
  cleared: boolean; // 이 판정 이후 '복습 완료'를 눌렀는지
};

export async function latestResults(userId: string): Promise<Latest[]> {
  return sql<Latest[]>`
    select t.question_id, t.is_correct, t.at, q.label, s.id as section_id, s.name as section, s.grp,
           b.id as book_id, b.title, q.ref,
           exists(select 1 from review_clears rc where rc.user_id = ${userId} and rc.question_id = t.question_id and rc.cleared_at >= t.at) as cleared
    from (
      select distinct on (i.question_id) i.question_id, i.is_correct, a.created_at as at
      from attempt_items i join attempts a on a.id = i.attempt_id
      where a.user_id = ${userId} and i.is_correct is not null
      order by i.question_id, a.id desc
    ) t
    join questions q on q.id = t.question_id
    join sections s on s.id = q.section_id
    join books b on b.id = s.book_id
    order by b.title, s.ord, q.ord`;
}

// 복습 시점: 틀리고 1일·3일·7일이 지난 문제 (다시 맞히면 목록에서 빠짐)
export const REVIEW_STEPS = [1, 3, 7];
export function reviewStage(at: Date, now = new Date()): { days: number; due: boolean; next: number | null } {
  const days = Math.floor((now.getTime() - at.getTime()) / 86400000);
  const due = days >= REVIEW_STEPS[0];
  const next = REVIEW_STEPS.find((d) => d > days) ?? null;
  return { days, due, next };
}

export async function dueCount(userId: string): Promise<number> {
  const [{ n }] = await sql`
    select count(*)::int as n from (
      select distinct on (i.question_id) i.question_id, i.is_correct, a.created_at
      from attempt_items i join attempts a on a.id = i.attempt_id
      where a.user_id = ${userId} and i.is_correct is not null
      order by i.question_id, a.id desc
    ) t where not t.is_correct and t.created_at < now() - interval '1 day'
      and not exists(select 1 from review_clears rc where rc.user_id = ${userId} and rc.question_id = t.question_id and rc.cleared_at >= t.created_at)`;
  return n;
}

// 연속 학습일 (한국 시간 기준)
export async function streak(userId: string): Promise<{ days: number; total: number }> {
  const rows = await sql<{ d: string }[]>`
    select distinct to_char(created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') as d
    from attempts where user_id = ${userId} order by d desc limit 400`;
  const set = new Set(rows.map((r) => r.d));
  const fmt = (t: Date) => new Date(t.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  let day = new Date();
  if (!set.has(fmt(day))) day = new Date(day.getTime() - 86400000); // 오늘 아직 안 풀었으면 어제부터
  let n = 0;
  while (set.has(fmt(day))) {
    n++;
    day = new Date(day.getTime() - 86400000);
  }
  return { days: n, total: rows.length };
}
