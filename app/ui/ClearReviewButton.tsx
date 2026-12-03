"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearReviewAction } from "../study-actions";

// 복습 완료(Clear): 확인 후 복습 목록·알림에서 뺀다
export default function ClearReviewButton({ sectionId, label = "복습 완료" }: { sectionId?: number; label?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn"
      disabled={pending}
      onClick={() => {
        if (!confirm("진짜 복습을 완료하셨나요?\n완료하면 복습 목록과 알림에서 사라져요.")) return;
        start(async () => {
          await clearReviewAction(sectionId);
          router.refresh();
        });
      }}
    >
      {pending ? "처리 중…" : `✓ ${label}`}
    </button>
  );
}
