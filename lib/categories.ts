export const CATEGORIES = [
  { key: "수학", icon: "∑", desc: "수학 · 미적분 · 확률과 통계 · 기하" },
  { key: "과학탐구", icon: "⚛", desc: "물리 · 화학 · 생명과학 · 지구과학" },
  { key: "사회탐구", icon: "🌏", desc: "사회문화 · 생활과 윤리 · 한국지리 등" },
  { key: "국어", icon: "가", desc: "문학 · 독서 · 언어와 매체" },
  { key: "영어", icon: "A", desc: "독해 · 어법 · 듣기" },
] as const;

export type Category = (typeof CATEGORIES)[number]["key"];
export const isCategory = (c: unknown): c is Category => CATEGORIES.some((x) => x.key === c);
