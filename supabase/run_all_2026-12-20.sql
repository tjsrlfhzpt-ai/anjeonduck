-- SafePlum 게시판 DB 한 번에 실행 (2026-12-20)
-- 사용법: Supabase 대시보드 > SQL Editor > New query 에 이 파일 전체를 붙여 넣고 Run.
-- 여러 번 실행해도 안전하다(모든 문장이 create or replace / if not exists / drop if exists).
-- 담긴 것(실행 순서 중요): ① security_2026-12-06.sql ② ops_2026-12-16.sql ③ utm.sql ④ pagestats.sql ⑤ backup.sql(운영 관리 '백업' 탭) ⑥ 확인 쿼리
-- 맨 아래 결과 한 줄의 칸이 모두 true 이면 끝. false 가 있으면 그 칸 이름을 알려 주세요.


-- ================================================================ security_2026-12-06.sql
-- SafePlum 게시판 보안 보완 (2026-12-06, 레드팀 2026-11-30 지적 4건)
-- Supabase SQL Editor 에 통째로 붙여 넣고 한 번 실행한다. 다시 실행해도 안전하다.
-- 먼저 실행돼 있어야 하는 파일: schema.sql, admin.sql, verify_on_write.sql (지금 운영 DB 는 모두 실행된 상태)
--
-- | 번호 | 지적 | 고친 것 |
-- | 1 | schema.sql 을 다시 실행하면 사진 올리기 정책에서 '인증 회원만' 조건이 빠짐 | 이 파일이 조건을 다시 건다. schema.sql·jobs.sql 도 is_verified() 가 있으면 조건을 넣도록 고침 |
-- | 2 | mark_verified() 가 인증 방식 'email/signup' 도 받아 줌 | 'Confirm email' 을 끈 뒤에는 이 방식이 메일 확인을 뜻하지 않으므로 뺌. 화면은 otp·magiclink 만 씀 |
-- | 3 | visit_ping() 이 방문마다 그날 방문 행 전체를 count(*) | 날짜별 방문자 수 칸(visit_days)을 따로 두고 새 방문자일 때만 1 더함 |
-- | 4 | 글 30초·댓글 10초 제한이 동시에 보낸 요청은 못 막음(둘 다 '최근 글 없음'으로 통과) | 회원별 잠금(pg_advisory_xact_lock)을 기존 검사보다 먼저 걸어 차례로 검사 |
-- 탈퇴 시 남는 사진은 SQL 로 지울 수 없어(Supabase 가 storage 표 직접 삭제를 막음) 화면(assets/community.js)에서 탈퇴 직전에 지운다.

-- ------------------------------------------------------------ 1) 사진 올리기: 인증한 회원만 (verify_on_write.sql 5번과 같음)
drop policy if exists "post_images_insert" on storage.objects;
create policy "post_images_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text
              and (public.is_verified(auth.uid()) or public.is_admin()));

-- ------------------------------------------------------------ 2) 글쓰기 전 1회 인증: 'email/signup' 제외
create or replace function public.mark_verified() returns boolean
language plpgsql security definer set search_path = public as $$
declare
  a jsonb := coalesce(auth.jwt() -> 'amr', '[]'::jsonb);
  m text;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.is_verified(auth.uid()) then return true; end if;
  -- 가입 메일 링크로 인증한 회원은 verify_on_confirm 트리거가 따로 기록한다. 여기서는 방금 받은 코드·링크만 인정
  select e ->> 'method' into m
  from jsonb_array_elements(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) e
  where e ->> 'method' in ('otp', 'magiclink', 'recovery', 'email_change')
    and coalesce((e ->> 'timestamp')::bigint, 0) > extract(epoch from now())::bigint - 900
  limit 1;
  if m is null then raise exception 'VERIFY_REQUIRED'; end if;
  insert into public.member_verify (user_id, verified_at, method) values (auth.uid(), now(), m)
  on conflict (user_id) do nothing;
  return true;
end $$;
revoke all on function public.mark_verified() from public, anon;
grant execute on function public.mark_verified() to authenticated;

-- ------------------------------------------------------------ 3) 방문자 수: count(*) 대신 날짜별 칸
create table if not exists public.visit_days (
  day date primary key,
  n integer not null default 0
);
alter table public.visit_days enable row level security;
revoke all on public.visit_days from anon, authenticated;
-- 지금까지 쌓인 방문 기록으로 칸을 맞춘다(다시 실행해도 같은 값)
insert into public.visit_days (day, n)
select day, count(*) from public.visits group by day
on conflict (day) do update set n = excluded.n;

