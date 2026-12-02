import { sql } from "@/lib/db";
import { dday } from "@/lib/board";

// 다가오는 학사 일정 (관리자가 등록)
export default async function Schedule({ days = 30, compact = false }: { days?: number; compact?: boolean }) {
  const rows = await sql<{ id: number; title: string; kind: string; d: string; note: string }[]>`
    select id, title, kind, to_char(on_date, 'YYYY-MM-DD') as d, note from events
    where on_date >= (now() at time zone 'Asia/Seoul')::date
      and on_date <= (now() at time zone 'Asia/Seoul')::date + ${days}::int
    order by on_date, id limit 8`;
  if (rows.length === 0) return null;
  return (
    <div className={`schedule ${compact ? "compact" : ""}`}>
      <strong>📅 다가오는 일정</strong>
      <ul>
        {rows.map((e) => (
          <li key={e.id}>
            <span className={`dday ${dday(e.d) === "D-DAY" ? "today" : ""}`}>{dday(e.d)}</span>
            <span className={`kind k-${e.kind}`}>{e.kind}</span>
            <span className="etitle">{e.title}</span>
            <span className="muted small">{e.d.slice(5).replace("-", "/")}{e.note && ` · ${e.note}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
