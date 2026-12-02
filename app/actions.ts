"use server";

import { cookies } from "next/headers";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { ensureSchema } from "@/lib/migrate";
import { displayAnswer, isCorrect, parseAnswers, type ParsedQ } from "@/lib/normalize";
import { adminPassword, adminToken, ensureUserId, getUserId, hashPassword, isAdmin } from "@/lib/user";
import { isCategory } from "@/lib/categories";
import { AiUnavailable, extractAnswerKey, gradeEssay, summarizeFeedback, type FeedbackSummary } from "@/lib/ai";

export type GradeItem = {
  questionId: number;
  // null: 아직 판정 전 (직접 확인 문항, 서술형)
  isCorrect: boolean | null;
  answer?: string; // 직접 확인 문항에만
  points?: string[]; // 서술형 채점 포인트 (제출 후에만 공개)
  sol?: boolean; // 해설 이미지 있음
  ref: string;
  rate: number | null;
  solvers: number;
};
export type GradeResult = { attemptId: number; total: number; correct: number; items: GradeItem[] };

const MAX_RESPONSE = { choice: 2, short: 60, self: 200, essay: 2000 } as const;

// AI 호출 한도 (비용 관리): 사용자 1명당 24시간 기준
const AI_LIMIT = { essay: 60, extract: 10 } as const;
async function aiQuota(userId: string, kind: keyof typeof AI_LIMIT) {
  const [{ n }] = await sql`
    select count(*)::int as n from ai_calls
    where user_id = ${userId} and kind = ${kind} and created_at > now() - interval '1 day'`;
  if (n >= AI_LIMIT[kind]) return false;
  await sql`insert into ai_calls (user_id, kind) values (${userId}, ${kind})`;
  return true;
}

// 채점: 맞음/틀림만 돌려주고 정답은 돌려주지 않는다.
export async function gradeAction(
  sectionId: number,
  responses: { questionId: number; response: string }[],
  seconds: number,
  isRetry: boolean,
): Promise<GradeResult> {
  if (!Number.isInteger(sectionId) || !Array.isArray(responses) || responses.length === 0 || responses.length > 500)
    throw new Error("잘못된 요청입니다.");
  await ensureSchema();
  const userId = await ensureUserId();
  const questions = await sql<{ id: number; answer: string; kind: keyof typeof MAX_RESPONSE; ref: string; points: string }[]>`
    select id, answer, kind, ref, points from questions where section_id = ${sectionId}`;
  const qOf = new Map(questions.map((q) => [q.id, q]));

  const seen = new Set<number>();
  const graded: { question_id: number; response: string; is_correct: boolean | null }[] = [];
  for (const r of responses) {
    const q = qOf.get(r.questionId);
    if (!q || seen.has(r.questionId)) continue;
    seen.add(r.questionId);
    const response = String(r.response ?? "").slice(0, MAX_RESPONSE[q.kind]);
    let verdict: boolean | null;
    if (q.kind === "self") verdict = null;
    else if (q.kind === "essay") verdict = response.trim() ? null : false; // 빈 서술형은 바로 오답
    else verdict = isCorrect(response, q.answer);
    graded.push({ question_id: r.questionId, response, is_correct: verdict });
  }
  if (graded.length === 0) throw new Error("채점할 문항이 없습니다.");
  const correct = graded.filter((g) => g.is_correct === true).length;
  const secs = Math.max(0, Math.min(86400, Math.round(Number(seconds) || 0)));

  const attemptId = await sql.begin(async (tx) => {
    const [a] = await tx`
      insert into attempts (user_id, section_id, total, correct, seconds, is_retry)
      values (${userId}, ${sectionId}, ${graded.length}, ${correct}, ${secs}, ${!!isRetry})
      returning id`;
    await tx`insert into attempt_items ${tx(graded.map((g) => ({ ...g, attempt_id: a.id })))}`;
    return a.id as number;
  });

  // 문항별 정답률: 사용자별 첫 판정 기준
  const stats = await sql<{ question_id: number; solvers: number; rate: number }[]>`
    select question_id, count(*)::int as solvers, avg(is_correct::int)::float as rate
    from (
      select distinct on (a.user_id, i.question_id) i.question_id, i.is_correct
      from attempt_items i join attempts a on a.id = i.attempt_id
      where a.section_id = ${sectionId} and i.is_correct is not null
      order by a.user_id, i.question_id, a.id
    ) t group by question_id`;
  const statOf = new Map(stats.map((s) => [s.question_id, s]));
  const withSol = new Set(
    (await sql<{ question_id: number }[]>`
      select question_id from solutions where question_id = any(${graded.map((g) => g.question_id)})`).map((r) => r.question_id),
  );

  revalidatePath("/", "layout");
  return {
    attemptId,
    total: graded.length,
    correct,
    items: graded.map((g) => {
      const q = qOf.get(g.question_id)!;
      const s = statOf.get(g.question_id);
      return {
        questionId: g.question_id,
        isCorrect: g.is_correct,
        ...(q.kind === "self" ? { answer: displayAnswer(q.answer) } : {}),
        ...(q.kind === "essay" ? { points: parsePoints(q.points) } : {}),
        ref: q.ref,
        sol: withSol.has(g.question_id),
        rate: s?.rate ?? null,
        solvers: s?.solvers ?? 0,
      };
    }),
  };
}

