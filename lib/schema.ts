// DB 스키마. 여러 번 실행해도 안전(idempotent)하게 작성한다.
// 앱이 처음 DB를 쓸 때 lib/migrate.ts가 자동으로 실행한다.
export const SCHEMA = String.raw`
create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists books (
  id serial primary key,
  title text not null,
  subject text not null,
  publisher text not null default '',
  year int,
  status text not null default 'pending' check (status in ('pending','approved')),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists sections (
  id serial primary key,
  book_id int not null references books(id) on delete cascade,
  name text not null,
  ord int not null
);
create index if not exists sections_book on sections(book_id);

create table if not exists questions (
  id serial primary key,
  section_id int not null references sections(id) on delete cascade,
  label text not null,
  ord int not null,
  kind text not null check (kind in ('choice','short')),
  answer text not null
);
create index if not exists questions_section on questions(section_id);

create table if not exists attempts (
  id serial primary key,
  user_id uuid not null references users(id) on delete cascade,
  section_id int not null references sections(id) on delete cascade,
  total int not null,
  correct int not null,
  seconds int not null default 0,
  is_retry boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists attempts_user on attempts(user_id);

create table if not exists attempt_items (
  attempt_id int not null references attempts(id) on delete cascade,
  question_id int not null references questions(id) on delete cascade,
  response text not null,
  is_correct boolean not null,
  primary key (attempt_id, question_id)
);
create index if not exists attempt_items_question on attempt_items(question_id);

create table if not exists feedback (
  id serial primary key,
  user_id uuid,
  body text not null,
  page text not null default '',
  created_at timestamptz not null default now()
);

-- v0.2: 자가채점 문항, 단원 메모, 미확인 채점
alter table attempt_items alter column is_correct drop not null;
alter table sections add column if not exists note text not null default '';

-- v0.3: 단원 묶음(중단원 등), 문항별 해설 쪽수
alter table sections add column if not exists grp text not null default '';
alter table questions add column if not exists ref text not null default '';

-- v0.4: 과목 분류, AI 서술형 채점, 사진 첨부, AI 사용량
alter table books add column if not exists category text not null default '';
update books set category = '수학' where category = '' and (subject like '%미적분%' or subject like '%수학%' or subject like '%확률%' or subject like '%기하%');
update books set category = '과학탐구' where category = '' and subject in ('역학과 에너지', '물질과 에너지', '세포와 물질대사', '물리학', '화학', '생명과학', '지구과학');
alter table questions drop constraint if exists questions_kind_check;
alter table questions add constraint questions_kind_check check (kind in ('choice','short','self','essay'));
alter table attempt_items add column if not exists feedback text;
create table if not exists uploads (
  id serial primary key,
  book_id int not null references books(id) on delete cascade,
  mime text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists uploads_book on uploads(book_id);
create table if not exists ai_calls (
  id serial primary key,
  user_id uuid,
  kind text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_calls_user on ai_calls(user_id, created_at);

-- v0.5: 로그인 (아이디·비밀번호만, 이메일·실명 없음), 서술형 채점 포인트
alter table users add column if not exists username text;
alter table users add column if not exists password_hash text;
create unique index if not exists users_username on users (lower(username));
create table if not exists login_attempts (
  id serial primary key,
  username text not null,
  created_at timestamptz not null default now()
);
create index if not exists login_attempts_name on login_attempts (lower(username), created_at);
alter table questions add column if not exists points text not null default '';
alter table attempt_items add column if not exists checked text;

-- v0.6: 정답 오류 신고, 애매한 문제 표시(나중에 확인)
create table if not exists reports (
  id serial primary key,
  question_id int not null references questions(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  kind text not null,
  body text not null default '',
  status text not null default 'open',
  created_at timestamptz not null default now()
);
create index if not exists reports_status on reports(status, id);
create table if not exists marks (
  user_id uuid not null references users(id) on delete cascade,
  question_id int not null references questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index if not exists attempts_user_created on attempts(user_id, created_at);

-- v0.7: 갤러리(게시판), 공지, 학사 일정, 해설 이미지
create table if not exists posts (
  id serial primary key,
  user_id uuid references users(id) on delete set null,
  by_admin boolean not null default false,
  board text not null default 'free',
  title text not null,
  body text not null,
  is_notice boolean not null default false,
  likes int not null default 0,
  comment_count int not null default 0,
  views int not null default 0,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists posts_list on posts(deleted, is_notice, id desc);
create index if not exists posts_board on posts(board, id desc);
create table if not exists comments (
  id serial primary key,
  post_id int not null references posts(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  by_admin boolean not null default false,
  body text not null,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists comments_post on comments(post_id, id);
create table if not exists post_likes (
  post_id int not null references posts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  primary key (post_id, user_id)
);
create table if not exists post_reports (
  id serial primary key,
  post_id int references posts(id) on delete cascade,
  comment_id int references comments(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  reason text not null default '',
  status text not null default 'open',
  created_at timestamptz not null default now()
);
create table if not exists events (
  id serial primary key,
  title text not null,
  kind text not null default '기타',
  on_date date not null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists events_date on events(on_date);
create table if not exists solutions (
  question_id int primary key references questions(id) on delete cascade,
  mime text not null,
  data bytea not null
);
alter table users add column if not exists banned boolean not null default false;

-- v0.8: 시험 대비 범위(학생별), 갤러리 사진, 해설 열람 기록
create table if not exists exam_scopes (
  user_id uuid not null references users(id) on delete cascade,
  event_id int not null references events(id) on delete cascade,
  section_id int not null references sections(id) on delete cascade,
  primary key (user_id, event_id, section_id)
);
create table if not exists post_images (
  id serial primary key,
  post_id int not null references posts(id) on delete cascade,
  mime text not null,
  data bytea not null
);
create index if not exists post_images_post on post_images(post_id);
create table if not exists sol_views (
  id serial primary key,
  question_id int not null,
  user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists sol_views_created on sol_views(created_at);

-- v0.9: 비회원 갤러리 (닉네임 + 해시된 접속 주소로 도배·차단 관리)
alter table posts add column if not exists nickname text not null default '';
alter table posts add column if not exists ip_hash text not null default '';
alter table comments add column if not exists nickname text not null default '';
alter table comments add column if not exists ip_hash text not null default '';
create table if not exists banned_ips (
  ip_hash text primary key,
  created_at timestamptz not null default now()
);
create index if not exists posts_ip on posts(ip_hash, created_at);
create index if not exists comments_ip on comments(ip_hash, created_at);

-- v0.10: 답글 (댓글에 한 단계)
alter table comments add column if not exists parent_id int references comments(id) on delete cascade;

-- v0.11: 복습 완료 표시 (표시 이후에 다시 틀리면 다시 복습 목록에)
create table if not exists review_clears (
  user_id uuid not null,
  question_id int not null,
  cleared_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
`;
