import Link from "next/link";
import { sql } from "@/lib/db";
import { getUserId } from "@/lib/user";
import { dday } from "@/lib/board";
import { scopeStats, upcomingExams } from "@/lib/exam";
import ScopePicker from "./ScopePicker";

export const metadata = { title: "시험 대비 — 빠른답지" };

export default async function ExamPage({ searchParams }: { searchParams: Promise<{ e?: string; edit?: string }> }) {
  const sp = await searchParams;
  const exams = await upcomingExams();
  if (exams.length === 0)
    return (
      <>
        <h1>시험 대비</h1>
        <p className="empty">아직 등록된 시험 일정이 없어요. 관리자가 시험·수행평가 일정을 올리면 여기서 범위를 정해 대비할 수 있어요.</p>
      </>
    );
  const ev = exams.find((x) => String(x.id) === sp.e) ?? exams.find((x) => x.kind === "시험") ?? exams[0];
  const userId = await getUserId();
  const stats = userId ? await scopeStats(userId, ev.id) : [];
  const editing = sp.edit === "1" || stats.length === 0;

  const books = editing
    ? await sql<{ book_id: number; title: string; subject: string; category: string; section_id: number; grp: string; name: string }[]>`
        select b.id as book_id, b.title, b.subject, b.category, s.id as section_id, s.grp, s.name
        from books b join sections s on s.book_id = b.id
        where b.status = 'approved' or b.created_by = ${userId}
        order by b.category, b.title, s.ord`
    : [];

  const total = stats.reduce((n, s) => n + s.total, 0);
  const solved = stats.reduce((n, s) => n + s.solved, 0);
  const correct = stats.reduce((n, s) => n + s.correct, 0);
  const wrong = stats.reduce((n, s) => n + s.wrong, 0);
  const marked = stats.reduce((n, s) => n + s.marked, 0);
  const left = total - solved + wrong;
  const perDay = Math.ceil(left / Math.max(1, ev.days));
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

  return (
    <>
      <h1>시험 대비</h1>
      <nav className="tabs">
        {exams.map((x) => (
          <Link key={x.id} href={`/exam?e=${x.id}`} className={x.id === ev.id ? "on" : ""}>{dday(x.d)} {x.title}</Link>
        ))}
      </nav>

      {editing ? (
        <ScopePicker
          eventId={ev.id}
          title={ev.title}
          initial={stats.map((s) => s.section_id)}
          books={books}
        />
      ) : (
        <>
          <div className="banner exam">
            <div>
              <strong className="big-dday">{dday(ev.d)}</strong> <b>{ev.title}</b>
              <p className="muted small">범위 {stats.length}개 단원 · {total}문항</p>
            </div>
            <Link className="btn ghost" href={`/exam?e=${ev.id}&edit=1`}>범위 수정</Link>
          </div>
          <div className="stats">
            <div><b>{pct(solved, total)}%</b>범위 진행률<span className="muted small"> ({solved}/{total})</span></div>
            <div><b>{pct(correct, solved)}%</b>정답률</div>
            <div><b>{wrong}</b>범위 오답</div>
            <div><b>{left > 0 ? perDay : 0}</b>하루 목표(문항)</div>
          </div>
          <p className="muted small">
            남은 문항(안 푼 문제 + 오답) {left}개를 시험까지 {Math.max(1, ev.days)}일에 나누면 하루 {left > 0 ? perDay : 0}문항이에요.
            {marked > 0 && ` ☆ 표시한 문제도 ${marked}개 있어요 — 내 학습에서 해설과 함께 확인하세요.`}
          </p>

          {wrong > 0 && (
            <>
              <h2>범위 오답 다시 풀기</h2>
              <ul className="list">
                {stats.filter((s) => s.wrong > 0).map((s) => (
                  <li key={s.section_id} className="card sec">
                    <div><strong>{s.title} — {[s.grp, s.name].filter(Boolean).join(" · ")}</strong><span className="muted">오답 {s.wrong}개</span></div>
                    <Link className="btn primary" href={`/grade/${s.section_id}?retry=1`}>다시 풀기</Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2>범위 단원별 현황</h2>
          <div className="bars">
            {stats.map((s, i) => {
              const done = pct(s.solved, s.total);
              return (
                <div key={s.section_id}>
                {(i === 0 || stats[i - 1].title !== s.title) && <div className="muted small scopegrp">{s.title}</div>}
                <Link href={`/grade/${s.section_id}`} className="barrow" title={`${s.title} · ${[s.grp, s.name].filter(Boolean).join(" · ")}`}>
                  <span className="barlabel">{s.name}</span>
                  <span className="bartrack" role="img" aria-label={`진행률 ${done}%`}>
                    <span className={`barfill ${done >= 100 ? "hi" : done >= 40 ? "mid" : "lo"}`} style={{ width: `${Math.max(done, 2)}%` }} />
                  </span>
                  <span className="barval">{done}% <span className="muted small">정답 {pct(s.correct, s.solved)}%</span></span>
                </Link>
                </div>
              );
            })}
          </div>
          <p className="muted small">막대는 범위 안에서 풀어 본 비율이에요. 누르면 그 단원 채점으로 가요.</p>
        </>
      )}
    </>
  );
}
