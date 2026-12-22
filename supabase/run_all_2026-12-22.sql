-- SafePlum 2026-12-22 운영 DB 한 번에 실행 (Supabase SQL Editor 에 통째로 붙여 넣고 Run)
-- 내용: ① community_2026-12-22.sql (답글의 답글 알림·답변 수·공감은 인증 회원만) ② board_tidy_2026-12-22.sql (운영자 정리·닉네임 SafePlum·분류 5개)
-- 여러 번 실행해도 안전합니다. 맨 아래 결과 칸 11개가 모두 true(숫자 칸은 옮긴 글 수)면 끝입니다.
-- 실행 전에 운영 관리 → 백업으로 백업을 한 번 받아 두는 것을 권합니다.

-- SafePlum 게시판 대화 기능 보완 (2026-12-22, QA·레드팀 검토 반영)
-- 실행: Supabase SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전하다. 먼저 community_2026-12-20.sql 이 실행돼 있어야 한다.
-- 글·댓글·회원 데이터는 지우지 않는다(열을 더하고, 함수·트리거를 바꾸고, 새 열 값을 한 번 채운다).
--
-- | QA·레드팀 | 문제 | 고친 것 |
-- | QA-1 | 답글에 답하면 그 답글 쓴 사람에게 알림이 안 감(트리거가 부모를 맨 위 댓글로 바꿔 대상이 사라짐) | comments.reply_to_user 에 '실제로 답한 댓글의 작성자'를 남기고 알림 조건에 넣음 |
-- | QA-3 | 맨 위 댓글이 삭제된 답글에 답하면 삭제된 댓글 아래로 들어감 | 맨 위 댓글이 삭제됐으면 바꾸지 않고 그 답글 아래에 둠 |
-- | QA-8 | 질문자가 자기 질문에 보충 댓글을 달면 '답변 대기'에서 빠짐 | posts.answer_count(질문자 아닌 회원의 댓글 수)를 따로 셈 |
-- | 레드팀-7 | 이메일 인증 없이 만든 계정으로 공감을 계속 누를 수 있음(순위 조작) | 공감도 글쓰기와 같이 인증 회원만, 하루 300 → 50회 |

-- ------------------------------------------------------------ 1) 답한 대상(사람) 남기기 + 삭제된 맨 위 댓글 처리
alter table public.comments add column if not exists reply_to_user uuid;   -- 탈퇴하면 알림만 사라지면 되므로 외래키를 걸지 않음

create or replace function public.comments_parent_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare ppost bigint; pparent bigint; pauthor uuid; gp_alive boolean;
begin
  if new.parent_id is null then new.reply_to_user := null; return new; end if;
  select post_id, parent_id, author_id into ppost, pparent, pauthor from public.comments where id = new.parent_id and deleted_at is null;
  if not found or ppost is distinct from new.post_id then raise exception 'BAD_PARENT'; end if;
  new.reply_to_user := pauthor;                       -- 실제로 답한 댓글을 쓴 사람(알림 대상)
  if pparent is not null then
    select true into gp_alive from public.comments where id = pparent and deleted_at is null;
    if coalesce(gp_alive, false) then new.parent_id := pparent; end if;   -- 한 단계로 모으되, 맨 위 댓글이 지워졌으면 그대로
  end if;
  return new;
end $$;
drop trigger if exists comments_parent_bi on public.comments;
create trigger comments_parent_bi before insert on public.comments for each row execute function public.comments_parent_check();

-- 이미 있는 답글: 대상은 부모 댓글 작성자로 채움(한 번)
update public.comments c set reply_to_user = p.author_id
  from public.comments p where c.parent_id = p.id and c.reply_to_user is null and c.parent_id is not null;

create or replace function public.my_notifications(p_since timestamptz default now() - interval '30 days', p_limit integer default 30)
returns table (comment_id bigint, post_id bigint, post_title text, board text, kind text, nick text, snippet text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, p.id, p.title, p.board,
         case when c.parent_id is not null and (c.reply_to_user = auth.uid() or par.author_id = auth.uid()) then 'reply' else 'comment' end,
         coalesce(c.author_nick, pr.nickname, '탈퇴한 회원'), left(regexp_replace(c.body, '\s+', ' ', 'g'), 80), c.created_at
    from public.comments c
    join public.posts p on p.id = c.post_id and p.deleted_at is null
    left join public.comments par on par.id = c.parent_id
    left join public.profiles pr on pr.id = c.author_id
   where auth.uid() is not null and c.deleted_at is null
     and c.author_id is distinct from auth.uid()
     and c.created_at > greatest(coalesce(p_since, now() - interval '30 days'), now() - interval '90 days')
     and (p.author_id = auth.uid() or par.author_id = auth.uid() or c.reply_to_user = auth.uid())
   order by c.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;
revoke all on function public.my_notifications(timestamptz, integer) from public, anon;
grant execute on function public.my_notifications(timestamptz, integer) to authenticated;

-- ------------------------------------------------------------ 2) 답변 수(질문자 본인 댓글 제외)
alter table public.posts add column if not exists answer_count integer not null default 0;

