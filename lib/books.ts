import { sql } from "./db";
import type { BookRow } from "@/app/ui/BookList";

// 공개된 문제집 + 내가 등록해 검토 중인 문제집
export async function listBooks(userId: string | null, opts: { q?: string; category?: string }) {
  const q = opts.q ?? "";
  const like = "%" + q.replace(/[%_\\]/g, "\\$&") + "%";
  const category = opts.category ?? "";
  return sql<BookRow[]>`
    select b.id, b.title, b.subject, b.category, b.publisher, b.year, b.status,
           (select count(*)::int from sections s where s.book_id = b.id) as sections
    from books b
    where (b.status = 'approved' or b.created_by = ${userId})
      and (${category}::text = '' or b.category = ${category})
      and (${q}::text = '' or b.title ilike ${like} or b.subject ilike ${like} or b.publisher ilike ${like})
    order by b.status desc, b.subject, b.title
    limit 200`;
}
