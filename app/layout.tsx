import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { connection } from "next/server";
import "./globals.css";
import FeedbackWidget from "./ui/FeedbackWidget";
import InstallPrompt from "./ui/InstallPrompt";
import { ensureSchema } from "@/lib/migrate";
import { currentUser } from "@/lib/user";

export const metadata: Metadata = {
  title: "빠른답지 — 한 번에 풀고, 한 번에 채점",
  description: "답만 따다닥 입력하면 바로 채점. 정답은 숨기고 틀린 번호만 알려주고, 오답 복습과 해설, 시험 대비까지.",
  appleWebApp: { capable: true, title: "빠른답지", statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2456e6" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection(); // 모든 페이지는 요청 시점에 렌더링 (빌드 때 DB에 접속하지 않음)
  await ensureSchema(); // 배포 후 첫 요청에서 DB 구조를 최신으로
  const me = await currentUser();
  return (
    <html lang="ko">
      <body>
        <header className="top">
          <Link href="/" className="logo">
            빠른답지
          </Link>
          <nav>
            <Link href="/me">내 학습</Link>
            <Link href="/exam">시험 대비</Link>
            <Link href="/board">갤러리</Link>
            <Link href="/login">{me?.username ?? "로그인"}</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-foot">
          <span>빠른답지 베타</span>
          <Link href="/privacy">개인정보 안내</Link>
          <Link href="/register">문제집 등록</Link>
        </footer>
        <InstallPrompt />
        <FeedbackWidget />
      </body>
    </html>
  );
}