function parsePoints(s: string): string[] {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// 서술형 자가 채점: 채점 포인트 중 자기 답에 들어 있는 것을 체크. 전부 체크하면 정답.
export async function checklistAction(attemptId: number, questionId: number, checked: number[]): Promise<{ ok: boolean; correct?: boolean }> {
  const userId = await getUserId();
  if (!userId || !Number.isInteger(attemptId) || !Number.isInteger(questionId) || !Array.isArray(checked)) return { ok: false };
  const [q] = await sql<{ points: string }[]>`select points from questions where id = ${questionId} and kind = 'essay'`;
  if (!q) return { ok: false };
  const total = parsePoints(q.points).length;
  const picked = [...new Set(checked.filter((i) => Number.isInteger(i) && i >= 0 && i < total))].sort();
  const correct = total > 0 && picked.length === total;
  const ok = await sql.begin(async (tx) => {
    const [row] = await tx`
      select i.is_correct from attempt_items i join attempts a on a.id = i.attempt_id
      where i.attempt_id = ${attemptId} and i.question_id = ${questionId} and a.user_id = ${userId}
      for update of i`;
    if (!row) return false;
    const delta = (correct ? 1 : 0) - (row.is_correct ? 1 : 0);
    await tx`update attempt_items set is_correct = ${correct}, checked = ${JSON.stringify(picked)}
             where attempt_id = ${attemptId} and question_id = ${questionId}`;
    if (delta) await tx`update attempts set correct = correct + ${delta} where id = ${attemptId}`;
    return true;
  });
  if (ok) revalidatePath("/", "layout");
  return { ok, correct };
}

// 정답 보기: 본인 채점 기록에서 틀린 객관식·단답형 문항의 정답만 공개 (서술형 해설은 공개하지 않음)
export async function revealAction(attemptId: number): Promise<{ questionId: number; answer: string }[]> {
  const userId = await getUserId();
  if (!userId || !Number.isInteger(attemptId)) return [];
  const rows = await sql<{ questionId: number; answer: string }[]>`
    select q.id as "questionId", q.answer
    from attempt_items i
    join attempts a on a.id = i.attempt_id
    join questions q on q.id = i.question_id
    where a.id = ${attemptId} and a.user_id = ${userId} and i.is_correct is not true and q.kind in ('choice','short')`;
  return rows.map((r) => ({ questionId: r.questionId, answer: displayAnswer(r.answer) }));
}

async function setVerdict(attemptId: number, questionId: number, userId: string, kinds: string[], correct: boolean, feedback?: string) {
  return sql.begin(async (tx) => {
    const [row] = await tx`
      select i.is_correct from attempt_items i
      join attempts a on a.id = i.attempt_id
      join questions q on q.id = i.question_id
      where i.attempt_id = ${attemptId} and i.question_id = ${questionId}
        and a.user_id = ${userId} and q.kind = any(${kinds})
      for update of i`;
    if (!row) return false;
    const delta = (correct ? 1 : 0) - (row.is_correct ? 1 : 0);
    await tx`update attempt_items set is_correct = ${correct}, feedback = coalesce(${feedback ?? null}, feedback)
             where attempt_id = ${attemptId} and question_id = ${questionId}`;
    if (delta) await tx`update attempts set correct = correct + ${delta} where id = ${attemptId}`;
    return true;
  });
}

// 직접 확인/서술형: 본인이 맞음/틀림을 표시 (AI 판정을 고칠 때도 사용)
export async function selfMarkAction(attemptId: number, questionId: number, correct: boolean): Promise<{ ok: boolean }> {
  const userId = await getUserId();
  if (!userId || !Number.isInteger(attemptId) || !Number.isInteger(questionId)) return { ok: false };
  const ok = await setVerdict(attemptId, questionId, userId, ["self", "essay"], !!correct);
  if (ok) revalidatePath("/", "layout");
  return { ok };
}

export type EssayResult =
  | { status: "graded"; verdict: "correct" | "partial" | "wrong"; score: number; feedback: string }
  | { status: "unavailable" | "limit" | "error"; message: string };

// 서술형 AI 채점: 해설지의 모범 답안·채점 기준은 서버에서만 쓰고 학생에게 보내지 않는다.
export async function gradeEssayAction(attemptId: number, questionId: number): Promise<EssayResult> {
  const userId = await getUserId();
  if (!userId || !Number.isInteger(attemptId) || !Number.isInteger(questionId))
    return { status: "error", message: "잘못된 요청입니다." };
  const [row] = await sql<{ response: string; answer: string; feedback: string | null }[]>`
    select i.response, q.answer, i.feedback from attempt_items i
    join attempts a on a.id = i.attempt_id
    join questions q on q.id = i.question_id
    where i.attempt_id = ${attemptId} and i.question_id = ${questionId} and a.user_id = ${userId} and q.kind = 'essay'`;
  if (!row) return { status: "error", message: "문항을 찾을 수 없습니다." };
  if (row.feedback) return { status: "graded", ...JSON.parse(row.feedback) };
  if (!row.response.trim()) return { status: "graded", verdict: "wrong", score: 0, feedback: "답안이 비어 있습니다." };
  if (!(await aiQuota(userId, "essay")))
    return { status: "limit", message: "오늘 AI 채점 횟수를 다 썼습니다. 해설을 보고 직접 ○✕로 표시해 주세요." };
  try {
    const v = await gradeEssay(row.answer, row.response);
    const result = { verdict: v.verdict, score: v.score, feedback: v.feedback };
    await setVerdict(attemptId, questionId, userId, ["essay"], v.verdict === "correct", JSON.stringify(result));
    revalidatePath("/", "layout");
    return { status: "graded", ...result };
  } catch (e) {
    if (e instanceof AiUnavailable) return { status: "unavailable", message: "AI 채점이 꺼져 있습니다. 해설을 보고 직접 ○✕로 표시해 주세요." };
    console.error("essay grading failed", e);
    return { status: "error", message: "AI 채점에 실패했습니다. 잠시 후 다시 시도하거나 직접 ○✕로 표시해 주세요." };
  }
}

// ── 문제집 등록 ──
export type SectionInput = { name: string; start: number; compact: boolean; answers: string };
export type ImageInput = { mime: string; data: string }; // data: base64 (data URL 접두어 없이)

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
function checkImages(images: unknown): ImageInput[] | string {
  if (images === undefined) return [];
  if (!Array.isArray(images) || images.length > 8) return "사진은 8장까지 올릴 수 있습니다.";
  let total = 0;
  for (const im of images) {
    if (!im || !IMAGE_MIMES.has(im.mime) || typeof im.data !== "string" || !/^[A-Za-z0-9+/=]+$/.test(im.data))
      return "사진 형식이 올바르지 않습니다.";
    total += im.data.length;
  }
  if (total > 3_800_000) return "사진 용량이 너무 큽니다. 장수를 줄여 주세요.";
  return images as ImageInput[];
}

// 답지 사진 → AI가 정답표 초안 작성 (등록 전에 사람이 확인)
export async function extractAnswersAction(images: ImageInput[]): Promise<{ sections: SectionInput[] } | { error: string }> {
  const checked = checkImages(images);
  if (typeof checked === "string") return { error: checked };
  if (checked.length === 0) return { error: "사진을 먼저 선택해 주세요." };
  await ensureSchema();
  const userId = await ensureUserId();
  if (!(await isAdmin()) && !(await aiQuota(userId, "extract")))
    return { error: "오늘 사진 읽기 횟수를 다 썼습니다. 내일 다시 시도하거나 직접 입력해 주세요." };
  try {
    const key = await extractAnswerKey(checked);
    const sections = key.sections
      .filter((s) => s.items.length > 0)
      .map((s): SectionInput => {
        const items = [...s.items].sort((a, b) => a.number - b.number);
        const start = items[0].number;
        const byNum = new Map(items.map((it) => [it.number, it]));
        const tokens: string[] = [];
        for (let n = start; n <= items[items.length - 1].number; n++) {
          const it = byNum.get(n);
          const v = (it?.value ?? "").replace(/\s+/g, "");
          if (!it || it.kind === "essay" || !v) tokens.push("-");
          else if (it.kind === "choice") tokens.push(/^[1-5]$/.test(v) ? v : `=${v}`);
          else if (it.kind === "multi") tokens.push(`?${v}`);
          else tokens.push(/^[1-5]$/.test(v) ? `=${v}` : v);
        }
        return { name: s.name.slice(0, 60), start, compact: false, answers: tokens.join(" ") };
      });
    if (sections.length === 0) return { error: "사진에서 정답을 찾지 못했습니다. 더 선명하게 다시 찍어 주세요." };
    return { sections };
  } catch (e) {
    if (e instanceof AiUnavailable) return { error: "사진 읽기(AI)가 아직 꺼져 있습니다. 정답을 직접 입력해 주세요." };
    console.error("extract failed", e);
    return { error: "사진을 읽지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}

export async function createBookAction(input: {
  title: string;
  subject: string;
  category: string;
  publisher: string;
  year: string;
  sections: SectionInput[];
  images?: ImageInput[];
}): Promise<{ error: string } | void> {
  const title = String(input.title ?? "").trim().slice(0, 80);
  const subject = String(input.subject ?? "").trim().slice(0, 40);
  const category = String(input.category ?? "");
  const publisher = String(input.publisher ?? "").trim().slice(0, 40);
  const year = /^\d{4}$/.test(String(input.year)) ? Number(input.year) : null;
  if (!title || !subject) return { error: "문제집 이름과 과목을 입력해 주세요." };
  if (!isCategory(category)) return { error: "분류(수학·과학탐구 등)를 골라 주세요." };
  if (!Array.isArray(input.sections) || input.sections.length === 0 || input.sections.length > 80)
    return { error: "단원을 1개 이상 입력해 주세요." };
  const images = checkImages(input.images);
  if (typeof images === "string") return { error: images };

  const parsed: { name: string; qs: ParsedQ[] }[] = [];
  for (const s of input.sections) {
    const name = String(s.name ?? "").trim().slice(0, 60);
    const start = Number.isInteger(s.start) && s.start >= 0 && s.start < 100000 ? s.start : 1;
    const qs = parseAnswers(String(s.answers ?? "").slice(0, 20000), start, !!s.compact);
    if (!name) return { error: "단원 이름이 비어 있는 곳이 있습니다." };
    if (qs.length === 0) return { error: `'${name}' 단원에 정답이 없습니다.` };
    if (qs.length > 400) return { error: `'${name}' 단원의 문항이 너무 많습니다 (최대 400).` };
    if (qs.some((q) => q.answer === "" || q.answer.length > 60))
      return { error: `'${name}' 단원에 비어 있거나 너무 긴 정답이 있습니다.` };
    parsed.push({ name, qs });
  }

  await ensureSchema();
  const userId = await ensureUserId();
  const admin = await isAdmin();
  const [{ n }] = await sql`select count(*)::int as n from books where created_by = ${userId} and status = 'pending'`;
  if (!admin && n >= 10) return { error: "검토 대기 중인 문제집이 너무 많습니다. 검토 후 다시 등록해 주세요." };

  const bookId = await sql.begin(async (tx) => {
    const [b] = await tx`
      insert into books (title, subject, category, publisher, year, status, created_by)
      values (${title}, ${subject}, ${category}, ${publisher}, ${year}, ${admin ? "approved" : "pending"}, ${userId})
      returning id`;
    for (let i = 0; i < parsed.length; i++) {
      const [sec] = await tx`
        insert into sections (book_id, name, ord) values (${b.id}, ${parsed[i].name}, ${i}) returning id`;
      await tx`insert into questions ${tx(
        parsed[i].qs.map((q, j) => ({ section_id: sec.id, label: q.label, ord: j, kind: q.kind, answer: q.answer })),
      )}`;
    }
    for (const im of images)
      await tx`insert into uploads (book_id, mime, data) values (${b.id}, ${im.mime}, ${Buffer.from(im.data, "base64")})`;
    return b.id as number;
  });
  revalidatePath("/", "layout");
  redirect(`/books/${bookId}`);
}

export async function feedbackAction(body: string, page: string): Promise<{ ok: boolean }> {
  const text = String(body ?? "").trim().slice(0, 2000);
  if (!text) return { ok: false };
  await ensureSchema();
  const userId = await getUserId();
  await sql`insert into feedback (user_id, body, page) values (${userId}, ${text}, ${String(page ?? "").slice(0, 200)})`;
  return { ok: true };
}

// ── 관리자 ──
async function requireAdmin() {
  if (!(await isAdmin())) throw new Error("권한이 없습니다.");
  await ensureSchema();
}

export async function adminLoginAction(formData: FormData) {
  const token = adminToken();
  const input = String(formData.get("password") ?? "").trim();
  const expected = adminPassword();
  const ok = !!expected && input.length === expected.length && timingSafeEqual(Buffer.from(input), Buffer.from(expected));
  if (token && ok) {
    (await cookies()).set("admin", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
  }
  redirect(ok ? "/admin" : "/admin?error=1");
}

export async function approveBookAction(formData: FormData) {
  await requireAdmin();
  await sql`update books set status = 'approved' where id = ${Number(formData.get("id"))}`;
  revalidatePath("/", "layout");
}

export async function deleteBookAction(formData: FormData) {
  await requireAdmin();
  await sql`delete from books where id = ${Number(formData.get("id"))}`;
  revalidatePath("/", "layout");
}

export async function setCategoryAction(formData: FormData) {
  await requireAdmin();
  const category = String(formData.get("category"));
  if (!isCategory(category)) return;
  await sql`update books set category = ${category} where id = ${Number(formData.get("id"))}`;
  revalidatePath("/", "layout");
}

// 비밀번호를 잊은 학생: 임시 비밀번호를 만들어 관리자에게 보여준다.
export async function resetPasswordAction(username: string): Promise<{ message: string }> {
  await requireAdmin();
  const name = String(username ?? "").trim();
  const [u] = await sql`select id from users where lower(username) = lower(${name})`;
  if (!u) return { message: "그런 아이디가 없어요." };
  const temp = randomBytes(6).toString("base64url").replace(/[-_]/g, "x");
  await sql`update users set password_hash = ${await hashPassword(temp)} where id = ${u.id}`;
  return { message: `'${name}'의 임시 비밀번호: ${temp} (학생에게 전달하고, 로그인 후 '비밀번호 바꾸기'로 직접 바꾸라고 알려 주세요)` };
}

// 신고 처리: 정답 고치기, 해결 표시
export async function fixAnswerAction(questionId: number, answer: string, points: string): Promise<{ message: string }> {
  await requireAdmin();
  const a = String(answer ?? "").trim().slice(0, 60);
  const pts = String(points ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 8);
  const [q] = await sql<{ kind: string }[]>`select kind from questions where id = ${questionId}`;
  if (!q) return { message: "문항이 없습니다." };
  if (q.kind === "essay" ? pts.length === 0 : !a) return { message: "내용이 비어 있습니다." };
  if (q.kind === "essay") await sql`update questions set points = ${JSON.stringify(pts)} where id = ${questionId}`;
  else await sql`update questions set answer = ${a} where id = ${questionId}`;
  revalidatePath("/", "layout");
  return { message: "저장했어요. (이미 채점된 기록은 그대로입니다)" };
}

export async function resolveReportAction(formData: FormData) {
  await requireAdmin();
  await sql`update reports set status = 'resolved' where id = ${Number(formData.get("id"))}`;
  revalidatePath("/admin");
}

// 해설 이미지 팩 가져오기 (여러 번에 나눠 호출): items = [{s: 단원 순서, label, mime, data(base64)}]
export async function importSolutionsAction(title: string, items: { s: number; label: string; mime: string; data: string }[]): Promise<{ saved: number; missing: number; error?: string }> {
  await requireAdmin();
  const [book] = await sql`select id from books where title = ${title}`;
  if (!book) return { saved: 0, missing: items.length, error: `'${title}' 문제집이 없어요. 먼저 문제집 데이터를 올려 주세요.` };
  const qs = await sql<{ id: number; ord: number; label: string }[]>`
    select q.id, s.ord, q.label from questions q join sections s on s.id = q.section_id where s.book_id = ${book.id}`;
  const key = (s: number, l: string) => `${s}|${l}`;
  const idOf = new Map(qs.map((q) => [key(q.ord, q.label), q.id]));
  let missing = 0;
  const rows: { question_id: number; mime: string; data: Buffer }[] = [];
  const seen = new Set<number>();
  for (const it of items.slice(0, 100)) {
    const qid = idOf.get(key(it.s, it.label));
    if (!qid || seen.has(qid) || !/^image\/(webp|jpeg|png)$/.test(it.mime) || !/^[A-Za-z0-9+/=]+$/.test(it.data)) { missing++; continue; }
    seen.add(qid);
    rows.push({ question_id: qid, mime: it.mime, data: Buffer.from(it.data, "base64") });
  }
  // 한 번의 쿼리로 저장 (서버와 DB가 멀어도 빠르게)
  if (rows.length)
    await sql`insert into solutions ${sql(rows)}
              on conflict (question_id) do update set mime = excluded.mime, data = excluded.data`;
  return { saved: rows.length, missing };
}

export async function removeSolutionsAction(formData: FormData) {
  await requireAdmin();
  await sql`delete from solutions where question_id in (
    select q.id from questions q join sections s on s.id = q.section_id where s.book_id = ${Number(formData.get("id"))})`;
  revalidatePath("/admin");
}

type ImportQuestion = { label: string; kind: string; answer: string; ref?: string; points?: string[] };
type ImportBook = {
  title: string;
  subject: string;
  category: string;
  publisher?: string;
  year?: number | null;
  sections: { grp?: string; name: string; note?: string; questions: ImportQuestion[] }[];
};

// 운영자가 만든 문제집 데이터(JSON)를 가져온다. 같은 제목이 있으면 교체 (그 문제집의 채점 기록도 함께 지워짐).
export async function importBookAction(json: string): Promise<{ message: string }> {
  await requireAdmin();
  let b: ImportBook;
  try {
    b = JSON.parse(json);
  } catch {
    return { message: "JSON 형식이 아닙니다." };
  }
  const kinds = new Set(["choice", "short", "self", "essay"]);
  if (!b?.title || !b.subject || !isCategory(b.category) || !Array.isArray(b.sections) || b.sections.length === 0)
    return { message: "title, subject, category, sections가 필요합니다." };
  for (const s of b.sections)
    if (!s.name || !Array.isArray(s.questions) || s.questions.some((q) => !q.label || !kinds.has(q.kind) || !q.answer))
      return { message: `단원 '${s.name}'의 형식이 올바르지 않습니다.` };

  const total = await sql.begin(async (tx) => {
    await tx`delete from books where title = ${b.title}`;
    const [row] = await tx`
      insert into books (title, subject, category, publisher, year, status)
      values (${b.title}, ${b.subject}, ${b.category}, ${b.publisher ?? ""}, ${b.year ?? null}, 'approved') returning id`;
    let count = 0;
    for (const [i, s] of b.sections.entries()) {
      const [sec] = await tx`
        insert into sections (book_id, grp, name, ord, note)
        values (${row.id}, ${s.grp ?? ""}, ${s.name}, ${i}, ${s.note ?? ""}) returning id`;
      await tx`insert into questions ${tx(
        s.questions.map((q, j) => ({
          section_id: sec.id, label: q.label, ord: j, kind: q.kind, answer: q.answer, ref: q.ref ?? "",
          points: Array.isArray(q.points) ? JSON.stringify(q.points.map(String).slice(0, 8)) : "",
        })),
      )}`;
      count += s.questions.length;
    }
    return count;
  });
  revalidatePath("/", "layout");
  return { message: `'${b.title}' 등록 완료: ${b.sections.length}개 단원, ${total}문항` };
}

export async function summarizeFeedbackAction(days: number): Promise<{ summary?: FeedbackSummary; count: number; error?: string }> {
  await requireAdmin();
  const d = Math.max(1, Math.min(90, Math.round(Number(days) || 7)));
  const rows = await sql<{ body: string; page: string; created_at: Date }[]>`
    select body, page, created_at from feedback where created_at > now() - make_interval(days => ${d}) order by id desc limit 300`;
  if (rows.length === 0) return { count: 0 };
  try {
    const summary = await summarizeFeedback(
      rows.map((r) => ({ body: r.body, page: r.page, at: r.created_at.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) })),
    );
    return { summary, count: rows.length };
  } catch (e) {
    if (e instanceof AiUnavailable) return { count: rows.length, error: "ANTHROPIC_API_KEY가 설정되지 않아 요약할 수 없습니다." };
    console.error("summary failed", e);
    return { count: rows.length, error: "요약에 실패했습니다." };
  }
}
