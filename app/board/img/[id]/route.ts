import { sql } from "@/lib/db";
import { currentUser, isAdmin } from "@/lib/user";

// 갤러리 첨부 사진: 회원만, 삭제된 글의 사진은 안 보임
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const admin = await isAdmin();
  if (!(await currentUser())?.username && !admin) return new Response("login required", { status: 401 });
  if (!Number.isInteger(id)) return new Response("not found", { status: 404 });
  const [row] = await sql<{ mime: string; data: Buffer }[]>`
    select i.mime, i.data from post_images i join posts p on p.id = i.post_id
    where i.id = ${id} and (not p.deleted or ${admin})`;
  if (!row) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { "content-type": row.mime, "cache-control": "private, max-age=86400", "x-robots-tag": "noindex, noimageindex" },
  });
}
