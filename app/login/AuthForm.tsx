"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction, signupAction } from "../auth-actions";

export default function AuthForm({ mode, next }: { mode: "login" | "signup"; next: string }) {
  const signup = mode === "signup";
  const [state, action, pending] = useActionState(signup ? signupAction : loginAction, undefined);
  return (
    <form action={action} className="form narrow">
      <h1>{signup ? "회원가입" : "로그인"}</h1>
      <p className="muted small">
        {signup
          ? <>아이디와 비밀번호만 받아요. 실명·전화번호는 아이디로 쓰지 마세요. 지금까지 이 기기에서 푼 기록은 새 계정으로 옮겨져요. <Link href="/privacy">개인정보 안내</Link></>
          : "로그인하면 다른 기기에서도 오답 기록이 이어져요. 로그인 없이도 채점은 할 수 있어요."}
      </p>
      <input type="hidden" name="next" value={next} />
      <input name="username" placeholder="아이디 (3~20자)" autoComplete="username" required autoFocus defaultValue={state?.username ?? ""} key={state?.username ?? ""} />
      <input name="password" type="password" placeholder="비밀번호 (6자 이상)" autoComplete={signup ? "new-password" : "current-password"} required />
      {signup && <input name="password2" type="password" placeholder="비밀번호 확인" autoComplete="new-password" required />}
      {state?.error && <p className="error">{state.error}</p>}
      <button className="btn primary" disabled={pending}>{pending ? "처리 중…" : signup ? "가입하기" : "로그인"}</button>
      <p className="muted small">
        {signup ? (
          <>이미 계정이 있나요? <Link href={`/login?next=${encodeURIComponent(next)}`}>로그인</Link></>
        ) : (
          <>처음이세요? <Link href={`/login?mode=signup&next=${encodeURIComponent(next)}`}>회원가입</Link></>
        )}
      </p>
      <p className="muted small">비밀번호를 잊으면 의견 보내기로 아이디를 알려 주세요. 운영자가 확인 후 도와드려요.</p>
    </form>
  );
}
