import { redirect } from "next/navigation";

// 예전 주소: 내 오답 → 내 학습
export default function WrongPage() {
  redirect("/me");
}
