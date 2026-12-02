// 홈 화면 앱 설치용 최소 서비스 워커. 아무것도 캐시하지 않아 항상 최신 내용을 보여 준다.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
