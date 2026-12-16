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

-- ------------------------------------------------------------ 확인용 (결과가 모두 true 이면 12/06·12/16 보완이 모두 반영된 것)
select
  (select position('is_verified' in pg_get_expr(polwithcheck, polrelid)) > 0 from pg_policy where polname = 'post_images_insert') as photo_needs_verify,
  (select position('email/signup' in prosrc) = 0 from pg_proc where proname = 'mark_verified') as signup_amr_removed,
  (select position('count(*)' in prosrc) = 0 from pg_proc where proname = 'visit_ping') as visit_no_count,
  (select count(*) = 2 from pg_trigger where tgname in ('posts_a_rate_lock', 'comments_a_rate_lock')) as rate_lock_on,
  (select position('>= 5000' in prosrc) > 0 from pg_proc where proname = 'visit_ping') as visit_cap_5000,
  (select position('my_image_count' in pg_get_expr(polwithcheck, polrelid)) > 0 from pg_policy where polname = 'post_images_insert') as photo_cap_60;
