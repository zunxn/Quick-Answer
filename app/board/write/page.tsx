import Link from "next/link";
import { currentUser, isAdmin } from "@/lib/user";
import WriteForm from "./WriteForm";

export const metadata = { title: "글쓰기 — 빠른답지", robots: "noindex" };

export default async function WritePage({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const me = await currentUser();
  const admin = await isAdmin();
  return (
    <>
      <p className="crumb"><Link href="/board">← 갤러리</Link></p>
      <h1>글쓰기</h1>
      <WriteForm admin={admin} member={!!me?.username} board={(await searchParams).b ?? ""} />
    </>
  );
}
