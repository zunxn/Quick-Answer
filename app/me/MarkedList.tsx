"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { markAction, revealMarkedAction } from "../study-actions";
import SolutionModal from "../ui/SolutionModal";

type Item = { question_id: number; label: string; kind: string; ref: string; section_id: number; section: string; grp: string; title: string; sol: boolean };

export default function MarkedList({ items, member }: { items: Item[]; member: boolean }) {
  const [sol, setSol] = useState<Item | null>(null);
  const [list, setList] = useState(items);
  const [shown, setShown] = useState<Record<number, { answer?: string; points?: string[] }>>({});
  const [pending, start] = useTransition();
  return (
    <>
    {sol && <SolutionModal qid={sol.question_id} label={sol.label} member={member} onClose={() => setSol(null)} />}
    <ul className="list">
      {list.map((it) => {
        const s = shown[it.question_id];
        return (
          <li key={it.question_id} className="card">
            <div className="row between wide">
              <strong>
                <Link href={`/grade/${it.section_id}`}>{it.title} — {[it.grp, it.section].filter(Boolean).join(" · ")}</Link> {it.label}번
              </strong>
              <span className="row">
                {it.sol && <button className="btn" onClick={() => setSol(it)}>해설</button>}
                {!s && (
                  <button className="btn" disabled={pending} onClick={() => start(async () => {
                    const r = await revealMarkedAction(it.question_id);
                    setShown((m) => ({ ...m, [it.question_id]: r }));
                  })}>
                    {it.kind === "essay" ? "채점 포인트 보기" : "정답 보기"}
                  </button>
                )}
                <button className="btn ghost" disabled={pending} onClick={() => start(async () => {
                  const r = await markAction(it.question_id, false);
                  if (r.ok) setList((l) => l.filter((x) => x.question_id !== it.question_id));
                })}>확인 완료</button>
              </span>
            </div>
            {it.ref && <span className="muted small">자세한 풀이: {it.ref}</span>}
            {s?.answer && <span>정답: <b>{s.answer}</b></span>}
            {s?.points && <ul className="pointlist">{s.points.map((p, k) => <li key={k}>{p}</li>)}</ul>}
          </li>
        );
      })}
    </ul>
    </>
  );
}
