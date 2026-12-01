# 빠른답지

답만 입력하면 바로 채점해 주는 사이트. 정답은 숨기고 틀린 번호만 알려준다.

## 기능
- 과목별 분류 (수학 · 과학탐구 · 사회탐구 · 국어 · 영어) → 문제집 → 단원 → 채점
- 객관식·단답형 자동 채점 (정답은 서버에만, 틀린 번호만 표시), 직접 확인 문항, 번호 범위 채점
- 서술형: 제출 후 '채점 포인트'(해설을 직접 요약한 체크리스트)로 자가 채점 — 무료
- (선택) 서술형 AI 채점: ANTHROPIC_API_KEY가 있으면 버튼이 생김. 해설지의 모범 답안·채점 기준은 서버에서만 사용
- 기호 버튼 (√ π ² ≤ ㄱㄴㄷ ㉠ (가) 등)
- 문항별 해설 쪽수 표시, 오답 다시 풀기, 내 오답 목록, 문항별 정답률
- 학생 문제집 등록: 빠른 정답 사진 → AI가 정답표 초안 작성 → 학생 확인 → 운영자 승인 (사진도 함께 보관)
- 관리자(`/admin`): 승인·삭제·분류 변경, 문제집 데이터(JSON) 가져오기, AI 피드백 보고서
- 로그인(선택): 아이디·비밀번호만 (scrypt 해시 저장, 이메일·실명 없음). 로그인 전 기록은 계정으로 합쳐짐. 관리자 페이지에서 임시 비밀번호 발급

## 환경 변수
- `DATABASE_URL` — Supabase Transaction pooler 주소
- `ADMIN_PASSWORD` — 관리자 페이지 비밀번호
- `ANTHROPIC_API_KEY` — (선택) AI 기능. 없으면 AI 기능만 꺼지고 나머지는 동작

DB 구조는 앱이 첫 요청 때 스스로 최신으로 맞춘다 (`lib/schema.ts`, `lib/db.ts`).

## 실행
```bash
cp .env.example .env.local   # DATABASE_URL, ADMIN_PASSWORD 채우기
npm install
npm run db:setup             # (선택) 테이블 미리 만들기 — 앱이 자동으로도 함
npm run db:seed data/파일.json  # 운영자 문제집 데이터 넣기 (data/ 는 git에 올리지 않음)
npm run dev
```

## 구조
- `lib/schema.ts` — 테이블 정의 (자동 마이그레이션)
- `lib/ai.ts` — Claude API (서술형 채점, 사진 읽기, 피드백 요약)
- `app/actions.ts` — 채점·등록·피드백·관리자 서버 로직
- `lib/normalize.ts` — 답 비교 규칙, 정답 입력 문자열 해석
- `app/grade/[sectionId]/GradeForm.tsx` — 답 입력/결과 화면
