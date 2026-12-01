import { readFileSync } from "node:fs";
// lib/schema.ts 안의 SQL 문자열을 꺼낸다 (스크립트들이 같은 스키마를 쓰도록)
export function schemaText() {
  const src = readFileSync(new URL("../lib/schema.ts", import.meta.url), "utf8");
  return src.slice(src.indexOf("String.raw`") + "String.raw`".length, src.lastIndexOf("`"));
}
