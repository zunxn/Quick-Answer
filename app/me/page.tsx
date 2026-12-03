import Link from "next/link";
import { sql } from "@/lib/db";
import { currentUser } from "@/lib/user";
import { latestResults, reviewStage, streak, type Latest } from "@/lib/study";
import MarkedList from "./MarkedList";
import ClearReviewButton from "../ui/ClearReviewButton";

export const metadata = { title: "내 학습 — 빠른답지" };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export default async function MePage() {
  const me = await currentUser();
  const userId = me?.id ?? null;
  const latest = userId ? await latestResults(userId) : [];
  const st = userId ? await streak(userId) : { days: 0, total: 0 };
  const marked = userId
    ? await sql<{ question_id: number; label: string; kind: string; ref: string; section_id: number; section: string; grp: string; title: string; sol: boolean }[]>`
        select q.id as question_id, q.label, q.kind, q.ref, s.id as section_id, s.name as section, s.grp, b.title,
               exists(select 1 from solutions so where so.question_id = q.id) as sol
        from marks m join questions q on q.id = m.question_id join sections s on s.id = q.section_id join books b on b.id = s.book_id
        where m.user_id = ${userId} order by m.created_at desc limit 200`
    : [];

  const correct = latest.filter((l) => l.is_correct).length;
  const wrong = latest.filter((l) => !l.is_correct && !l.cleared);
  const now = new Date();
  const due = wrong.filter((w) => reviewStage(w.at, now).due);
  const fresh = wrong.filter((w) => !reviewStage(w.at, now).due);

  // 단원별 정답률
  const books = new Map<number, { title: string; sections: Map<number, { name: string; grp: string; ok: number; n: number }> }>();
  for (const l of latest) {
    const b = books.get(l.book_id) ?? { title: l.title, sections: new Map() };
    const s = b.sections.get(l.section_id) ?? { name: l.section, grp: l.grp, ok: 0, n: 0 };
    s.n++;
    if (l.is_correct) s.ok++;
    b.sections.set(l.section_id, s);
    books.set(l.book_id, b);
  }

  const bySection = (items: Latest[]) => {
    const m = new Map<number, { title: string; section: string; grp: string; items: Latest[] }>();
    for (const it of items) {
      const g = m.get(it.section_id) ?? { title: it.title, section: it.section, grp: it.grp, items: [] };
      g.items.push(it);
      m.set(it.section_id, g);
    }
    return [...m.entries()];
  };

  return (
    <>
      <h1>내 학습</h1>
      <p className="muted">
        {me?.username ? `${me.username}님의 기록이에요. 다른 기기에서도 이어집니다.` : <>지금은 이 브라우저에만 저장돼요. <Link href="/login?next=/me">로그인</Link>하면 다른 기기에서도 이어집니다.</>}
      </p>

      <div className="stats">
        <div><b>{latest.length}</b>푼 문항</div>
        <div><b>{pct(correct, latest.length)}%</b>정답률</div>
        <div><b>{st.days}일</b>연속 학습</div>
        <div><b>{due.length}</b>오늘 복습</div>
      </div>

      <div className="row between">
        <h2>오늘 복습할 문제</h2>
        {bySection(due).length > 1 && <ClearReviewButton label="모두 복습 완료" />}
      </div>
      <p className="muted small">틀리고 하루 이상 지난 문제예요. 1일·3일·7일 뒤에 다시 풀면 오래 기억에 남아요. 다시 맞히면 목록에서 빠져요.</p>
      {due.length === 0 ? (
        <p className="empty">{fresh.length ? `최근에 틀린 ${fresh.length}문제는 내일부터 복습 목록에 올라와요.` : "복습할 문제가 없어요. 🎉"}</p>
      ) : (
        <ul className="list">
          {bySection(due).map(([sid, g]) => (
            <li key={sid} className="card sec">
              <div>
                <strong>{g.title} — {[g.grp, g.section].filter(Boolean).join(" · ")}</strong>
                <span className="muted">
                  {g.items.map((i) => i.label).join(", ")}번
                  {" · "}
                  {Math.max(...g.items.map((i) => reviewStage(i.at, now).days))}일 전에 틀림
                </span>
              </div>
              <span className="row">
                <Link className="btn primary" href={`/grade/${sid}?retry=1`}>복습하기</Link>
                <ClearReviewButton sectionId={Number(sid)} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {fresh.length > 0 && (
        <>
          <h2>최근 틀린 문제</h2>
          <ul className="list">
            {bySection(fresh).map(([sid, g]) => (
              <li key={sid} className="card sec">
                <div>
                  <strong>{g.title} — {[g.grp, g.section].filter(Boolean).join(" · ")}</strong>
                  <span className="muted">{g.items.map((i) => i.label).join(", ")}번 {g.items[0].ref && `· ${g.items.map((i) => i.ref.replace("해설 ", "")).filter((v, k, a) => a.indexOf(v) === k).join(", ")} 해설`}</span>
                </div>
                <Link className="btn" href={`/grade/${sid}?retry=1`}>지금 다시 풀기</Link>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>나중에 확인할 문제 ({marked.length})</h2>
      <p className="muted small">채점 결과 화면에서 ☆를 눌러 표시한 문제예요. 맞았더라도 헷갈린 문제를 모아 두고 해설로 확인하세요.</p>
      {marked.length === 0 ? <p className="empty">표시한 문제가 없어요.</p> : <MarkedList items={marked} member={!!me?.username} />}

      <h2>단원별 정답률</h2>
      {books.size === 0 ? (
        <p className="empty">아직 채점 기록이 없어요. <Link href="/">문제집 고르기 →</Link></p>
      ) : (
        [...books.entries()].map(([bid, b]) => {
          const all = [...b.sections.values()];
          const ok = all.reduce((n, s) => n + s.ok, 0);
          const n = all.reduce((x, s) => x + s.n, 0);
          return (
            <details key={bid} className="help bookstat" open={books.size === 1}>
              <summary>
                <b>{b.title}</b> <span className="muted small">{n}문항 · 정답률 {pct(ok, n)}%</span>
              </summary>
              <div className="bars">
                {[...b.sections.entries()].map(([sid, s]) => {
                  const p = pct(s.ok, s.n);
                  return (
                    <Link key={sid} href={`/grade/${sid}`} className="barrow">
                      <span className="barlabel">{[s.grp, s.name].filter(Boolean).join(" · ")}</span>
                      <span className="bartrack" role="img" aria-label={`정답률 ${p}%`}>
                        <span className={`barfill ${p >= 80 ? "hi" : p >= 50 ? "mid" : "lo"}`} style={{ width: `${Math.max(p, 2)}%` }} />
                      </span>
                      <span className="barval">{p}% <span className="muted small">({s.ok}/{s.n})</span></span>
                    </Link>
                  );
                })}
              </div>
            </details>
          );
        })
      )}
    </>
  );
}
