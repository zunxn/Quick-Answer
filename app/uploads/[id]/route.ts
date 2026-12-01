import { sql } from "@/lib/db";
import { getUserId, isAdmin } from "@/lib/user";

// 등록할 때 첨부한 답지 사진: 관리자 또는 올린 본인만 볼 수 있다.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("not found", { status: 404 });
  const admin = await isAdmin();
  const userId = await getUserId();
  const [row] = await sql<{ mime: string; data: Buffer }[]>`
    select u.mime, u.data from uploads u join books b on b.id = u.book_id
    where u.id = ${id} and (${admin} or b.created_by = ${userId})`;
  if (!row) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { "content-type": row.mime, "cache-control": "private, max-age=3600" },
  });
}
