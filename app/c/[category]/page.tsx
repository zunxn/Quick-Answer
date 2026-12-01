import Link from "next/link";
import { notFound } from "next/navigation";
import { getUserId } from "@/lib/user";
import { listBooks } from "@/lib/books";
import { CATEGORIES } from "@/lib/categories";
import BookList from "../../ui/BookList";

export default async function CategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const key = decodeURIComponent((await params).category);
  const cat = CATEGORIES.find((c) => c.key === key);
  if (!cat) notFound();
  const books = await listBooks(await getUserId(), { category: cat.key });

  return (
    <>
      <p className="crumb"><Link href="/">← 전체 과목</Link></p>
      <h1>{cat.icon} {cat.key}</h1>
      <p className="muted">{cat.desc}</p>
      {books.length === 0 ? (
        <p className="empty">
          아직 {cat.key} 문제집이 없습니다. 가지고 있는 문제집의 빠른 정답을 찍어서 <Link href="/register">등록해 주세요 →</Link>
        </p>
      ) : (
        <BookList books={books} />
      )}
    </>
  );
}
