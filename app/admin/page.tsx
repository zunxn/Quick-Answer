import Link from "next/link";
import { sql } from "@/lib/db";
import { adminPassword, isAdmin } from "@/lib/user";
import { aiEnabled } from "@/lib/ai";
import { CATEGORIES } from "@/lib/categories";
import { adminLoginAction, approveBookAction, deleteBookAction, setCategoryAction } from "../actions";
import { FeedbackReport, ImportBook, ResetPassword } from "./AdminTools";

export const metadata = { robots: "noindex" };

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
  const feedback = await sql`select id, body, page, created_at from feedback order by id desc limit 100`;
  const dt = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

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
