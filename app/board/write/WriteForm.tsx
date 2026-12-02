"use client";

import { useActionState } from "react";
import { writePostAction } from "../../board-actions";
import { BOARDS } from "@/lib/board";

export default function WriteForm({ admin, board }: { admin: boolean; board: string }) {
  const [state, action, pending] = useActionState(writePostAction, undefined);
  return (
    <form action={action} className="form">
      <div className="row">
        <select name="board" defaultValue={board in BOARDS ? board : ""} aria-label="말머리">
          <option value="" disabled>말머리</option>
          {Object.entries(BOARDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {admin && (
          <label className="check"><input type="checkbox" name="notice" /> 전체 공지로 올리기</label>
        )}
      </div>
      <input name="title" placeholder="제목" maxLength={80} required />
      <textarea name="body" rows={12} maxLength={5000} placeholder="내용 (개인정보·욕설·저격 금지)" required />
      {state?.error && <p className="error">{state.error}</p>}
      <button className="btn primary big" disabled={pending}>{pending ? "올리는 중…" : "올리기"}</button>
    </form>
  );
}
