"use client";

import Link from "next/link";
import { useEffect } from "react";

// 해설 이미지 보기 (회원 전용)
export default function SolutionModal({ qid, label, member, onClose }: { qid: number; label: string; member: boolean; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${label}번 해설`}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <strong>{label}번 해설</strong>
          <span className="row">
            {member && <a className="btn ghost" href={`/solutions/${qid}`} target="_blank" rel="noopener">크게 보기</a>}
            <button className="btn ghost" onClick={onClose}>닫기</button>
          </span>
        </div>
        {member ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="solimg" src={`/solutions/${qid}`} alt={`${label}번 해설`} />
        ) : (
          <p className="empty">해설은 로그인한 회원만 볼 수 있어요. <Link href="/login">로그인 →</Link></p>
        )}
      </div>
    </div>
  );
}
