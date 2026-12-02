import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { currentUser, isAdmin } from "@/lib/user";
import { BOARDS, ago } from "@/lib/board";
import PostActions from "./PostActions";

export const metadata = { title: "갤러리 — 빠른답지", robots: "noindex" };

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const me = await currentUser();
  const admin = await isAdmin();
  if (!me?.username && !admin)
    return <p className="empty"><Link href={`/login?next=/board/${id}`}>로그인</Link>한 회원만 볼 수 있어요.</p>;
  const [p] = await sql`
    update posts set views = views + 1 where id = ${id} and not deleted
    returning id, board, title, body, likes, views, created_at, by_admin, is_notice, user_id,
      (select username from users u where u.id = posts.user_id) as author`;
  if (!p) notFound();
  const comments = await sql<{ id: number; body: string; created_at: Date; by_admin: boolean; deleted: boolean; user_id: string | null; author: string | null }[]>`
    select c.id, c.body, c.created_at, c.by_admin, c.deleted, c.user_id, u.username as author
    from comments c left join users u on u.id = c.user_id where c.post_id = ${id} order by c.id`;
  const imgs = await sql<{ id: number }[]>`select id from post_images where post_id = ${id} order by id`;
  const liked = me ? (await sql`select 1 from post_likes where post_id = ${id} and user_id = ${me.id}`).length > 0 : false;

  return (
    <>
      <p className="crumb"><Link href={`/board${p.is_notice ? "" : `?b=${p.board}`}`}>← {p.is_notice ? "갤러리" : BOARDS[p.board as keyof typeof BOARDS]}</Link></p>
      <article className="postview">
        <span className="ptag">{p.is_notice ? "공지" : BOARDS[p.board as keyof typeof BOARDS]}</span>
        <h1>{p.title}</h1>
        <p className="muted small">{p.by_admin ? "관리자" : p.author ?? "탈퇴한 회원"} · {ago(p.created_at)} · 조회 {p.views}</p>
        <div className="pbody">{p.body}</div>
        {imgs.length > 0 && (
          <div className="postimgs">
            {imgs.map((im) => (
              <a key={im.id} href={`/board/img/${im.id}`} target="_blank" rel="noopener">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/board/img/${im.id}`} alt="첨부 사진" loading="lazy" />
              </a>
            ))}
          </div>
        )}
      </article>
      <PostActions
        postId={id}
        likes={p.likes}
        liked={liked}
        canDelete={admin || (!!me && me.id === p.user_id)}
        admin={admin}
        meId={me?.id ?? null}
        comments={comments.map((c) => ({
          id: c.id, body: c.deleted ? "" : c.body, deleted: c.deleted,
          who: c.by_admin ? "관리자" : c.author ?? "탈퇴한 회원", when: ago(c.created_at),
          mine: !!me && c.user_id === me.id,
        }))}
      />
    </>
  );
}
