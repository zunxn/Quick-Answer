import { sql } from "./db";

// 갤러리 글쓰기 조건: 오늘(한국 시간) 10문항 이상·정답률 60% 이상 채점을 2번
export const GATE = { times: 2, minQuestions: 10, minRate: 0.6 } as const;

export async function gateProgress(userId: string | null): Promise<{ done: number; ok: boolean }> {
  if (!userId) return { done: 0, ok: false };
  const [{ n }] = await sql`
    select count(*)::int as n from attempts
    where user_id = ${userId}
      and total >= ${GATE.minQuestions}
      and correct >= ${GATE.minRate}::float8 * total
      and (created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date`;
  return { done: Math.min(n, GATE.times), ok: n >= GATE.times };
}

export const gateText = `오늘 채점을 ${GATE.minQuestions}문항 이상, 정답률 ${GATE.minRate * 100}% 이상으로 ${GATE.times}번 하면 갤러리에 글을 쓸 수 있어요.`;
