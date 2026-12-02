import { sql } from "@/lib/db";
import { currentUser, isAdmin } from "@/lib/user";

// 문항별 해설 이미지: 로그인한 회원만, 검색 노출 금지
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const me = await currentUser();
  if (!me?.username && !(await isAdmin())) return new Response("login required", { status: 401 });
  if (!Number.isInteger(id)) return new Response("not found", { status: 404 });
  const [row] = await sql<{ mime: string; data: Buffer }[]>`select mime, data from solutions where question_id = ${id}`;
  if (!row) return new Response("not found", { status: 404 });
  await sql`insert into sol_views (question_id, user_id) values (${id}, ${me?.id ?? null})`;
  return new Response(new Uint8Array(row.data), {
    headers: { "content-type": row.mime, "cache-control": "private, max-age=86400", "x-robots-tag": "noindex, noimageindex" },
  });
}