create or replace function public.visit_ping(p_vid text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_vid is null or p_vid !~ '^[0-9a-f]{16,32}$' then return; end if;
  if coalesce((select n from public.visit_days where day = d), 0) >= 200000 then return; end if;   -- 비정상 폭주 방지
  insert into public.visits (day, vid) values (d, p_vid) on conflict do nothing;
  if found then   -- 오늘 처음 온 방문자일 때만 1 더함
    insert into public.visit_days (day, n) values (d, 1) on conflict (day) do update set n = public.visit_days.n + 1;
  end if;
  if random() < 0.01 then
    delete from public.visits where day < d - 400;
    delete from public.visit_days where day < d - 400;
  end if;
end $$;
revoke execute on function public.visit_ping(text) from public;
grant execute on function public.visit_ping(text) to anon, authenticated;

-- ------------------------------------------------------------ 4) 글·댓글 속도 제한: 같은 회원의 동시 요청은 차례로
-- 트리거는 이름 순서로 실행되므로 'posts_a_…' 가 기존 posts_bi(30초·하루 30건 검사)보다 먼저 돈다.
-- 잠금은 저장(커밋)이 끝날 때 풀리고, 뒤 요청은 앞 글이 저장된 뒤에 검사하므로 30초 제한에 걸린다.
create or replace function public.rate_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || auth.uid()::text, 0));
  end if;
  return new;
end $$;
revoke all on function public.rate_lock() from public, anon, authenticated;
drop trigger if exists posts_a_rate_lock on public.posts;
create trigger posts_a_rate_lock before insert on public.posts for each row execute function public.rate_lock();
drop trigger if exists comments_a_rate_lock on public.comments;
create trigger comments_a_rate_lock before insert on public.comments for each row execute function public.rate_lock();

-- ================================================================ ops_2026-12-16.sql
-- SafePlum 게시판 운영 보완 (2026-12-16, 레드팀 D-05·D-06·D-07)
-- 실행: Supabase 대시보드 > SQL Editor 에 통째로 붙여 넣고 Run. 다시 실행해도 안전하다.
-- 먼저 실행돼 있어야 하는 파일: schema.sql, admin.sql, verify_on_write.sql, security_2026-12-06.sql
--   (security_2026-12-06.sql 을 아직 안 했다면 그 파일을 먼저 실행한다 — 이 파일 맨 아래 확인 쿼리의 앞 4칸이 그 파일 반영 여부)
--
-- | 번호 | 지적 | 고친 것 |
-- | D-06 | 누구나 부를 수 있는 visit_ping 이 하루 20만 행까지 받아, 임의 번호로 반복 호출하면 무료 DB(500MB)를 채울 수 있음 | 하루 상한 5,000명, 방문자 번호 원본은 30일만 보관(날짜별 합계 visit_days 는 400일) — 운영 화면은 최근 14일만 씀 |
-- | D-07 | 사진 저장소에 회원당 개수 제한이 없어, 인증 회원이 글에 붙이지 않은 사진을 API로 계속 올릴 수 있음 | 회원당 60장까지(글 1개 3장 기준 20개 글 분량) |

-- ------------------------------------------------------------ D-06) 방문 집계 상한·보관 기간
create or replace function public.visit_ping(p_vid text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_vid is null or p_vid !~ '^[0-9a-f]{16,32}$' then return; end if;
  if coalesce((select n from public.visit_days where day = d), 0) >= 5000 then return; end if;   -- 비정상 폭주 방지(실제 방문 규모의 수십 배)
  insert into public.visits (day, vid) values (d, p_vid) on conflict do nothing;
  if found then   -- 오늘 처음 온 방문자일 때만 1 더함
    insert into public.visit_days (day, n) values (d, 1) on conflict (day) do update set n = public.visit_days.n + 1;
  end if;
  if random() < 0.01 then
    delete from public.visits where day < d - 30;
    delete from public.visit_days where day < d - 400;
  end if;
end $$;
revoke execute on function public.visit_ping(text) from public;
grant execute on function public.visit_ping(text) to anon, authenticated;

-- ------------------------------------------------------------ D-07) 회원당 사진 60장
create or replace function public.my_image_count() returns integer
language sql stable security definer set search_path = public, storage as $$
  select count(*)::integer from storage.objects
  where bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text;
$$;
revoke all on function public.my_image_count() from public, anon;
grant execute on function public.my_image_count() to authenticated;

