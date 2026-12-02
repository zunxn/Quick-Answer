"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { commentAction, deleteCommentAction, deletePostAction, likeAction, reportPostAction } from "../../board-actions";

type C = { id: number; body: string; deleted: boolean; who: string; when: string; mine: boolean };

export default function PostActions(props: { postId: number; likes: number; liked: boolean; canDelete: boolean; admin: boolean; meId: string | null; comments: C[] }) {
  const router = useRouter();
  const [likes, setLikes] = useState(props.likes);
  const [liked, setLiked] = useState(props.liked);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const run = (f: () => Promise<void>) => start(async () => { await f(); router.refresh(); });

  return (
    <>
      <div className="row center">
        <button className={`btn ${liked ? "okb" : ""}`} disabled={pending || liked} onClick={() => start(async () => {
          const r = await likeAction(props.postId);
          if (r.error) setMsg(r.error); else { setLikes(r.likes ?? likes); setLiked(true); }
        })}>👍 추천 {likes}</button>
        <button className="btn ghost" disabled={pending} onClick={() => {
          const reason = prompt("신고 이유를 적어 주세요 (욕설, 저격, 개인정보 등)");
          if (reason !== null) start(async () => setMsg((await reportPostAction({ postId: props.postId }, reason)).message));
        }}>신고</button>
        {props.canDelete && (
          <button className="btn ghost" disabled={pending} onClick={() => {
            if (confirm("이 글을 삭제할까요?")) start(async () => { await deletePostAction(props.postId); router.push("/board"); });
          }}>삭제</button>
        )}
      </div>
      {msg && <p className="info center-text">{msg}</p>}

      <h2>댓글 {props.comments.filter((c) => !c.deleted).length}</h2>
      <ul className="comments">
        {props.comments.map((c) => (
          <li key={c.id}>
            {c.deleted ? <span className="muted small">삭제된 댓글이에요.</span> : (
              <>
                <span className="muted small"><b>{c.who}</b> · {c.when}</span>
                <p>{c.body}</p>
                <span className="row">
                  {(c.mine || props.admin) && <button className="linkbtn" onClick={() => confirm("댓글을 삭제할까요?") && run(async () => { await deleteCommentAction(c.id); })}>삭제</button>}
                  {!c.mine && <button className="linkbtn" onClick={() => {
                    const reason = prompt("신고 이유를 적어 주세요");
                    if (reason !== null) start(async () => setMsg((await reportPostAction({ commentId: c.id }, reason)).message));
                  }}>신고</button>}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="form">
        <textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="댓글 쓰기 (따뜻하게!)" />
        <button className="btn primary" disabled={pending || !text.trim()} onClick={() => run(async () => {
          const r = await commentAction(props.postId, text);
          if (r.error) setMsg(r.error); else setText("");
        })}>댓글 등록</button>
      </div>
    </>
  );
}
