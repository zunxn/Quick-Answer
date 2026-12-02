"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { ensureUserId } from "@/lib/user";

// 내 시험 범위 저장 (학생마다 과목·범위가 달라서 각자 고른다)
export async function saveScopeAction(eventId: number, sectionIds: number[]): Promise<{ ok: boolean }> {
  if (!Number.isInteger(eventId) || !Array.isArray(sectionIds) || sectionIds.length > 300) return { ok: false };
  const userId = await ensureUserId();
  const ids = [...new Set(sectionIds.filter((n) => Number.isInteger(n)))];
  await sql.begin(async (tx) => {
    await tx`delete from exam_scopes where user_id = ${userId} and event_id = ${eventId}`;
    if (ids.length)
      await tx`insert into exam_scopes (user_id, event_id, section_id)
               select ${userId}, ${eventId}, id from sections where id = any(${ids})`;
  });
  revalidatePath("/exam");
  revalidatePath("/");
  return { ok: true };
}
