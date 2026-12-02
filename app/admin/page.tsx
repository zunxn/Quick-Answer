import Link from "next/link";
import { sql } from "@/lib/db";
import { adminPassword, isAdmin } from "@/lib/user";
import { aiEnabled } from "@/lib/ai";
import { CATEGORIES } from "@/lib/categories";
import { adminLoginAction, approveBookAction, deleteBookAction, setCategoryAction } from "../actions";
import { FeedbackReport, ImportBook, ResetPassword } from "./AdminTools";
import Reports, { type ReportRow } from "./Reports";
import { REPORT_KINDS } from "@/lib/reports";

export const metadata = { robots: "noindex" };

const dt = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const failed = (await searchParams).error === "1";
  if (!(await isAdmin()))
    return (
      <form action={adminLoginAction} className="form narrow">
        <h1>관리자</h1>
        {!adminPassword() && <p className="error">ADMIN_PASSWORD가 설정되지 않았습니다. Vercel 환경 변수를 확인해 주세요.</p>}
        {failed && <p className="error">비밀번호가 맞지 않아요.</p>}
        <input type="password" name="password" placeholder="비밀번호" autoFocus />
        <button className="btn primary">로그인</button>
      </form>
    );

  const [stats] = await sql`
    select (select count(*)::int from users) as users,
           (select count(*)::int from users where username is not null) as members,
           (select count(*)::int from attempts) as attempts,
           (select count(*)::int from attempts where created_at > now() - interval '1 day') as attempts_24h,
           (select count(distinct user_id)::int from attempts where created_at > now() - interval '7 days') as active_7d,
           (select count(*)::int from ai_calls where created_at > now() - interval '1 day') as ai_24h`;
  const books = await sql`
    select b.id, b.title, b.subject, b.category, b.status, b.created_at,
           (select count(*)::int from questions q join sections s on s.id = q.section_id where s.book_id = b.id) as questions,
           (select count(*)::int from questions q join sections s on s.id = q.section_id where s.book_id = b.id and q.kind = 'essay') as essays,
           (select count(*)::int from attempts a join sections s on s.id = a.section_id where s.book_id = b.id) as attempts,
           (select coalesce(array_agg(u.id order by u.id), '{}') from uploads u where u.book_id = b.id) as uploads
    from books b order by b.status desc, b.category, b.created_at desc`;
  // ── 학급 테스트 지표 ──
  const [m] = await sql`
    with firsts as (
      select user_id, min(created_at) as first_at,
             count(*)::int as attempts,
             count(distinct (created_at at time zone 'Asia/Seoul')::date)::int as days
      from attempts group by user_id
    )
    select count(*)::int as users,
           count(*) filter (where days >= 2)::int as returned,
           count(*) filter (where first_at < now() - interval '7 days')::int as d7_base,
           count(*) filter (where first_at < now() - interval '7 days' and exists (
             select 1 from attempts a where a.user_id = firsts.user_id and a.created_at >= firsts.first_at + interval '7 days'))::int as d7,
           coalesce(round(avg(attempts), 1), 0)::float as per_user
    from firsts`;
  const daily = await sql<{ d: string; n: number; u: number }[]>`
    select to_char(g.d, 'MM/DD') as d, count(a.id)::int as n, count(distinct a.user_id)::int as u
    from generate_series((now() at time zone 'Asia/Seoul')::date - 13, (now() at time zone 'Asia/Seoul')::date, interval '1 day') g(d)
    left join attempts a on (a.created_at at time zone 'Asia/Seoul')::date = g.d::date
    group by g.d order by g.d`;
  const topSections = await sql<{ title: string; name: string; n: number; users: number }[]>`
    select b.title, concat_ws(' · ', nullif(s.grp, ''), s.name) as name, count(*)::int as n, count(distinct a.user_id)::int as users
    from attempts a join sections s on s.id = a.section_id join books b on b.id = s.book_id
    where a.created_at > now() - interval '14 days'
    group by b.title, s.grp, s.name order by n desc limit 8`;
  const reportRows = await sql`
    select r.id, r.question_id, r.kind, r.body, r.created_at, b.title,
           concat_ws(' · ', nullif(s.grp, ''), s.name) as section, q.label, q.kind as qkind, q.answer, q.points, q.ref
    from reports r join questions q on q.id = r.question_id join sections s on s.id = q.section_id join books b on b.id = s.book_id
    where r.status = 'open' order by r.id desc limit 100`;
  const reports: ReportRow[] = reportRows.map((r) => ({
    id: r.id, question_id: r.question_id, kind: r.kind,
    kind_text: REPORT_KINDS[r.kind as keyof typeof REPORT_KINDS] ?? r.kind,
    body: r.body, created_at: dt(r.created_at), title: r.title, section: r.section, label: r.label, qkind: r.qkind,
    answer: r.qkind === "essay" ? "" : r.answer,
    points: (() => { try { return JSON.parse(r.points || "[]"); } catch { return []; } })(),
    ref: r.ref,
  }));
  const maxDaily = Math.max(1, ...daily.map((d) => d.n));
  const pctOf = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

  const feedback = await sql`select id, body, page, created_at from feedback order by id desc limit 100`;

  return (
    <>
      <h1>관리자</h1>
      <div className="stats">
        <div><b>{stats.users}</b>사용자</div>
        <div><b>{stats.members}</b>가입 회원</div>
        <div><b>{stats.active_7d}</b>7일 활성</div>
        <div><b>{stats.attempts}</b>총 채점</div>
        <div><b>{stats.attempts_24h}</b>24시간 채점</div>
        <div><b>{stats.ai_24h}</b>24시간 AI 호출</div>
      </div>
      {!aiEnabled() && (
        <p className="muted">AI 기능 꺼짐 (무료 모드): 서술형은 채점 포인트로 자가 채점, 등록은 직접 입력. ANTHROPIC_API_KEY를 넣으면 AI 채점·사진 읽기·피드백 요약이 켜집니다.</p>
      )}

      <h2>학급 테스트 지표</h2>
      <div className="stats">
        <div><b>{m.users}</b>채점해 본 사용자</div>
        <div><b>{pctOf(m.returned, m.users)}</b>다른 날 다시 옴<span className="muted small"> ({m.returned}명)</span></div>
        <div><b>{pctOf(m.d7, m.d7_base)}</b>1주 뒤에도 사용<span className="muted small"> ({m.d7}/{m.d7_base}명)</span></div>
        <div><b>{m.per_user}</b>1인당 채점 횟수</div>
      </div>
      <p className="muted small">&lsquo;1주 뒤에도 사용&rsquo;은 처음 쓴 지 7일 넘은 사용자 중 7일 이후에도 채점한 비율이에요. 테스트의 핵심 지표예요.</p>
      <div className="daily" role="img" aria-label="최근 14일 일별 채점 수">
        {daily.map((d) => (
          <div key={d.d} className="dcol" title={`${d.d}: 채점 ${d.n}회, ${d.u}명`}>
            <span className="dval">{d.n || ""}</span>
            <span className="dbar" style={{ height: `${(d.n / maxDaily) * 100}%` }} />
            <span className="dlab">{d.d.slice(3)}</span>
          </div>
        ))}
      </div>
      {topSections.length > 0 && (
        <details className="help">
          <summary>최근 2주 많이 쓰인 단원</summary>
          <ul className="list">
            {topSections.map((t, i) => <li key={i} className="card"><span>{t.title} — {t.name}</span><span className="muted">채점 {t.n}회 · {t.users}명</span></li>)}
          </ul>
        </details>
      )}

      <h2>정답 오류 신고 ({reports.length})</h2>
      <Reports rows={reports} />

      <h2>피드백</h2>
      <FeedbackReport />
      <details className="help">
        <summary>최근 의견 원문 ({feedback.length})</summary>
        <ul className="list">
          {feedback.map((f) => (
            <li key={f.id} className="card">
              <span>{f.body}</span>
              <span className="muted">{dt(f.created_at)} · {f.page}</span>
            </li>
          ))}
        </ul>
      </details>

      <h2>회원</h2>
      <ResetPassword />

      <h2>문제집</h2>
      <ImportBook />
      <ul className="list">
        {books.map((b) => (
          <li key={b.id} className="card">
            <div className="row between wide">
              <strong>
                <Link href={`/books/${b.id}`}>{b.title}</Link> {b.status === "pending" && <span className="tag warn">검토 대기</span>}
              </strong>
              <div className="row">
                {b.status === "pending" && (
                  <form action={approveBookAction}>
                    <input type="hidden" name="id" value={b.id} />
                    <button className="btn primary">승인</button>
                  </form>
                )}
                <form action={deleteBookAction}>
                  <input type="hidden" name="id" value={b.id} />
                  <button className="btn ghost">삭제</button>
                </form>
              </div>
            </div>
            <span className="muted">
              {b.subject} · {b.questions}문항{b.essays ? ` (서술형 ${b.essays})` : ""} · 채점 {b.attempts}회 · {dt(b.created_at)}
            </span>
            <form action={setCategoryAction} className="row">
              <input type="hidden" name="id" value={b.id} />
              <select name="category" defaultValue={b.category} aria-label="분류">
                <option value="" disabled>분류 없음</option>
                {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.key}</option>)}
              </select>
              <button className="btn">분류 저장</button>
            </form>
            {b.uploads.length > 0 && (
              <div className="thumbs">
                {b.uploads.map((id: number) => (
                  <a key={id} href={`/uploads/${id}`} target="_blank" className="thumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/uploads/${id}`} alt="첨부한 답지 사진" />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
