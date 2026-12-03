"use client";

import { useActionState, useState, startTransition } from "react";
import { writePostAction } from "../../board-actions";
import { BOARDS } from "@/lib/board";

// 사진을 긴 변 1280px JPEG로 줄인다
async function shrink(file: File): Promise<{ blob: Blob; url: string }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), "image/jpeg", 0.8));
  return { blob, url: URL.createObjectURL(blob) };
}

export default function WriteForm({ admin, member, board }: { admin: boolean; member: boolean; board: string }) {
  const [state, action, pending] = useActionState(writePostAction, undefined);
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [err, setErr] = useState("");

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.delete("pick");
        photos.forEach((p, i) => fd.append("image", new File([p.blob], `photo${i}.jpg`, { type: "image/jpeg" })));
        startTransition(() => action(fd));
      }}
    >
      <div className="row">
        <select name="board" defaultValue={board in BOARDS ? board : ""} aria-label="말머리">
          <option value="" disabled>말머리</option>
          {Object.entries(BOARDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {!member && !admin && <input name="nickname" placeholder="닉네임 (비우면 익명)" maxLength={12} className="nick" aria-label="닉네임" />}
        {admin && (
          <label className="check"><input type="checkbox" name="notice" /> 전체 공지로 올리기</label>
        )}
      </div>
      <input name="title" placeholder="제목" maxLength={80} required />
      <textarea name="body" rows={12} maxLength={5000} placeholder="내용 (개인정보·욕설·저격 금지)" required />
      <label className="btn ghost photo-pick">
        📷 사진 첨부 ({photos.length}/4)
        <input
          type="file"
          name="pick"
          accept="image/*"
          multiple
          hidden
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            setErr("");
            try {
              const add = await Promise.all(files.slice(0, 4 - photos.length).map(shrink));
              setPhotos((p) => [...p, ...add].slice(0, 4));
            } catch {
              setErr("사진을 불러오지 못했어요.");
            }
          }}
        />
      </label>
      {photos.length > 0 && (
        <div className="thumbs">
          {photos.map((p, i) => (
            <span key={p.url} className="thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`첨부 사진 ${i + 1}`} />
              <button type="button" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label="사진 삭제">✕</button>
            </span>
          ))}
        </div>
      )}
      <p className="muted small">
        얼굴·이름표·시험지 등 다른 사람의 정보가 보이는 사진은 올리지 마세요.
        {!member && " 비회원 글은 이 브라우저에서만 지울 수 있어요. 이름 옆 괄호 안 글자는 같은 사람인지 구분하는 꼬리표예요."}
      </p>
      {(err || state?.error) && <p className="error">{err || state?.error}</p>}
      <button className="btn primary big" disabled={pending}>{pending ? "올리는 중…" : "올리기"}</button>
    </form>
  );
}
