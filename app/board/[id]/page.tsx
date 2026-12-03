import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { getUserId, isAdmin } from "@/lib/user";
import { currentUser } from "@/lib/user";
import { BOARDS, ago, whoName } from "@/lib/board";
import PostActions from "./PostActions";
import { GATE, gateProgress } from "@/lib/gate";

export const metadata = { title: "갤러리 — 빠른답지", robots: "noindex" };

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const me = await currentUser();
  const uid = me?.id ?? (await getUserId());
  const admin = await isAdmin();
  const [p] = await sql`
    update posts set views = views + 1 where id = ${id} and not deleted
    returning id, board, title, body, likes, views, created_at, by_admin, is_notice, user_id, nickname, ip_hash,
      (select username from users u where u.id = posts.user_id) as author`;
  if (!p) notFound();
  const comments = await sql<{ id: number; body: string; created_at: Date; by_admin: boolean; deleted: boolean; user_id: string | null; author: string | null; nickname: string; ip_hash: string; parent_id: number | null }[]>`
    select c.id, c.body, c.created_at, c.by_admin, c.deleted, c.user_id, u.username as author, c.nickname, c.ip_hash, c.parent_id
    from comments c left join users u on u.id = c.user_id where c.post_id = ${id} order by c.id`;
  const gate = admin ? { ok: true, done: GATE.times } : await gateProgress(uid);
  const imgs = await sql<{ id: number }[]>`select id from post_images where post_id = ${id} order by id`;
  const liked = uid ? (await sql`select 1 from post_likes where post_id = ${id} and user_id = ${uid}`).length > 0 : false;

  return (
    <>
      <p className="crumb"><Link href={`/board${p.is_notice ? "" : `?b=${p.board}`}`}>← {p.is_notice ? "갤러리" : BOARDS[p.board as keyof typeof BOARDS]}</Link></p>
      <article className="postview">
        <span className="ptag">{p.is_notice ? "공지" : BOARDS[p.board as keyof typeof BOARDS]}</span>
        <h1>{p.title}</h1>
        <p className="muted small">{whoName(p as unknown as { by_admin: boolean; author: string | null; nickname: string; ip_hash: string })} · {ago(p.created_at)} · 조회 {p.views}</p>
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
        canDelete={admin || (!!uid && uid === p.user_id)}
        admin={admin}
        meId={me?.id ?? null}
        member={!!me?.username}
        canWrite={gate.ok}
        gateDone={gate.done}
        comments={comments.map((c) => ({
          id: c.id, parent: c.parent_id, body: c.deleted ? "" : c.body, deleted: c.deleted,
          who: whoName(c), when: ago(c.created_at),
          mine: !!uid && c.user_id === uid,
        }))}
      />
    </>
  );
}
