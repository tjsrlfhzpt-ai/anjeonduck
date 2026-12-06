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

-- ------------------------------------------------------------ 확인용 (결과가 모두 true 이면 반영된 것)
select
  (select position('is_verified' in pg_get_expr(polwithcheck, polrelid)) > 0 from pg_policy where polname = 'post_images_insert') as photo_needs_verify,
  (select position('email/signup' in prosrc) = 0 from pg_proc where proname = 'mark_verified') as signup_amr_removed,
  (select position('count(*)' in prosrc) = 0 from pg_proc where proname = 'visit_ping') as visit_no_count,
  (select count(*) = 2 from pg_trigger where tgname in ('posts_a_rate_lock', 'comments_a_rate_lock')) as rate_lock_on;
