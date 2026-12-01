"use client";

import { useState, useTransition } from "react";
import { importBookAction, resetPasswordAction, summarizeFeedbackAction } from "../actions";
import type { FeedbackSummary } from "@/lib/ai";

export function ImportBook() {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="secbox">
      <strong>문제집 데이터 가져오기</strong>
      <p className="muted small">Claude가 만들어 준 문제집 파일(.json)을 올리면 바로 공개됩니다. 같은 제목이 있으면 교체되고, 그 문제집의 채점 기록은 지워집니다.</p>
      <input
        type="file"
        accept=".json,application/json"
        disabled={pending}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setMsg("");
          start(async () => {
            const r = await importBookAction(await f.text());
            setMsg(r.message);
          });
        }}
      />
      {pending && <p className="muted small">가져오는 중…</p>}
      {msg && <p className="info">{msg}</p>}
    </div>
  );
}

export function FeedbackReport() {
  const [days, setDays] = useState(7);
  const [res, setRes] = useState<{ summary?: FeedbackSummary; count: number; error?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="secbox">
      <div className="row between">
        <strong>AI 피드백 보고서</strong>
        <span className="row">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="기간">
            <option value={1}>오늘</option>
            <option value={7}>최근 7일</option>
            <option value={30}>최근 30일</option>
          </select>
          <button className="btn primary" disabled={pending} onClick={() => start(async () => setRes(await summarizeFeedbackAction(days)))}>
            {pending ? "분석 중…" : "요약하기"}
          </button>
        </span>
      </div>
      {res && res.count === 0 && <p className="muted">이 기간에 들어온 의견이 없습니다.</p>}
      {res?.error && <p className="error">{res.error}</p>}
      {res?.summary && (
        <div className="report">
          <p className="muted small">의견 {res.count}개 분석</p>
          <p>{res.summary.summary}</p>
          {res.summary.themes.length > 0 && (
            <>
              <h3>주요 의견</h3>
              <ul>{res.summary.themes.map((t, i) => <li key={i}><b>{t.title}</b> ({t.count}건) — {t.detail}</li>)}</ul>
            </>
          )}
          {res.summary.requested_books.length > 0 && (
            <>
              <h3>요청된 문제집</h3>
              <p>{res.summary.requested_books.join(", ")}</p>
            </>
          )}
          {res.summary.suggestions.length > 0 && (
            <>
              <h3>다음에 할 일</h3>
              <ol>{res.summary.suggestions.map((s, i) => <li key={i}>{s}</li>)}</ol>
            </>
          )}
          <p className="muted small">이 보고서를 복사해서 Claude에게 보내면 개선 방향을 같이 논의할 수 있어요.</p>
        </div>
      )}
    </div>
  );
}

export function ResetPassword() {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="secbox">
      <strong>학생 비밀번호 초기화</strong>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="아이디" aria-label="아이디" />
        <button className="btn" disabled={pending || !name.trim()} onClick={() => start(async () => setMsg((await resetPasswordAction(name)).message))}>
          임시 비밀번호 만들기
        </button>
      </div>
      {msg && <p className="info">{msg}</p>}
    </div>
  );
}
