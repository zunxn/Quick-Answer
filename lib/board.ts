export const BOARDS = {
  study: "공부",
  question: "질문",
  free: "자유",
  info: "정보",
} as const;
export type BoardKey = keyof typeof BOARDS;
export const isBoard = (b: unknown): b is BoardKey => typeof b === "string" && b in BOARDS;

export const EVENT_KINDS = ["시험", "수행평가", "과제", "행사", "기타"] as const;

export const BEST_LIKES = 5; // 추천 5개 이상 → 개념글

export function dday(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date + "T00:00:00+09:00") : date;
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }) + "T00:00:00+09:00");
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  return diff === 0 ? "D-DAY" : diff > 0 ? `D-${diff}` : `D+${-diff}`;
}

export const ago = (d: Date) => {
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return d.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });
};

// 표시 이름: 관리자 / 회원 아이디 / 비회원 닉네임(식별 꼬리표)
export function whoName(r: { by_admin: boolean; author?: string | null; nickname?: string | null; ip_hash?: string | null }) {
  if (r.by_admin) return "관리자";
  if (r.author) return r.author;
  return `${r.nickname || "익명"}${r.ip_hash ? `(${r.ip_hash.slice(0, 4)})` : ""}`;
}

// 금지어: 띄어쓰기·기호를 끼워 넣어도 걸러지도록 글자만 남겨서 비교
export const BLOCKED_WORDS = ["개추"];
export const BLOCKED_MSG = "쓸 수 없는 단어(개추)가 들어 있어요.";
export function hasBlockedWord(...texts: string[]): boolean {
  const t = texts.join(" ").normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");
  return BLOCKED_WORDS.some((w) => t.includes(w));
}
