import Link from "next/link";
import { sql } from "@/lib/db";
import { BEST_LIKES, BOARDS, ago, isBoard, whoName } from "@/lib/board";
import Schedule from "../ui/Schedule";
import { currentUser, getUserId, isAdmin } from "@/lib/user";
import { GATE, gateProgress } from "@/lib/gate";

export const metadata = { title: "갤러리 — 빠른답지", robots: "noindex" };

type Row = { id: number; board: string; title: string; photos: number; likes: number; comment_count: number; views: number; created_at: Date; by_admin: boolean; is_notice: boolean; author: string | null; nickname: string; ip_hash: string };

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ b?: string; page?: string }> }) {
  const sp = await searchParams;
  const tab = sp.b === "best" ? "best" : isBoard(sp.b) ? sp.b : "all";
  const page = Math.max(1, Math.min(200, parseInt(sp.page ?? "1", 10) || 1));

  const admin = await isAdmin();
  const gate = admin ? { done: GATE.times, ok: true } : await gateProgress((await currentUser())?.id ?? (await getUserId()));

  const notices = await sql<Row[]>`
    select p.id, p.board, p.title, (select count(*)::int from post_images i where i.post_id = p.id) as photos, p.likes, p.comment_count, p.views, p.created_at, p.by_admin, p.is_notice, u.username as author, p.nickname, p.ip_hash
    from posts p left join users u on u.id = p.user_id
    where p.is_notice and not p.deleted order by p.id desc limit 5`;
  const rows = await sql<Row[]>`
    select p.id, p.board, p.title, (select count(*)::int from post_images i where i.post_id = p.id) as photos, p.likes, p.comment_count, p.views, p.created_at, p.by_admin, p.is_notice, u.username as author, p.nickname, p.ip_hash
    from posts p left join users u on u.id = p.user_id
    where not p.deleted and not p.is_notice
      and (${tab}::text = 'all' or (${tab}::text = 'best' and p.likes >= ${BEST_LIKES}) or p.board = ${tab})
    order by p.id desc limit 30 offset ${(page - 1) * 30}`;

  const Item = ({ p }: { p: Row }) => (
    <li className={`post ${p.is_notice ? "notice" : ""}`}>
      <Link href={`/board/${p.id}`}>
        <span className="ptag">{p.is_notice ? "공지" : BOARDS[p.board as keyof typeof BOARDS]}</span>
        <span className="ptitle">
          {p.title}
          {p.photos > 0 && " 📷"}
          {p.comment_count > 0 && <b className="ccount"> [{p.comment_count}]</b>}
        </span>
        <span className="pmeta muted small">
          {whoName(p)} · {ago(p.created_at)} · 조회 {p.views}{p.likes > 0 && ` · 추천 ${p.likes}`}
        </span>
      </Link>
    </li>
  );

  return (
    <>
      <div className="row between">
        <h1>갤러리</h1>
        <Link className="btn primary" href={`/board/write${isBoard(tab) ? `?b=${tab}` : ""}`}>글쓰기</Link>
      </div>
      <Schedule />
      {!gate.ok && (
        <div className="banner gate">
          <span>
            ✏️ 글·댓글은 <b>오늘 채점 {GATE.times}번</b> 하면 쓸 수 있어요 <span className="muted small">(한 번에 {GATE.minQuestions}문항 이상, 정답률 {GATE.minRate * 100}% 이상)</span>
            <br /><b className="gatecount">오늘 {gate.done}/{GATE.times}번 완료</b>
          </span>
          <Link className="btn primary" href="/">채점하러 가기</Link>
        </div>
      )}
      <nav className="tabs">
        {[["all", "전체"], ["best", "개념글"], ...Object.entries(BOARDS)].map(([k, v]) => (
          <Link key={k} href={k === "all" ? "/board" : `/board?b=${k}`} className={tab === k ? "on" : ""}>{v}</Link>
        ))}
      </nav>
      <ul className="posts">
        {notices.map((p) => <Item key={`n${p.id}`} p={p} />)}
        {rows.map((p) => <Item key={p.id} p={p} />)}
      </ul>
      {rows.length === 0 && <p className="empty">{tab === "best" ? `추천 ${BEST_LIKES}개 이상 받은 글이 여기에 모여요.` : "첫 글을 남겨 보세요!"}</p>}
      <div className="row between">
        {page > 1 ? <Link className="btn ghost" href={`/board?${tab !== "all" ? `b=${tab}&` : ""}page=${page - 1}`}>← 이전</Link> : <span />}
        {rows.length === 30 && <Link className="btn ghost" href={`/board?${tab !== "all" ? `b=${tab}&` : ""}page=${page + 1}`}>다음 →</Link>}
      </div>
      <details className="help">
        <summary>갤러리 이용 규칙</summary>
        <ul>
          <li>욕설, 비하, 특정인을 저격하거나 놀리는 글은 삭제되고 글쓰기가 제한될 수 있어요.</li>
          <li>이름·전화번호·주소 등 개인정보를 올리지 마세요.</li>
          <li>시험 문제 유출, 답안 공유 등 부정행위 관련 글은 금지예요.</li>
          <li>불편한 글은 &lsquo;신고&rsquo;를 눌러 주세요. 관리자가 확인해요.</li>
          <li>로그인 없이도 쓸 수 있어요. 비회원 글은 쓴 브라우저에서만 지울 수 있어요.</li>
        </ul>
      </details>
    </>
  );
}
