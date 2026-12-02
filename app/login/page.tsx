import Link from "next/link";
import { currentUser } from "@/lib/user";
import { logoutAction } from "../auth-actions";
import AuthForm from "./AuthForm";
import ChangePassword from "./ChangePassword";

export const metadata = { title: "로그인 — 빠른답지" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string; next?: string }> }) {
  const sp = await searchParams;
  const me = await currentUser();
  if (me?.username)
    return (
      <div className="form narrow">
        <h1>{me.username}님</h1>
        <p className="muted">로그인되어 있어요. 다른 기기에서도 같은 아이디로 로그인하면 기록이 이어져요.</p>
        <Link className="btn" href="/me">내 학습 보기</Link>
        <ChangePassword />
        <form action={logoutAction}><button className="btn ghost">로그아웃</button></form>
      </div>
    );
  return <AuthForm mode={sp.mode === "signup" ? "signup" : "login"} next={sp.next ?? "/"} />;
}