drop policy if exists "post_images_insert" on storage.objects;
create policy "post_images_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text
              and (public.is_verified(auth.uid()) or public.is_admin())
              and (public.is_admin() or public.my_image_count() < 60));

-- ================================================================ utm.sql
-- SNS 유입 추적 (2026-11-12) — Supabase SQL Editor 에서 한 번 실행합니다. 여러 번 실행해도 됩니다.
--
-- 1) utm_ping: 방문 주소에 utm_source 가 붙어 있으면 브라우저(assets/ping.js)가 한 번 부른다.
--    '어느 날, 어느 채널·분야·게시물에서 몇 번 들어왔는지'만 센다. 방문자를 구분하는 값(IP·계정·기기)은 저장하지 않는다.
-- 2) social_stats: SNS 자동 운영(GitHub Actions)이 성과를 읽어 갈 때 부른다. 읽기 전용이고, 아래 social_keys 에 넣은 열쇠가 맞아야 답한다.
--    서비스 키(service_role)를 GitHub 에 넣지 않기 위한 장치다.

create table if not exists public.utm_hits (
  day date not null,
  source text not null,
  medium text not null default '',
  campaign text not null default '',
  content text not null default '',
  hits integer not null default 0,
  primary key (day, source, medium, campaign, content)
);
alter table public.utm_hits enable row level security;
revoke all on public.utm_hits from anon, authenticated;

create or replace function public.utm_ping(p_source text, p_medium text default '', p_campaign text default '', p_content text default '') returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
        ok constant text := '^[0-9A-Za-z_.-]{1,40}$';
begin
  if p_source is null or p_source !~ ok then return; end if;
  p_medium := coalesce(p_medium, ''); p_campaign := coalesce(p_campaign, ''); p_content := coalesce(p_content, '');
  if (p_medium <> '' and p_medium !~ ok) or (p_campaign <> '' and p_campaign !~ ok) or (p_content <> '' and p_content !~ ok) then return; end if;
  -- 하루에 새로 생길 수 있는 조합 수를 막아 둔다(주소를 바꿔 가며 표를 부풀리는 장난 방지). 이미 있는 조합의 횟수는 계속 센다.
  if (select count(*) from public.utm_hits where day = d) >= 2000
     and not exists (select 1 from public.utm_hits where day = d and source = p_source and medium = p_medium and campaign = p_campaign and content = p_content) then
    return;
  end if;
  insert into public.utm_hits (day, source, medium, campaign, content, hits) values (d, p_source, p_medium, p_campaign, p_content, 1)
  on conflict (day, source, medium, campaign, content) do update set hits = public.utm_hits.hits + 1;
  if random() < 0.01 then delete from public.utm_hits where day < d - 800; end if;
end $$;
revoke execute on function public.utm_ping(text, text, text, text) from public;
grant execute on function public.utm_ping(text, text, text, text) to anon, authenticated;

create table if not exists public.social_keys (
  key text primary key check (char_length(key) >= 32),
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.social_keys enable row level security;
revoke all on public.social_keys from anon, authenticated;

create or replace function public.social_stats(p_key text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_key is null or not exists (select 1 from public.social_keys where key = p_key) then
    return jsonb_build_object('error', 'unauthorized');
  end if;
  if p_to - p_from > 400 then p_from := p_to - 400; end if;
  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'utm', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'source', source, 'medium', medium, 'campaign', campaign, 'content', content, 'hits', hits) order by day)
                     from public.utm_hits where day between p_from and p_to), '[]'::jsonb),
    'visitors', coalesce((select jsonb_agg(jsonb_build_object('day', x.day, 'visitors', x.n) order by x.day)
                          from (select day, count(*) as n from public.visits where day between p_from and p_to group by day) x), '[]'::jsonb),
    'signups', (select count(*) from public.profiles where (created_at at time zone 'Asia/Seoul')::date between p_from and p_to),
    'posts', (select count(*) from public.posts where (created_at at time zone 'Asia/Seoul')::date between p_from and p_to),
    'comments', (select count(*) from public.comments where (created_at at time zone 'Asia/Seoul')::date between p_from and p_to)
  );
end $$;
revoke execute on function public.social_stats(text, date, date) from public;
grant execute on function public.social_stats(text, date, date) to anon, authenticated;

-- 열쇠 넣기(한 번만): 아래 줄의 '여기에…' 를 32자 이상 임의 문자열로 바꿔 실행하고, 같은 값을 GitHub Secret SOCIAL_STATS_KEY 에 넣습니다.
-- insert into public.social_keys (key, note) values ('여기에_32자_이상_임의_문자열', 'GitHub Actions SNS 성과 수집');

