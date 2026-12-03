"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { banAuthorAction, commentAction, deleteCommentAction, deletePostAction, likeAction, reportPostAction } from "../../board-actions";

type C = { id: number; parent: number | null; body: string; deleted: boolean; who: string; when: string; mine: boolean };

export default function PostActions(props: { postId: number; likes: number; liked: boolean; canDelete: boolean; admin: boolean; meId: string | null; member: boolean; canWrite: boolean; gateDone: number; comments: C[] }) {
  const router = useRouter();
  const [likes, setLikes] = useState(props.likes);
  const [liked, setLiked] = useState(props.liked);
  const [text, setText] = useState("");
  const [nick, setNick] = useState("");
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [reply, setReply] = useState("");
  const tops = props.comments.filter((c) => !c.parent);
  const repliesOf = (id: number) => props.comments.filter((c) => c.parent === id);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const run = (f: () => Promise<void>) => start(async () => { await f(); router.refresh(); });

  const Comment = ({ c }: { c: C }) =>
    c.deleted ? (
      <span className="muted small">삭제된 댓글이에요.</span>
    ) : (
      <>
        <span className="muted small">{c.parent && "↳ "}<b>{c.who}</b> · {c.when}</span>
        <p>{c.body}</p>
        <span className="row">
          {props.canWrite && <button className="linkbtn" onClick={() => { setReplyTo(c.parent ?? c.id); setReply(""); }}>답글</button>}
          {(c.mine || props.admin) && <button className="linkbtn" onClick={() => confirm("댓글을 삭제할까요?") && run(async () => { await deleteCommentAction(c.id); })}>삭제</button>}
          {props.admin && !c.mine && <button className="linkbtn" onClick={() => confirm("이 댓글 작성자의 글쓰기를 막을까요?") && start(async () => setMsg((await banAuthorAction({ commentId: c.id })).message))}>작성자 차단</button>}
          {!c.mine && <button className="linkbtn" onClick={() => {
            const reason = prompt("신고 이유를 적어 주세요");
            if (reason !== null) start(async () => setMsg((await reportPostAction({ commentId: c.id }, reason)).message));
          }}>신고</button>}
        </span>
      </>
    );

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
        {props.admin && (
          <button className="btn ghost" disabled={pending} onClick={() => {
            if (confirm("이 글 작성자의 글쓰기를 막을까요?")) start(async () => setMsg((await banAuthorAction({ postId: props.postId })).message));
          }}>작성자 차단</button>
        )}
      </div>
      {msg && <p className="info center-text">{msg}</p>}

      <h2>댓글 {props.comments.filter((c) => !c.deleted).length}</h2>
      <ul className="comments">
        {tops.map((c) => {
          const rs = repliesOf(c.id);
          if (c.deleted && rs.every((r) => r.deleted)) return null;
          return (
            <li key={c.id}>
              <Comment c={c} />
              {rs.length > 0 && (
                <ul className="replies">
                  {rs.map((r) => (r.deleted ? null : <li key={r.id}><Comment c={r} /></li>))}
                </ul>
              )}
              {replyTo === c.id && (
                <div className="form replybox">
                  {!props.member && !props.admin && (
                    <input value={nick} onChange={(e) => setNick(e.target.value)} placeholder="닉네임 (비우면 익명)" maxLength={12} className="nick" aria-label="닉네임" />
                  )}
                  <textarea rows={2} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={`${c.deleted ? "댓글" : c.who}에게 답글`} autoFocus />
                  <div className="row">
                    <button className="btn primary" disabled={pending || !reply.trim()} onClick={() => run(async () => {
                      const r = await commentAction(props.postId, reply, nick, c.id);
                      if (r.error) setMsg(r.error); else { setReply(""); setReplyTo(null); }
                    })}>답글 등록</button>
                    <button className="btn ghost" onClick={() => { setReplyTo(null); setReply(""); }}>취소</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {props.canWrite ? (
      <div className="form">
        {!props.member && !props.admin && (
          <input value={nick} onChange={(e) => setNick(e.target.value)} placeholder="닉네임 (비우면 익명)" maxLength={12} className="nick" aria-label="닉네임" />
        )}
        <textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="댓글 쓰기 (따뜻하게!)" />
        <button className="btn primary" disabled={pending || !text.trim()} onClick={() => run(async () => {
          const r = await commentAction(props.postId, text, nick);
          if (r.error) setMsg(r.error); else setText("");
        })}>댓글 등록</button>
      </div>
      ) : (
        <p className="empty small">
          댓글은 오늘 채점을 2번 하면 쓸 수 있어요 (10문항 이상, 정답률 60% 이상). <b>오늘 {props.gateDone}/2번 완료</b>
          <br /><Link href="/">채점하러 가기 →</Link>
        </p>
      )}
    </>
  );
}
