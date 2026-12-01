"use client";

import { useState, useTransition } from "react";
import { createBookAction, extractAnswersAction, type ImageInput, type SectionInput } from "../actions";
import { parseAnswers } from "@/lib/normalize";
import { CATEGORIES } from "@/lib/categories";

const blank = (start = 1): SectionInput => ({ name: "", start, compact: false, answers: "" });

// 사진을 긴 변 1400px JPEG로 줄인다 (업로드 용량·AI 비용 절약)
async function shrink(file: File): Promise<ImageInput & { url: string }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.75);
  return { mime: "image/jpeg", data: url.split(",")[1], url };
}

export default function RegisterForm() {
  const [meta, setMeta] = useState({ title: "", subject: "", category: "", publisher: "", year: "" });
  const [sections, setSections] = useState<SectionInput[]>([blank()]);
  const [images, setImages] = useState<(ImageInput & { url: string })[]>([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [pending, start] = useTransition();

  const upd = (i: number, patch: Partial<SectionInput>) =>
    setSections((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setError("");
    try {
      const next = [...images, ...(await Promise.all([...files].slice(0, 8).map(shrink)))].slice(0, 8);
      const size = next.reduce((n, im) => n + im.data.length, 0);
      if (size > 3_800_000) return setError("사진 용량이 너무 큽니다. 장수를 줄여 주세요.");
      setImages(next);
    } catch {
      setError("사진을 불러오지 못했습니다. JPG나 PNG 사진을 골라 주세요.");
    }
  };

  const readPhotos = () => {
    setError("");
    setInfo("");
    start(async () => {
      const r = await extractAnswersAction(images.map(({ mime, data }) => ({ mime, data })));
      if ("error" in r) return setError(r.error);
      const filledBefore = sections.some((s) => s.answers.trim());
      setSections(filledBefore ? [...sections, ...r.sections] : r.sections);
      setInfo(`AI가 ${r.sections.length}개 단원을 읽었습니다. 사진과 비교해 틀린 곳이 없는지 꼭 확인해 주세요.`);
    });
  };

  const submit = () => {
    setError("");
    start(async () => {
      const r = await createBookAction({ ...meta, sections, images: images.map(({ mime, data }) => ({ mime, data })) });
      if (r?.error) setError(r.error);
    });
  };

  return (
    <div className="form">
      <div className="fields">
        <label>분류 *
          <select value={meta.category} onChange={(e) => setMeta({ ...meta, category: e.target.value })}>
            <option value="">선택</option>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.key}</option>)}
          </select>
        </label>
        <label>과목 *
          <input value={meta.subject} onChange={(e) => setMeta({ ...meta, subject: e.target.value })} placeholder="예: 미적분Ⅰ, 생명과학" />
        </label>
        <label>문제집 이름 *
          <input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} placeholder="예: 세포와 물질대사 완자" />
        </label>
        <label>출판사
          <input value={meta.publisher} onChange={(e) => setMeta({ ...meta, publisher: e.target.value })} />
        </label>
        <label>출판 연도
          <input value={meta.year} onChange={(e) => setMeta({ ...meta, year: e.target.value })} inputMode="numeric" maxLength={4} placeholder="2026" />
        </label>
      </div>

      <fieldset className="secbox">
        <strong>📷 빠른 정답 사진으로 입력하기</strong>
        <p className="muted small">
          빠른 정답 페이지를 찍어 올리면 AI가 정답을 읽어 아래 칸을 채워 줍니다. 사진은 운영자 검토용으로도 함께 저장됩니다 (최대 8장).
        </p>
        <input type="file" accept="image/*" multiple onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
        {images.length > 0 && (
          <div className="thumbs">
            {images.map((im, i) => (
              <span key={i} className="thumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={im.url} alt={`정답 사진 ${i + 1}`} />
                <button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label="사진 삭제">✕</button>
              </span>
            ))}
          </div>
        )}
        <button className="btn" type="button" onClick={readPhotos} disabled={pending || images.length === 0}>
          {pending ? "읽는 중… (30초 정도 걸려요)" : "사진에서 정답 읽기 (AI)"}
        </button>
        {info && <p className="info">{info}</p>}
      </fieldset>

      <details className="help">
        <summary>정답 직접 입력 방법</summary>
        <ul>
          <li>문제 순서대로, 띄어쓰기로 구분해 적습니다. 예: <code>3 1 4 12 -2 3/4</code></li>
          <li>1~5 한 글자는 객관식, 그 외는 단답형으로 인식합니다.</li>
          <li>단답형인데 정답이 1~5이면 앞에 <code>=</code>를 붙입니다. 예: <code>=3</code></li>
          <li>복수 정답은 작은 번호부터 붙여 씁니다. 예: ②,④ → <code>24</code></li>
          <li>여러 값·구간처럼 자동 채점이 어려운 답은 앞에 <code>?</code>를 붙이면 채점 후 본인이 직접 확인합니다. 예: <code>?a=1,b=2</code> (띄어쓰기 없이)</li>
          <li>&lsquo;풀이 참조&rsquo; 서술형 문항은 <code>-</code> 로 건너뜁니다 (번호는 하나 올라감).</li>
          <li>전부 객관식이면 &lsquo;객관식만&rsquo;을 켜고 <code>31425 23415</code>처럼 붙여 써도 됩니다.</li>
        </ul>
      </details>

      {sections.map((s, i) => {
        const qs = parseAnswers(s.answers, s.start, s.compact);
        const count = (k: string) => qs.filter((q) => q.kind === k).length;
        return (
          <fieldset key={i} className="secbox">
            <div className="fields">
              <label>단원 이름
                <input value={s.name} onChange={(e) => upd(i, { name: e.target.value })} placeholder="예: 1. 수열의 극한 — STEP 1" />
              </label>
              <label>시작 번호
                <input type="number" min={0} value={s.start} onChange={(e) => upd(i, { start: Number(e.target.value) || 0 })} />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={s.compact} onChange={(e) => upd(i, { compact: e.target.checked })} />
              객관식만 (숫자 붙여쓰기)
            </label>
            <textarea rows={3} value={s.answers} onChange={(e) => upd(i, { answers: e.target.value })} placeholder="정답을 순서대로 입력" />
            <div className="row between">
              <span className="muted">
                {qs.length > 0
                  ? `${qs[0].label}~${qs[qs.length - 1].label}번 · ${qs.length}문항 (객관식 ${count("choice")}, 단답형 ${count("short")}${count("self") ? `, 직접 확인 ${count("self")}` : ""})`
                  : "정답을 입력하면 문항 수가 표시됩니다"}
              </span>
              {sections.length > 1 && (
                <button className="btn ghost" onClick={() => setSections(sections.filter((_, j) => j !== i))}>단원 삭제</button>
              )}
            </div>
          </fieldset>
        );
      })}

      <button className="btn" onClick={() => setSections([...sections, blank()])}>+ 단원 추가</button>
      {error && <p className="error">{error}</p>}
      <button className="btn primary big" onClick={submit} disabled={pending}>
        {pending ? "처리 중…" : "등록하기"}
      </button>
    </div>
  );
}
