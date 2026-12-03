import Link from "next/link";
import { currentUser, isAdmin } from "@/lib/user";
import WriteForm from "./WriteForm";
import { getUserId } from "@/lib/user";
import { GATE, gateProgress, gateText } from "@/lib/gate";

export const metadata = { title: "글쓰기 — 빠른답지", robots: "noindex" };

export default async function WritePage({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const me = await currentUser();
  const admin = await isAdmin();
  const gate = admin ? { ok: true, done: GATE.times } : await gateProgress(me?.id ?? (await getUserId()));
  if (!gate.ok)
    return (
      <>
        <p className="crumb"><Link href="/board">← 갤러리</Link></p>
        <h1>글쓰기</h1>
        <p className="empty">{gateText}<br /><b>오늘 {gate.done}/{GATE.times}번 완료</b></p>
        <Link className="btn primary big" href="/">채점하러 가기</Link>
      </>
    );
  return (
    <>
      <p className="crumb"><Link href="/board">← 갤러리</Link></p>
      <h1>글쓰기</h1>
      <WriteForm admin={admin} member={!!me?.username} board={(await searchParams).b ?? ""} />
    </>
  );
}
