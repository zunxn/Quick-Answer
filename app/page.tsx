import Link from "next/link";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { getUserId } from "@/lib/user";
import { dueCount } from "@/lib/study";
import { listBooks } from "@/lib/books";
import { CATEGORIES } from "@/lib/categories";
import BookList from "./ui/BookList";
import Schedule from "./ui/Schedule";

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await connection();
  const q = ((await searchParams).q ?? "").trim().slice(0, 50);
  const userId = await getUserId();
  const counts = await sql<{ category: string; n: number }[]>`
    select category, count(*)::int as n from books where status = 'approved' group by category`;
  const countOf = new Map(counts.map((c) => [c.category, c.n]));
  const results = q ? await listBooks(userId, { q }) : [];
  const due = userId && !q ? await dueCount(userId) : 0;

  return (
    <>
      <section className="hero">
        <h1>한 번에 풀고, 한 번에 채점.</h1>
        <p>답만 입력하면 틀린 번호만 알려줍니다. 서술형은 AI가 채점하고, 정답은 다시 풀어본 뒤에 확인하세요.</p>
        <form className="search" action="/">
          <input name="q" defaultValue={q} placeholder="문제집 이름, 과목으로 검색" />
          <button className="btn primary">검색</button>
        </form>
      </section>

      {!q && <Schedule days={14} compact />}

      {due > 0 && (
        <div className="banner">
          <span>📌 오늘 복습할 문제가 <b>{due}개</b> 있어요. 틀린 지 하루가 지난 문제예요.</span>
          <Link className="btn primary" href="/me">복습하러 가기</Link>
        </div>
      )}

      {q ? (
        results.length === 0 ? (
          <p className="empty">
            &lsquo;{q}&rsquo; 검색 결과가 없습니다. <Link href="/register">직접 등록하기 →</Link>
          </p>
        ) : (
          <BookList books={results} showCategory />
        )
      ) : (
        <div className="cats">
          {CATEGORIES.map((c) => (
            <Link key={c.key} href={`/c/${encodeURIComponent(c.key)}`} className="cat">
              <span className="caticon" aria-hidden>{c.icon}</span>
              <strong>{c.key}</strong>
              <span className="muted small">{c.desc}</span>
              <span className="catcount">{countOf.get(c.key) ? `문제집 ${countOf.get(c.key)}권` : "준비 중"}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
