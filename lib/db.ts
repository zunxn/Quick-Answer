import postgres from "postgres";
import { SCHEMA } from "./schema";

type Sql = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __sql?: Sql; __schema?: Promise<void> | null };

// prepare:false — Supabase 커넥션 풀러(transaction mode)와 호환
const raw: Sql =
  g.__sql ??
  (g.__sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 5, onnotice: () => {} }));

// 배포 후 첫 쿼리 전에 스키마를 최신으로 맞춘다. 여러 서버가 동시에 실행해도 잠금으로 순서대로 돈다.
export function ensureSchema(): Promise<void> {
  g.__schema ??= raw
    .begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(7212026)`;
      await tx.unsafe(SCHEMA);
    })
    .then(() => undefined)
    .catch((e) => {
      g.__schema = null;
      throw e;
    });
  return g.__schema;
}

// 모든 쿼리가 스키마 준비를 기다린 뒤 실행되도록 감싼다.
export const sql: Sql = new Proxy(raw, {
  apply(target, thisArg, args) {
    // sql`...` (태그 템플릿 쿼리)만 스키마 준비를 기다린다. sql(rows) 같은 도우미 호출은 그대로 통과.
    const tagged = Array.isArray(args[0]) && "raw" in (args[0] as object);
    if (!tagged) return Reflect.apply(target, thisArg, args);
    return ensureSchema().then(() => Reflect.apply(target, thisArg, args));
  },
  get(target, prop, receiver) {
    if (prop === "begin" || prop === "unsafe")
      return (...args: unknown[]) =>
        ensureSchema().then(() => (target[prop] as (...a: unknown[]) => unknown)(...args));
    return Reflect.get(target, prop, receiver);
  },
});
