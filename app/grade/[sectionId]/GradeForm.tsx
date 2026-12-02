"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  checklistAction,
  gradeAction,
  gradeEssayAction,
  revealAction,
  selfMarkAction,
  type EssayResult,
  type GradeResult,
} from "../../actions";
import { markAction, reportAction } from "../../study-actions";
import { REPORT_KINDS } from "@/lib/reports";
import SolutionModal from "../../ui/SolutionModal";

type Kind = "choice" | "short" | "self" | "essay";
type Q = { id: number; label: string; kind: Kind };
type Field = HTMLInputElement | HTMLTextAreaElement;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// 단답형·서술형 입력용 기호 버튼
const KEYS = ["○", "×", "√", "π", "²", "³", "^", "/", "≤", "≥", "<", ">", "∞", "±", "·", "→", "ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "㉠", "㉡", "㉢", "(가)", "(나)", "(다)", ","];

const VERDICT_TEXT = { correct: "맞음", partial: "부분 정답", wrong: "틀림" } as const;

export default function GradeForm({
  sectionId,
  questions,
  initialRetry,
  aiOn,
  markedIds,
  member,
}: {
  sectionId: number;
  questions: Q[];
  initialRetry: boolean;
  aiOn: boolean;
  markedIds: number[];
  member: boolean;
}) {
  const [solOpen, setSolOpen] = useState<Q | null>(null);
  const [marked, setMarked] = useState<Set<number>>(() => new Set(markedIds));
  const [reportOpen, setReportOpen] = useState(false);
  const [report, setReport] = useState({ qid: 0, kind: "answer", body: "" });
  const [reportMsg, setReportMsg] = useState("");
  const [active, setActive] = useState<Q[]>(questions); // 지금 풀고 있는 문항들
  const [isRetry, setIsRetry] = useState(initialRetry);
  const [values, setValues] = useState<Record<number, string>>({});
  const [result, setResult] = useState<GradeResult | null>(null);
  const [answers, setAnswers] = useState<Record<number, string> | null>(null);
  const [essay, setEssay] = useState<Record<number, EssayResult | "pending">>({});
  const [checks, setChecks] = useState<Record<number, number[]>>({});
  const [checkDone, setCheckDone] = useState<Record<number, boolean>>({});
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [focused, setFocused] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const inputs = useRef<(Field | null)[]>([]);

  useEffect(() => {
    if (result) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [result]);

  useEffect(() => {
    if (!result) inputs.current[0]?.focus();
  }, [result, active]);

  const focus = (i: number) => {
    const el = inputs.current[i];
    if (el) { el.focus(); if (el instanceof HTMLInputElement) el.select(); }
  };

  const onChange = (i: number, q: Q, raw: string) => {
    if (q.kind === "choice") {
      // 객관식: 숫자 하나 누르면 바로 다음 칸으로 (따다닥)
      const ch = raw.replace(/[^1-5]/g, "").slice(-1);
      setValues((v) => ({ ...v, [q.id]: ch }));
      if (ch) focus(i + 1);
    } else {
      setValues((v) => ({ ...v, [q.id]: raw }));
    }
  };

  const onKeyDown = (i: number, q: Q, e: React.KeyboardEvent<Field>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && q.kind !== "essay") {
      e.preventDefault();
      if (i + 1 < active.length) focus(i + 1);
    } else if (e.key === "Backspace" && !(values[q.id] ?? "")) {
      e.preventDefault();
      focus(i - 1);
    }
  };

  // 기호 버튼: 커서 위치에 끼워 넣는다
  const insert = (sym: string) => {
    if (focused === null) return;
    const q = active[focused];
    const el = inputs.current[focused];
    if (!q || !el || q.kind === "choice") return;
    const cur = values[q.id] ?? "";
    const s = el.selectionStart ?? cur.length;
    const e = el.selectionEnd ?? cur.length;
    const next = cur.slice(0, s) + sym + cur.slice(e);
    setValues((v) => ({ ...v, [q.id]: next }));
    requestAnimationFrame(() => {
      // 그사이 Enter로 다음 칸에 갔으면 커서를 되돌리지 않는다
      if (document.activeElement !== el && document.activeElement !== document.body) return;
      el.focus();
      el.setSelectionRange(s + sym.length, s + sym.length);
    });
  };

  const askAi = async (questionId: number) => {
    if (!result) return;
    setEssay((m) => ({ ...m, [questionId]: "pending" }));
    let r: EssayResult;
    try {
      r = await gradeEssayAction(result.attemptId, questionId);
    } catch {
      r = { status: "error", message: "AI 채점에 실패했습니다. 채점 포인트로 직접 확인해 주세요." };
    }
    setEssay((m) => ({ ...m, [questionId]: r }));
    if (r.status === "graded") updateVerdict(questionId, r.verdict === "correct");
  };

  const toggleCheck = (questionId: number, idx: number) => {
    setCheckDone((m) => ({ ...m, [questionId]: false }));
    setChecks((m) => {
      const cur = new Set(m[questionId] ?? []);
      if (cur.has(idx)) cur.delete(idx);
      else cur.add(idx);
      return { ...m, [questionId]: [...cur] };
    });
  };

  const saveChecks = (questionId: number) => {
    if (!result) return;
    start(async () => {
      const r = await checklistAction(result.attemptId, questionId, checks[questionId] ?? []);
      if (r.ok) {
        updateVerdict(questionId, !!r.correct);
        setCheckDone((m) => ({ ...m, [questionId]: true }));
      }
    });
  };

  const updateVerdict = (questionId: number, ok: boolean) =>
    setResult((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((it) => (it.questionId === questionId ? { ...it, isCorrect: ok } : it));
      return { ...prev, items, correct: items.filter((it) => it.isCorrect === true).length };
    });

  const submit = () => {
    const blank = active.filter((q) => q.kind !== "self" && !(values[q.id] ?? "").trim()).length;
    if (blank > 0 && !confirm(`입력하지 않은 문항이 ${blank}개 있습니다. 틀린 것으로 채점할까요?`)) return;
    setError("");
    start(async () => {
      try {
        const r = await gradeAction(
          sectionId,
          active.map((q) => ({ questionId: q.id, response: values[q.id] ?? "" })),
          seconds,
          isRetry,
        );
        setResult(r);
        setFocused(null);
        window.scrollTo({ top: 0 });
      } catch {
        setError("채점에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      }
    });
  };

  const retryWrong = () => {
    if (!result) return;
    const wrong = new Set(result.items.filter((i) => i.isCorrect === false).map((i) => i.questionId));
    setActive(active.filter((q) => wrong.has(q.id)));
    setIsRetry(true);
    setValues({});
    setAnswers(null);
    setEssay({});
    setChecks({});
    setCheckDone({});
    setResult(null);
    setSeconds(0);
  };

  const reveal = () => {
    if (!result) return;
    if (!confirm("정답을 보면 다시 풀어볼 기회가 사라집니다. 그래도 볼까요?")) return;
    start(async () => {
      const rows = await revealAction(result.attemptId);
      setAnswers(Object.fromEntries(rows.map((r) => [r.questionId, r.answer])));
    });
  };

  const toggleMark = (questionId: number) => {
    const on = !marked.has(questionId);
    setMarked((m) => {
      const n = new Set(m);
      if (on) n.add(questionId);
      else n.delete(questionId);
      return n;
    });
    void markAction(questionId, on);
  };

  const sendReport = () => {
    if (!report.qid) return setReportMsg("문항 번호를 골라 주세요.");
    start(async () => {
      const r = await reportAction(report.qid, report.kind, report.body);
      setReportMsg(r.message);
      if (r.ok) setReport({ qid: 0, kind: "answer", body: "" });
    });
  };

  const selfMark = (questionId: number, ok: boolean) => {
    if (!result) return;
    start(async () => {
      const r = await selfMarkAction(result.attemptId, questionId, ok);
      if (r.ok) updateVerdict(questionId, ok);
    });
  };

  if (result) {
    const itemOf = new Map(result.items.map((i) => [i.questionId, i]));
    const selfQs = active.filter((q) => q.kind === "self");
    const essayQs = active.filter((q) => q.kind === "essay");
    const undecided = active.filter((q) => itemOf.get(q.id)?.isCorrect === null).length;
    const wrong = active.filter((q) => itemOf.get(q.id)?.isCorrect === false);
    const MarkButtons = ({ q }: { q: Q }) => {
      const it = itemOf.get(q.id)!;
      return (
        <span className="row">
          <button className={`btn ${it.isCorrect === true ? "okb" : ""}`} disabled={pending} onClick={() => selfMark(q.id, true)} aria-label="맞음">○</button>
          <button className={`btn ${it.isCorrect === false ? "ngb" : ""}`} disabled={pending} onClick={() => selfMark(q.id, false)} aria-label="틀림">✕</button>
        </span>
      );
    };
    return (
      <div>
        <div className="score">
          <div>
            <b>{result.correct}</b> / {result.total}
          </div>
          <span className="muted">풀이 시간 {fmt(seconds)}</span>
        </div>

        {essayQs.length > 0 && (
          <div className="selfbox">
            <strong>서술형 채점</strong>
            <p className="muted small">
              해설을 요약한 채점 포인트예요. 내 답에 들어 있는 것만 체크하고 &lsquo;확인&rsquo;을 누르면, 전부 맞을 때 정답 처리돼요.
            </p>
            {essayQs.map((q) => {
              const it = itemOf.get(q.id)!;
              const e = essay[q.id];
              const pts = it.points ?? [];
              const mine = new Set(checks[q.id] ?? []);
              return (
                <div key={q.id} className="essayrow">
                  <div className="row between">
                    <span className="num">{q.label}</span>
                    {pts.length === 0 && <MarkButtons q={q} />}
                  </div>
                  <div className="mine-essay">{values[q.id]?.trim() || <span className="muted">(답안 없음)</span>}</div>
                  {pts.length > 0 && (
                    <div className="checklist">
                      {pts.map((pt, k) => (
                        <label key={k} className={`check ${mine.has(k) ? "on" : ""}`}>
                          <input type="checkbox" checked={mine.has(k)} onChange={() => toggleCheck(q.id, k)} />
                          <span>{pt}</span>
                        </label>
                      ))}
                      <div className="row">
                        <button className="btn primary" disabled={pending} onClick={() => saveChecks(q.id)}>확인</button>
                        {checkDone[q.id] && (
                          <span className={it.isCorrect ? "info" : "error"}>
                            {mine.size}/{pts.length} → {it.isCorrect ? "정답" : "아직 부족해요"}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  {aiOn && values[q.id]?.trim() && !e && (
                    <button className="btn ghost" onClick={() => void askAi(q.id)}>AI에게 상세 해설과 대조해 채점받기</button>
                  )}
                  {e === "pending" && <p className="muted small">AI가 채점하는 중…</p>}
                  {e && e !== "pending" && e.status === "graded" && (
                    <div className={`aibox ${e.verdict}`}>
                      <b>AI 판정: {VERDICT_TEXT[e.verdict]}</b> <span className="muted small">{e.score}점</span>
                      <p>{e.feedback}</p>
                    </div>
                  )}
                  {e && e !== "pending" && e.status !== "graded" && <p className="muted small">{e.message}</p>}
                  {it.sol ? (
                    <button className="btn" onClick={() => setSolOpen(q)}>해설 보기</button>
                  ) : (
                    it.ref && <span className="muted small">자세한 풀이: {it.ref}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {selfQs.length > 0 && (
          <div className="selfbox">
            <strong>직접 확인할 문항</strong>
            <p className="muted small">답이 여러 값·구간이라 자동 채점이 어려운 문항입니다. 정답과 비교해 직접 표시해 주세요.</p>
            {selfQs.map((q) => {
              const it = itemOf.get(q.id)!;
              return (
                <div key={q.id} className="selfrow">
                  <span className="num">{q.label}</span>
                  <span className="selfans">
                    <span className="muted small">내 답</span> {values[q.id] || "–"}
                    <br />
                    <span className="muted small">정답</span> <b>{it.answer}</b>
                    {it.ref && <span className="muted small"> · {it.ref}</span>}
                  </span>
                  <MarkButtons q={q} />
                </div>
              );
            })}
          </div>
        )}

        {wrong.length === 0 ? (
          undecided === 0 && <p className="empty">전부 맞혔습니다. 🎉</p>
        ) : (
          <>
            <p>
              <strong>틀린 문제:</strong> {wrong.map((q) => q.label).join(", ")}번
            </p>
            <div className="row">
              <button className="btn primary" onClick={retryWrong}>틀린 문제만 다시 풀기</button>
              {!answers && wrong.some((q) => q.kind === "choice" || q.kind === "short") && (
                <button className="btn ghost" onClick={reveal} disabled={pending}>정답 보기</button>
              )}
            </div>
          </>
        )}
        <div className="grid result">
          {active.map((q) => {
            const it = itemOf.get(q.id);
            const st = it?.isCorrect === true ? "ok" : it?.isCorrect === false ? "ng" : "pend";
            return (
              <div key={q.id} className={`cell ${st} ${q.kind}`}>
                <button
                  type="button"
                  className={`star ${marked.has(q.id) ? "on" : ""}`}
                  onClick={() => toggleMark(q.id)}
                  aria-label={marked.has(q.id) ? `${q.label}번 나중에 확인 해제` : `${q.label}번 나중에 확인`}
                  title="헷갈린 문제는 ☆ 표시 → 내 학습에서 해설과 함께 다시 확인"
                >
                  {marked.has(q.id) ? "★" : "☆"}
                </button>
                <span className="num">{q.label}</span>
                <span className="mark">{st === "ok" ? "○" : st === "ng" ? "✕" : "?"}</span>
                {q.kind !== "essay" && <span className="mine">{values[q.id] || "–"}</span>}
                {q.kind === "essay" && <span className="mine">서술형</span>}
                {answers && st === "ng" && answers[q.id] && <span className="ans">정답 {answers[q.id]}</span>}
                {it?.sol ? (
                  <button type="button" className={`solbtn ${st === "ng" || marked.has(q.id) ? "hot" : ""}`} onClick={() => setSolOpen(q)}>해설</button>
                ) : (
                  (st === "ng" || marked.has(q.id)) && it?.ref && <span className="ref">{it.ref}</span>
                )}
                {it && it.solvers >= 3 && it.rate !== null && (
                  <span className="rate">정답률 {Math.round(it.rate * 100)}%</span>
                )}
              </div>
            );
          })}
        </div>

        {(() => {
          const pages = result.items.map((i) => parseInt(i.ref.replace(/\D+/g, ""), 10)).filter((n) => !Number.isNaN(n));
          if (!pages.length) return null;
          const lo = Math.min(...pages), hi = Math.max(...pages);
          return (
            <p className="muted small">
              이번 범위의 해설: 해설책 {lo === hi ? `${lo}쪽` : `${lo}~${hi}쪽`}. 헷갈린 문제는 ☆를 눌러 두면 &lsquo;내 학습&rsquo;에서 다시 볼 수 있어요.
            </p>
          );
        })()}

        {solOpen && <SolutionModal qid={solOpen.id} label={solOpen.label} member={member} onClose={() => setSolOpen(null)} />}

        <div className="secbox">
          {!reportOpen ? (
            <button className="btn ghost" onClick={() => { setReportOpen(true); setReportMsg(""); }}>정답이 이상한가요? 오류 신고</button>
          ) : (
            <div className="reportbox">
              <strong>정답 오류 신고</strong>
              <div className="row">
                <select value={report.qid} onChange={(e) => setReport({ ...report, qid: Number(e.target.value) })} aria-label="문항">
                  <option value={0}>문항 번호</option>
                  {active.map((q) => <option key={q.id} value={q.id}>{q.label}번</option>)}
                </select>
                <select value={report.kind} onChange={(e) => setReport({ ...report, kind: e.target.value })} aria-label="신고 종류">
                  {Object.entries(REPORT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <textarea rows={2} maxLength={500} value={report.body} onChange={(e) => setReport({ ...report, body: e.target.value })} placeholder="내가 쓴 답, 해설책에 나온 정답 등을 적어 주면 빨리 고칠 수 있어요" />
              <div className="row">
                <button className="btn primary" disabled={pending} onClick={sendReport}>신고 보내기</button>
                <button className="btn ghost" onClick={() => setReportOpen(false)}>닫기</button>
              </div>
              {reportMsg && <p className="info">{reportMsg}</p>}
            </div>
          )}
        </div>
      </div>
    );
  }

  const gradable = active.filter((q) => q.kind !== "self");
  const filled = gradable.filter((q) => (values[q.id] ?? "").trim()).length;
  const showKeys = focused !== null && active[focused] && active[focused].kind !== "choice";
  return (
    <div>
      <div className="bar">
        <div className="row between">
          <span>{filled} / {gradable.length} 입력</span>
          <span className="timer">{fmt(seconds)}</span>
        </div>
        {showKeys && (
          <div className="keys" role="toolbar" aria-label="기호 입력">
            {KEYS.map((k) => (
              <button key={k} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(k)}>
                {k}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="muted hint">
        객관식은 숫자만 누르면 다음 칸으로 넘어갑니다. 단답형은 입력 후 Enter. 단답형·서술형 칸을 누르면 위에 기호 버튼이 나옵니다.
      </p>
      <div className="grid">
        {active.map((q, i) => (
          <label key={q.id} className={`cell ${q.kind}`}>
            <span className="num">
              {q.label}
              {q.kind === "self" && <em> 직접 확인</em>}
              {q.kind === "essay" && <em> 서술형</em>}
            </span>
            {q.kind === "essay" ? (
              <textarea
                ref={(el) => { inputs.current[i] = el; }}
                value={values[q.id] ?? ""}
                onChange={(e) => onChange(i, q, e.target.value)}
                onKeyDown={(e) => onKeyDown(i, q, e)}
                onFocus={() => setFocused(i)}
                rows={4}
                maxLength={2000}
                placeholder="풀이 과정과 답을 적어 주세요"
                aria-label={`${q.label}번 서술형`}
              />
            ) : (
              <input
                ref={(el) => { inputs.current[i] = el; }}
                value={values[q.id] ?? ""}
                onChange={(e) => onChange(i, q, e.target.value)}
                onKeyDown={(e) => onKeyDown(i, q, e)}
                onFocus={(e) => { setFocused(i); e.target.select(); }}
                inputMode={q.kind === "choice" ? "numeric" : "text"}
                autoComplete="off"
                maxLength={q.kind === "choice" ? 2 : q.kind === "self" ? 200 : 60}
                placeholder={q.kind === "choice" ? "" : q.kind === "self" ? "메모(선택)" : "단답"}
                aria-label={`${q.label}번`}
              />
            )}
          </label>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      <button className="btn primary big" onClick={submit} disabled={pending}>
        {pending ? "채점 중…" : "채점하기"}
      </button>
    </div>
  );
}
