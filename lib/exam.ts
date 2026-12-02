import { sql } from "./db";

export type ExamEvent = { id: number; title: string; kind: string; d: string; days: number };

export async function upcomingExams(): Promise<ExamEvent[]> {
  return sql<ExamEvent[]>`
    select id, title, kind, to_char(on_date, 'YYYY-MM-DD') as d,
           (on_date - (now() at time zone 'Asia/Seoul')::date)::int as days
    from events where kind in ('시험', '수행평가') and on_date >= (now() at time zone 'Asia/Seoul')::date
    order by on_date, id limit 10`;
}

// 범위 단원별: 문항 수, 푼 문항, 맞힌 문항, 현재 오답(가장 최근 결과 기준)
export async function scopeStats(userId: string, eventId: number) {
  return sql<{ section_id: number; title: string; grp: string; name: string; total: number; solved: number; correct: number; wrong: number; marked: number }[]>`
    select s.id as section_id, b.title, s.grp, s.name,
      (select count(*)::int from questions q where q.section_id = s.id) as total,
      coalesce(l.solved, 0) as solved, coalesce(l.correct, 0) as correct, coalesce(l.wrong, 0) as wrong,
      (select count(*)::int from marks m join questions q on q.id = m.question_id where m.user_id = ${userId} and q.section_id = s.id) as marked
    from exam_scopes e
    join sections s on s.id = e.section_id
    join books b on b.id = s.book_id
    left join lateral (
      select count(*)::int as solved, count(*) filter (where t.is_correct)::int as correct, count(*) filter (where not t.is_correct)::int as wrong
      from (
        select distinct on (i.question_id) i.is_correct
        from attempt_items i join attempts a on a.id = i.attempt_id
        where a.user_id = ${userId} and a.section_id = s.id and i.is_correct is not null
        order by i.question_id, a.id desc
      ) t
    ) l on true
    where e.user_id = ${userId} and e.event_id = ${eventId}
    order by b.title, s.ord`;
}
