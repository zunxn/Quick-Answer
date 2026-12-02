"use client";

import { useState, useTransition } from "react";
import { fixAnswerAction, resolveReportAction } from "../actions";

export type ReportRow = {
  id: number;
  question_id: number;
  kind: string;
  kind_text: string;
  body: string;
  created_at: string;
  title: string;
  section: string;
  label: string;
  qkind: string;
  answer: string;
  points: string[];
  ref: string;
};

export default function Reports({ rows }: { rows: ReportRow[] }) {
  if (rows.length === 0) return <p className="muted">들어온 신고가 없어요.</p>;
  return (
    <ul className="list">
      {rows.map((r) => <ReportItem key={r.id} r={r} />)}
    </ul>
  );
}

function ReportItem({ r }: { r: ReportRow }) {
  const [answer, setAnswer] = useState(r.answer);
  const [points, setPoints] = useState(r.points.join("\n"));
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const essay = r.qkind === "essay";
  return (
    <li className="card">
      <strong>{r.title} — {r.section} {r.label}번 <span className="tag warn">{r.kind_text}</span></strong>
      <span className="muted small">{r.created_at} · {r.ref}</span>
      {r.body && <p className="report-body">“{r.body}”</p>}
      <label className="fields wide">
        {essay ? "채점 포인트 (한 줄에 하나)" : "현재 정답 (여러 답 허용은 | 로 구분)"}
        {essay ? (
          <textarea rows={4} value={points} onChange={(e) => setPoints(e.target.value)} />
        ) : (
          <input value={answer} onChange={(e) => setAnswer(e.target.value)} />
        )}
      </label>
      <div className="row">
        <button className="btn primary" disabled={pending} onClick={() => start(async () => setMsg((await fixAnswerAction(r.question_id, answer, points)).message))}>
          고쳐서 저장
        </button>
        <form action={resolveReportAction}>
          <input type="hidden" name="id" value={r.id} />
          <button className="btn">해결 완료</button>
        </form>
      </div>
      {msg && <p className="info">{msg}</p>}
    </li>
  );
}
