"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveScopeAction } from "../exam-actions";

type Row = { book_id: number; title: string; subject: string; category: string; section_id: number; grp: string; name: string };

export default function ScopePicker({ eventId, title, initial, books }: { eventId: number; title: string; initial: number[]; books: Row[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<number>>(new Set(initial));
  const [pending, start] = useTransition();
  const byBook = new Map<number, { title: string; category: string; rows: Row[] }>();
  for (const r of books) {
    const b = byBook.get(r.book_id) ?? { title: r.title, category: r.category, rows: [] };
    b.rows.push(r);
    byBook.set(r.book_id, b);
  }
  const toggle = (ids: number[], on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });

  return (
    <div className="form">
      <p><b>{title}</b> 범위에 들어가는 단원을 골라 주세요. 내가 푸는 문제집만 고르면 돼요.</p>
      {[...byBook.entries()].map(([bid, b]) => {
        const ids = b.rows.map((r) => r.section_id);
        const n = ids.filter((id) => picked.has(id)).length;
        let lastGrp = "";
        return (
          <details key={bid} className="help" open={n > 0}>
            <summary><b>{b.title}</b> <span className="muted small">{b.category}{n ? ` · ${n}개 선택` : ""}</span></summary>
            <div className="row" style={{ margin: "6px 0" }}>
              <button type="button" className="btn ghost" onClick={() => toggle(ids, true)}>전체 선택</button>
              <button type="button" className="btn ghost" onClick={() => toggle(ids, false)}>전체 해제</button>
            </div>
            <div className="scopelist">
              {b.rows.map((r) => {
                const head = r.grp && r.grp !== lastGrp ? r.grp : "";
                lastGrp = r.grp;
                return (
                  <div key={r.section_id}>
                    {head && <div className="muted small scopegrp">{head}</div>}
                    <label className="check">
                      <input type="checkbox" checked={picked.has(r.section_id)} onChange={(e) => toggle([r.section_id], e.target.checked)} />
                      {r.name}
                    </label>
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
      <button className="btn primary big" disabled={pending || picked.size === 0} onClick={() => start(async () => {
        await saveScopeAction(eventId, [...picked]);
        router.push(`/exam?e=${eventId}`);
        router.refresh();
      })}>{pending ? "저장 중…" : `범위 저장 (${picked.size}개 단원)`}</button>
    </div>
  );
}
