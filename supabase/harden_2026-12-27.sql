-- 2026-12-27 레드팀 점검 후속(운영 DB에는 운영자 승인 뒤 실행). 여러 번 실행해도 된다.
-- 1) 운영자 사칭 닉네임 막기: 지금은 'SafePlum'과 똑같을 때만 막혀 'SafePlum_' '세이프플럼운영자' 같은 이름이 통과한다.
--    이미 가입한 회원의 닉네임은 바꾸지 않는다(새로 가입하거나 바꿀 때만 적용).
create or replace function public.nickname_ok(p text) returns boolean language sql immutable set search_path = public as $$
  select p is not null and char_length(p) between 2 and 12 and p ~ '^[0-9A-Za-z가-힣_]+$'
     and lower(p) not in ('운영팀', '관리자', 'admin')
     and lower(replace(p, '_', '')) !~ '(운영자|운영진|safeplum|safetake|세이프플럼|세이프테이크|administrator)';
$$;
-- 2) 이메일 인증 없이 쓴 가입 인사를 '수정'으로 다른 분류로 옮기는 길 막기(가입 인사로 두고 고치는 것은 그대로 된다)
drop trigger if exists posts_guard_verified_upd on public.posts;
create trigger posts_guard_verified_upd before update of category on public.posts for each row execute function public.guard_verified();
-- 확인
select public.nickname_ok('SafePlum_') as "false여야 함", public.nickname_ok('세이프플럼운영자') as "false여야 함2",
       public.nickname_ok('안전관리자') as "true여야 함", public.nickname_ok('초급안전관리자') as "true여야 함2",
       (select count(*) from pg_trigger where tgname = 'posts_guard_verified_upd') as "1이어야 함";
