"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const KEY = "qa-install-dismissed";

// 닫은 시각까지 저장: 브라우저 저장소 + 쿠키 (카카오톡 등 앱 안 브라우저에서도 유지되도록)
function hiddenUntil(): number {
  let v = 0;
  try {
    v = Number(localStorage.getItem(KEY) ?? 0);
  } catch {}
  const m = document.cookie.match(new RegExp(`(?:^|; )${KEY}=(\\d+)`));
  return Math.max(v, m ? Number(m[1]) : 0);
}
function hideUntil(t: number) {
  try {
    localStorage.setItem(KEY, String(t));
  } catch {}
  document.cookie = `${KEY}=${t}; path=/; max-age=${Math.ceil((t - Date.now()) / 1000)}; samesite=lax`;
}
// 오늘 자정(한국 시간)까지
function endOfTodayKST(): number {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 3600000);
  kst.setUTCHours(24, 0, 0, 0);
  return kst.getTime() - 9 * 3600000;
}

// 홈 화면에 추가 안내: 안드로이드는 버튼 한 번, 아이폰은 방법 안내
export default function InstallPrompt() {
  const pathname = usePathname();
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    if (standalone || hiddenUntil() > Date.now()) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIPEvent);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
      setIos(true);
      setShow(true);
    }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const dismiss = (forever: boolean) => {
    setShow(false);
    hideUntil(forever ? Date.now() + 5 * 365 * 86400000 : endOfTodayKST());
  };

  if (!show || pathname !== "/") return null;
  return (
    <div className="install">
      <span className="install-icon" aria-hidden>📲</span>
      <div>
        <strong>빠른답지를 앱처럼 쓰기</strong>
        {ios ? (
          <p className="small">Safari 아래쪽 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b>를 누르면 아이콘이 생겨요.</p>
        ) : (
          <p className="small">홈 화면에 아이콘을 만들면 한 번에 들어올 수 있어요.</p>
        )}
      </div>
      <div className="row">
        {evt && (
          <button className="btn primary" onClick={async () => {
            await evt.prompt();
            await evt.userChoice;
            setEvt(null);
            dismiss(true);
          }}>추가</button>
        )}
        <button className="btn ghost" onClick={() => dismiss(false)}>오늘 하루 안 보기</button>
        <button className="btn ghost" onClick={() => dismiss(true)}>다시 보지 않기</button>
      </div>
    </div>
  );
}