-- ================================================================ pagestats.sql
-- 페이지별 이용 집계 (2026-11-30) — Supabase SQL Editor 에서 한 번 실행합니다. 여러 번 실행해도 됩니다.
--
-- 무엇을 세나: '어느 날, 어느 화면(주소 경로)이, 어디서 들어와(유입 사이트 이름만), 몇 번 열렸고 몇 번 인쇄됐는지'의 횟수만.
-- 세지 않는 것: 방문자를 구분하는 값(IP·계정·기기 번호·쿠키). 같은 사람이 여러 번 열면 여러 번으로 센다.
-- 브라우저(assets/ping.js)가 page_ping 을 부른다. 이 SQL 을 실행하기 전에는 요청이 조용히 실패하고 화면에는 영향이 없다.
-- 운영 화면: 게시판 → 운영 관리 → 현황 아래 '화면별 이용(최근 7일)'. 운영자(is_admin)만 읽을 수 있다.
-- 2026-11-30 추가: 양식·파일 내려받기 횟수(kind 'dl', 경로는 파일 주소). 파일별 합계만 public_file_downloads 로 누구나 읽는다
--   (자료실 '인기순' 정렬용 — 날짜·유입·방문자 정보는 내보내지 않는다).

create table if not exists public.page_hits (
  day date not null,
  kind text not null check (kind in ('view', 'print', 'dl')),
  path text not null,
  ref text not null default '',
  hits integer not null default 0,
  primary key (day, kind, path, ref)
);
alter table public.page_hits enable row level security;
-- 이미 만든 표의 종류 제한을 'dl' 포함으로 바꾼다(여러 번 실행해도 됨)
alter table public.page_hits drop constraint if exists page_hits_kind_check;
alter table public.page_hits add constraint page_hits_kind_check check (kind in ('view', 'print', 'dl'));
revoke all on public.page_hits from anon, authenticated;

-- 하루에 새로 생길 수 있는 (경로·유입) 조합 수 상한 — 주소를 바꿔 가며 표를 부풀리는 장난 방지.
-- 매번 count(*) 로 세지 않도록 날짜별 칸 수를 따로 둔다(레드팀 지적: visit_ping 의 count(*) 부하).
create table if not exists public.page_hit_days (
  day date primary key,
  combos integer not null default 0
);
alter table public.page_hit_days enable row level security;
revoke all on public.page_hit_days from anon, authenticated;

create or replace function public.page_ping(p_kind text, p_path text, p_ref text default '') returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
        n integer;
begin
  if p_kind is null or p_kind not in ('view', 'print', 'dl') then return; end if;
  p_path := coalesce(p_path, ''); p_ref := lower(coalesce(p_ref, ''));
  if p_kind = 'dl' then
    p_ref := '';
    if p_path !~ '^assets/files/' then return; end if;   -- 내려받기는 사이트 안 파일만
  end if;
  if p_path !~ '^[0-9A-Za-z_./-]{0,160}$' or p_path like '%..%' then return; end if;
  if p_ref <> '' and p_ref !~ '^[0-9a-z.-]{3,80}$' then return; end if;
  update public.page_hits set hits = hits + 1 where day = d and kind = p_kind and path = p_path and ref = p_ref;
  if found then return; end if;
  insert into public.page_hit_days (day, combos) values (d, 1)
  on conflict (day) do update set combos = public.page_hit_days.combos + 1
  returning combos into n;
  if n > 5000 then return; end if;
  insert into public.page_hits (day, kind, path, ref, hits) values (d, p_kind, p_path, p_ref, 1)
  on conflict (day, kind, path, ref) do update set hits = public.page_hits.hits + 1;
  if random() < 0.005 then
    delete from public.page_hits where day < d - 400;
    delete from public.page_hit_days where day < d - 400;
  end if;
end $$;
revoke execute on function public.page_ping(text, text, text) from public;
grant execute on function public.page_ping(text, text, text) to anon, authenticated;

