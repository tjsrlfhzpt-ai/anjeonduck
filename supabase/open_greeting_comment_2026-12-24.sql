-- SafePlum 2026-12-24 · 가입 인사와 댓글은 이메일 인증 없이 쓰기 (운영자 결정)
-- Supabase SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전하고, 글·댓글·회원 데이터는 건드리지 않는다.
-- 그대로 두는 것: 로그인 필요, 연속 등록·하루 횟수 제한, 글쓰기 정지, 신고. 다른 글(질문·자료 등)과 사진 첨부는 지금처럼 1회 인증.
create or replace function public.guard_verified() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.sys', true), '') = '1' then return new; end if;
  if auth.uid() is null or public.is_admin() then return new; end if;
  if tg_table_name = 'comments' then return new; end if;
  if tg_table_name = 'posts' then
    if new.board = 'free' and new.category = '가입인사' then return new; end if;
  end if;
  if not public.is_verified(auth.uid()) then raise exception 'VERIFY_REQUIRED'; end if;
  return new;
end $$;
revoke all on function public.guard_verified() from public, anon, authenticated;
select position('가입인사' in prosrc) > 0 as "적용됨" from pg_proc where oid = 'public.guard_verified()'::regprocedure;
