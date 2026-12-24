-- SafePlum 2026-12-24 게시판 — Supabase SQL Editor 에 통째로 붙여 넣고 Run 한 번
-- ① 가입 인사·댓글은 이메일 인증 없이 ② 본인 댓글 수정 ③ 댓글 없는 가입 인사 15건에 운영자 답글
-- 여러 번 실행해도 안전하다(이미 댓글이 있는 글은 건너뜀). 답글 문구는 아래 ③에서 고친 뒤 실행해도 된다.

-- ① ------------------------------------------------------------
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

-- ② ------------------------------------------------------------
-- 본인 댓글 고치기: 쓴 사람만, 지우지 않은 댓글만, 정지 중이면 거절. 작성 시각은 그대로, 고친 시각은 edited_at 에 남긴다
alter table public.comments add column if not exists edited_at timestamptz;
create or replace function public.edit_comment(p_id bigint, p_body text) returns boolean
language plpgsql security definer set search_path = public as $$
declare b text := btrim(coalesce(p_body, ''));
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.is_suspended(auth.uid()) then raise exception 'SUSPENDED'; end if;
  if char_length(b) not between 1 and 2000 then raise exception 'comments_body_check'; end if;
  update public.comments set body = b, edited_at = now() where id = p_id and author_id = auth.uid() and deleted_at is null;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  return true;
end $$;
revoke all on function public.edit_comment(bigint, text) from public, anon;
grant execute on function public.edit_comment(bigint, text) to authenticated;

-- ③ ------------------------------------------------------------
do $$
declare
  uid uuid := (select id from auth.users where email = 'tjsrlfhzpt@gmail.com');
  r record;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid and role = 'admin') then raise exception '운영자 계정을 찾지 못했습니다.'; end if;
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
  for r in select * from (values
      (160, '김중령님, 반갑습니다 😊 처음에는 모르는 게 많은 게 당연합니다. 막히는 부분은 Q&A에 편하게 남겨 주세요.'),
      (158, '셎이님, 반갑습니다 🙌 현장에서 쓸 만한 자료를 계속 올리겠습니다. 오늘도 안전하게 보내세요!'),
      (156, '모몽가sky1님, 가입 감사합니다 😊 필요한 서식이 있으면 자료 요청에 남겨 주세요.'),
      (155, '서영다솔맘님, 반갑습니다 😊 궁금한 점은 언제든 편하게 물어봐 주세요.'),
      (154, '감자의난님, 좋게 봐 주셔서 감사합니다 😄 자주 들러 주세요!'),
      (153, '쏘씨드님, 반갑습니다 🙂 업무하시다 헷갈리는 부분이 있으면 Q&A에 올려 주세요. 같이 찾아보겠습니다.'),
      (152, 'foxn님, 반갑습니다 👷 감리 현장 이야기도 가끔 들려주시면 다른 분들께 도움이 될 것 같습니다.'),
      (151, 'safe1234님, 가입 감사합니다 😊 편하게 둘러보세요.'),
      (150, '쩐닭님, 따뜻한 말씀 감사합니다 😊 유익하다고 해 주시니 힘이 납니다.'),
      (149, '오천아재님, 반갑습니다 🙂 쓰시다가 불편한 점이 있으면 알려 주세요.'),
      (148, '안전과보건님, 반갑습니다 😄 필요한 자료 많이 가져가세요!'),
      (146, '네모상자님, 첫 시작을 응원합니다 💪 신입 때 헷갈리기 쉬운 것들은 Q&A에 편하게 물어봐 주세요.'),
      (145, 'Gozo님, 반갑습니다 😊 현장에서 겪은 이야기나 정보도 편하게 나눠 주세요.'),
      (144, '면순이님, 저도 반갑습니다 😊 자주 뵙겠습니다.'),
      (143, 'safe2027님, 건설안전관리자로 첫발을 떼신 것 축하드립니다 👏 말씀처럼 모두 안전하게 퇴근했으면 좋겠습니다.')
    ) as v(pid, body) order by pid
  loop
    if exists (select 1 from public.posts where id = r.pid and deleted_at is null)
       and not exists (select 1 from public.comments where post_id = r.pid and deleted_at is null) then
      insert into public.comments (post_id, body, author_id) values (r.pid, r.body, uid);
    end if;
  end loop;
end $$;

select (select position('가입인사' in prosrc) > 0 from pg_proc where oid = 'public.guard_verified()'::regprocedure) as "인증없이_쓰기",
  to_regprocedure('public.edit_comment(bigint, text)') is not null as "댓글_수정",
  (select count(*) from public.comments c join public.profiles p on p.id = c.author_id where p.role = 'admin' and c.deleted_at is null and c.post_id in (160, 158, 156, 155, 154, 153, 152, 151, 150, 149, 148, 146, 145, 144, 143)) as "답글_달린_글",
  (select count(*) from public.posts o left join public.profiles p on p.id = o.author_id where o.deleted_at is null and o.board <> 'job' and o.comment_count = 0 and coalesce(p.role, '') <> 'admin') as "댓글_없는_회원글";