-- 운영자용 요약: 최근 p_days 일(최대 90) — 많이 본 화면, 유입 사이트, 많이 인쇄한 화면, 날짜별 합계
create or replace function public.admin_page_stats(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
        f date;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  f := d - greatest(1, least(coalesce(p_days, 7), 90)) + 1;
  return jsonb_build_object(
    'from', f, 'to', d,
    'pages', coalesce((select jsonb_agg(x) from (select path, sum(hits) as n from public.page_hits where kind = 'view' and day >= f group by path order by n desc limit 30) x), '[]'::jsonb),
    'refs', coalesce((select jsonb_agg(x) from (select ref, sum(hits) as n from public.page_hits where kind = 'view' and day >= f and ref <> '' group by ref order by n desc limit 20) x), '[]'::jsonb),
    'prints', coalesce((select jsonb_agg(x) from (select path, sum(hits) as n from public.page_hits where kind = 'print' and day >= f group by path order by n desc limit 20) x), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(x order by x.day) from (select day, sum(hits) filter (where kind = 'view') as views, sum(hits) filter (where kind = 'print') as prints
                                                              from public.page_hits where day >= f group by day) x), '[]'::jsonb)
  );
end $$;
revoke execute on function public.admin_page_stats(integer) from public, anon;   -- Supabase 는 새 함수에 anon 실행 권한을 따로 주므로 함께 회수(2026-11-30 실행 때 확인)
grant execute on function public.admin_page_stats(integer) to authenticated;

-- 파일별 내려받기 합계(최근 p_days 일, 최대 365) — 자료실 '인기순'. 파일 경로와 횟수만 돌려준다.
create or replace function public.public_file_downloads(p_days integer default 90) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.n desc), '[]'::jsonb) from (
    select path, sum(hits)::integer as n from public.page_hits
    where kind = 'dl' and day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(coalesce(p_days, 90), 365)) + 1
    group by path order by n desc limit 500) x;
$$;
revoke execute on function public.public_file_downloads(integer) from public;
grant execute on function public.public_file_downloads(integer) to anon, authenticated;

-- ================================================================ backup.sql
-- SafePlum 게시판 백업 (2026-12-20)
-- 운영 관리 → '백업' 탭의 [백업 파일 내려받기] 버튼이 부르는 함수. 운영자(is_admin)만 실행된다.
-- Supabase 무료 요금제는 백업 파일을 내려받을 수 없어서, 운영자 브라우저가 이 함수 결과를 JSON 파일로 저장한다(서버비 0).
-- 여러 번 실행해도 안전하다.
--
-- 담는 것: 회원(닉네임·역할·가입일 — 이메일 제외), 글(삭제한 글 포함), 댓글, 신고, 글쓰기 정지, 처리 기록, 날짜별 방문·유입·화면 집계
-- 빼는 것: 이메일·비밀번호(auth.users), 접속 기록(IP), 재가입 차단 목록, 방문자 번호 원본, 인증 기록
--   → 파일에 개인정보를 최소로 남기기 위함. 계정 자체는 Supabase 가 관리하므로 이 파일로 되살리는 대상이 아니다.

create or replace function public.admin_backup() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := jsonb_build_object('format', 'safeplum-board-backup', 'version', 1, 'exported_at', now());
  t text;
  rows jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;
  -- 표가 아직 없는 DB(SQL 일부만 실행)에서도 멈추지 않도록 있는 표만 담는다
  foreach t in array array['posts', 'comments', 'reports', 'suspensions', 'admin_log', 'visit_days', 'utm_hits', 'page_hits'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into rows;
      out := out || jsonb_build_object(t, rows);
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nickname', nickname, 'role', role, 'created_at', created_at)), '[]'::jsonb)
    into rows from public.profiles;
  out := out || jsonb_build_object('profiles', rows);
  return out;
end $$;
revoke all on function public.admin_backup() from public, anon;
grant execute on function public.admin_backup() to authenticated;

-- ================================================================ ⑥ 확인 (모두 true 여야 함)
select
  (select position('is_verified' in pg_get_expr(polwithcheck, polrelid)) > 0 from pg_policy where polname = 'post_images_insert') as photo_needs_verify,
  (select position('email/signup' in prosrc) = 0 from pg_proc where proname = 'mark_verified') as signup_amr_removed,
  (select count(*) = 2 from pg_trigger where tgname in ('posts_a_rate_lock', 'comments_a_rate_lock')) as rate_lock_on,
  (select position('>= 5000' in prosrc) > 0 from pg_proc where proname = 'visit_ping') as visit_cap_5000,
  (select position('my_image_count' in pg_get_expr(polwithcheck, polrelid)) > 0 from pg_policy where polname = 'post_images_insert') as photo_cap_60,
  (select count(*) = 1 from pg_proc where proname = 'utm_ping') as utm_on,
  (select count(*) = 1 from pg_proc where proname = 'page_ping') as pagestats_on,
  (select count(*) = 1 from pg_proc where proname = 'public_file_downloads') as downloads_on,
  (select count(*) = 1 from pg_proc where proname = 'admin_backup') as backup_on;
