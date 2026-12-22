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

-- ------------------------------------------------------------ 확인 (모두 true)
select
  (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'comments' and column_name = 'reply_to_user') as reply_to_on,
  (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'answer_count') as answer_count_on,
  (select count(*) = 1 from pg_trigger where tgname = 'comments_answer_cnt') as answer_trigger_on,
  (select position('reply_to_user' in prosrc) > 0 from pg_proc where proname = 'my_notifications') as noti_reply_on,
  (select position('VERIFY_REQUIRED' in prosrc) > 0 and position('>= 50' in prosrc) > 0 from pg_proc where proname = 'toggle_reaction') as like_guard_on;
