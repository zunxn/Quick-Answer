"use client";

import { useEffect, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const KEY = "qa-install-dismissed";

// 홈 화면에 추가 안내: 안드로이드는 버튼 한 번, 아이폰은 방법 안내
export default function InstallPrompt() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    let dismissed = false;
    try {
      dismissed = Number(localStorage.getItem(KEY) ?? 0) > Date.now();
    } catch {}
    if (standalone || dismissed) return;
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

  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, String(Date.now() + 14 * 86400000));
    } catch {}
  };

  if (!show) return null;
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
            setShow(false);
          }}>추가</button>
        )}
        <button className="btn ghost" onClick={dismiss}>닫기</button>
      </div>
    </div>
  );
}
