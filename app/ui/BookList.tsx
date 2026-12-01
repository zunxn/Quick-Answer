import Link from "next/link";

export type BookRow = {
  id: number;
  title: string;
  subject: string;
  category: string;
  publisher: string;
  year: number | null;
  status: string;
  sections: number;
};

export default function BookList({ books, showCategory = false }: { books: BookRow[]; showCategory?: boolean }) {
  return (
    <ul className="list">
      {books.map((b) => (
        <li key={b.id}>
          <Link href={`/books/${b.id}`} className="card">
            <span className="tag">{showCategory && b.category ? `${b.category} · ` : ""}{b.subject}</span>
            <strong>{b.title}</strong>
            <span className="muted">
              {[b.publisher, b.year, `${b.sections}개 단원`].filter(Boolean).join(" · ")}
              {b.status === "pending" && " · 검토 중 (나만 보임)"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