create or replace function public.posts_answer_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid bigint := coalesce(new.post_id, old.post_id);
begin
  perform set_config('app.sys', '1', true);
  update public.posts p set answer_count = (select count(*) from public.comments c where c.post_id = p.id and c.deleted_at is null and c.author_id is distinct from p.author_id)
   where p.id = pid;
  perform set_config('app.sys', '', true);
  return null;
end $$;
drop trigger if exists comments_answer_cnt on public.comments;
create trigger comments_answer_cnt after insert or update of deleted_at on public.comments for each row execute function public.posts_answer_count();

do $$ begin
  perform set_config('app.sys', '1', true);
  update public.posts p set answer_count = (select count(*) from public.comments c where c.post_id = p.id and c.deleted_at is null and c.author_id is distinct from p.author_id);
  perform set_config('app.sys', '', true);
end $$;

-- ------------------------------------------------------------ 3) 공감: 인증 회원만, 하루 50회
create or replace function public.toggle_reaction(p_type text, p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); owner uuid; liked boolean; n integer;
begin
  if me is null then raise exception 'LOGIN_REQUIRED'; end if;
  if not exists (select 1 from public.member_verify v where v.user_id = me) and not public.is_admin() then raise exception 'VERIFY_REQUIRED'; end if;
  if p_type = 'post' then select author_id into owner from public.posts where id = p_id and deleted_at is null;
  elsif p_type = 'comment' then select author_id into owner from public.comments where id = p_id and deleted_at is null;
  else raise exception 'BAD_TARGET'; end if;
  if not found then raise exception 'NOT_FOUND'; end if;
  if owner = me then raise exception 'SELF_REACTION'; end if;
  if exists (select 1 from public.suspensions s where s.user_id = me and (s.until is null or s.until > now())) then raise exception 'SUSPENDED'; end if;
  perform pg_advisory_xact_lock(hashtext('react:' || me::text));
  if (select count(*) from public.reactions where user_id = me and created_at > now() - interval '1 day') >= 50 then raise exception 'DAILY_LIMIT'; end if;
  delete from public.reactions where target_type = p_type and target_id = p_id and user_id = me;
  if found then liked := false;
  else insert into public.reactions (target_type, target_id, user_id) values (p_type, p_id, me); liked := true;
  end if;
  select count(*) into n from public.reactions where target_type = p_type and target_id = p_id;
  perform set_config('app.sys', '1', true);
  if p_type = 'post' then update public.posts set like_count = n where id = p_id;
  else update public.comments set like_count = n where id = p_id; end if;
  perform set_config('app.sys', '', true);
  return jsonb_build_object('liked', liked, 'count', n);
end $$;
revoke all on function public.toggle_reaction(text, bigint) from public, anon;
grant execute on function public.toggle_reaction(text, bigint) to authenticated;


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

-- ------------------------------------------------------------ 확인 (true 9개 + 숫자 2개)
select
  (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'comments' and column_name = 'reply_to_user') as reply_to_on,
  (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'answer_count') as answer_count_on,
  (select count(*) = 1 from pg_trigger where tgname = 'comments_answer_cnt') as answer_trigger_on,
  (select position('reply_to_user' in prosrc) > 0 from pg_proc where proname = 'my_notifications') as noti_reply_on,
  (select position('VERIFY_REQUIRED' in prosrc) > 0 and position('>= 50' in prosrc) > 0 from pg_proc where proname = 'toggle_reaction') as like_guard_on,
  (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'digest') as digest_on,
  (select count(*) = 1 from pg_proc where proname = 'admin_set_digest') as digest_fn_on,
  (select count(*) = 0 from public.profiles where nickname = '운영자1' and role = 'admin') as nick_changed,
  (select count(*) = 0 from public.posts where board = 'free' and deleted_at is null and category in ('현장 이야기', '잡담', '자격·교육', '이직·진로')) as cats_merged,
  (select count(*) from public.posts where digest and deleted_at is null and board = 'free') as free_digest_n,
  (select count(*) from public.posts where digest and deleted_at is null and board = 'qna') as qna_faq_n;
