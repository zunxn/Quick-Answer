"use client";

import { useActionState } from "react";
import { changePasswordAction } from "../auth-actions";

export default function ChangePassword() {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  return (
    <details className="help">
      <summary>비밀번호 바꾸기</summary>
      <form action={action} className="form">
        <input name="current" type="password" placeholder="지금 비밀번호 (임시 비밀번호)" autoComplete="current-password" required />
        <input name="next" type="password" placeholder="새 비밀번호 (6자 이상)" autoComplete="new-password" required />
        <input name="next2" type="password" placeholder="새 비밀번호 확인" autoComplete="new-password" required />
        {state?.error && <p className="error">{state.error}</p>}
        {state?.ok && <p className="info">바꿨어요. 새 비밀번호도 운영자는 알 수 없어요.</p>}
        <button className="btn primary" disabled={pending}>바꾸기</button>
      </form>
    </details>
  );
}
