-- SafePlum 게시판 정리 (2026-12-22, 운영자 결정 ①②③)
-- 실행: Supabase SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전하다. community_2026-12-22.sql 보다 먼저든 나중이든 상관없다.
-- 글·댓글은 지우지 않는다. 표시 위치(운영자 정리)와 분류 이름, 운영자 닉네임만 바꾼다.
--
-- ① 운영자 [정리] 글과 운영자가 묻고 답한 Q&A(FAQ)를 기본 목록에서 빼고 '운영자 정리'(자유게시판)·'자주 묻는 질문'(Q&A)에서 모아 본다
--    → posts.digest = true. 제목 검색에는 그대로 나온다. 운영자는 글 보기의 ⋯ 메뉴에서 다시 넣고 뺄 수 있다.
-- ② 운영자 닉네임 '운영자1' → 'SafePlum' (일반 회원은 쓸 수 없는 예약어라 사칭 방지). 이미 쓴 글·댓글의 표시 닉네임도 함께 바꾼다.
-- ③ 자유게시판 분류 8개 → 5개: 현장 이야기·잡담 → 현장·일상 / 자격·교육·이직·진로 → 진로·자격 / 정보 공유·자료 공유·자료 요청은 그대로.
--    지난 가입 인사 글(가입인사)은 분류를 그대로 두고 목록 칩만 없앤다(전에도 '전체'에는 나오지 않았다).
--
-- 되돌리기: update public.posts set digest = false;  (분류 이름·닉네임은 아래 '되돌리기' 주석 참고)

-- ------------------------------------------------------------ ① 운영자 정리 표시
alter table public.posts add column if not exists digest boolean not null default false;
create index if not exists posts_board_digest_created on public.posts (board, digest, created_at desc) where deleted_at is null;
-- 브라우저에는 이 열의 쓰기 권한을 주지 않는다(insert/update 는 컬럼 단위 grant). 바꾸는 길은 아래 운영자 함수뿐.

create or replace function public.admin_set_digest(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  perform set_config('app.sys', '1', true);
  update public.posts set digest = coalesce(p_on, false) where id = p_id and deleted_at is null;
  perform set_config('app.sys', '', true);
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;
revoke all on function public.admin_set_digest(bigint, boolean) from public, anon;
grant execute on function public.admin_set_digest(bigint, boolean) to authenticated;

-- 미리 보기(Run 하면 결과 탭 중 하나로 나온다): 옮길 글 목록
select p.id, p.board, p.category, p.title, p.comment_count,
       case when p.title like '[정리]%' then '[정리] 글' else '묻고 답한 FAQ' end as kind
  from public.posts p join public.profiles a on a.id = p.author_id and a.role = 'admin'
 where p.deleted_at is null and p.board in ('free', 'qna') and p.notice = false and p.digest = false
   and (p.title like '[정리]%'
        or (p.board = 'qna' and p.comment_count > 0
            and not exists (select 1 from public.comments c left join public.profiles ca on ca.id = c.author_id
                             where c.post_id = p.id and c.deleted_at is null and coalesce(ca.role, '') <> 'admin')))
 order by p.id;

do $$ begin
  perform set_config('app.sys', '1', true);
  update public.posts p set digest = true
    from public.profiles a
   where a.id = p.author_id and a.role = 'admin'
     and p.deleted_at is null and p.board in ('free', 'qna') and p.notice = false and p.digest = false
     and (p.title like '[정리]%'
          or (p.board = 'qna' and p.comment_count > 0
              and not exists (select 1 from public.comments c left join public.profiles ca on ca.id = c.author_id
                               where c.post_id = p.id and c.deleted_at is null and coalesce(ca.role, '') <> 'admin')));
  perform set_config('app.sys', '', true);
end $$;

-- ------------------------------------------------------------ ② 운영자 닉네임
do $$
declare op uuid;
begin
  select id into op from public.profiles where nickname = '운영자1' and role = 'admin';
  if op is null then raise notice '운영자1 닉네임을 가진 운영자 계정이 없어 건너뜀(이미 바뀌었을 수 있음)'; return; end if;
  if exists (select 1 from public.profiles where lower(nickname) = 'safeplum' and id <> op) then raise exception 'SafePlum 닉네임을 다른 계정이 쓰고 있습니다'; end if;
  update public.profiles set nickname = 'SafePlum', nickname_changed_at = now() where id = op;
  perform set_config('app.sys', '1', true);
  update public.posts set author_nick = 'SafePlum' where author_id = op and author_nick is distinct from 'SafePlum';
  update public.comments set author_nick = 'SafePlum' where author_id = op and author_nick is distinct from 'SafePlum';
  perform set_config('app.sys', '', true);
end $$;
-- 되돌리기: update public.profiles set nickname = '운영자1' where nickname = 'SafePlum' and role = 'admin'; (글·댓글 author_nick 도 같은 방식)

-- ------------------------------------------------------------ ③ 자유게시판 분류
do $$ begin
  perform set_config('app.sys', '1', true);
  update public.posts set category = '현장·일상' where board = 'free' and category in ('현장 이야기', '잡담');
  update public.posts set category = '진로·자격' where board = 'free' and category in ('자격·교육', '이직·진로');
  perform set_config('app.sys', '', true);
end $$;
-- 되돌리기: 옛 분류는 하나로 합쳐졌으므로 글별로 되돌려야 한다. 실행 전 백업(운영 관리 → 백업)을 먼저 받아 두면 확인할 수 있다.

-- ------------------------------------------------------------ 백업에 digest 가 포함되는지: admin_backup 은 posts 전체 열을 내보내므로 따로 바꿀 것 없음

-- ------------------------------------------------------------ 확인 (모두 true, 숫자는 참고)
select
  (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'digest') as digest_on,
  (select count(*) = 1 from pg_proc where proname = 'admin_set_digest') as digest_fn_on,
  (select count(*) from public.posts where digest and deleted_at is null and board = 'free') as free_digest_n,
  (select count(*) from public.posts where digest and deleted_at is null and board = 'qna') as qna_faq_n,
  (select count(*) = 0 from public.profiles where nickname = '운영자1' and role = 'admin') as nick_changed,
  (select count(*) = 0 from public.posts where board = 'free' and deleted_at is null and category in ('현장 이야기', '잡담', '자격·교육', '이직·진로')) as cats_merged;
