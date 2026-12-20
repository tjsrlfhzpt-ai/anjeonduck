-- SafePlum 게시판을 '대화하는 곳'으로 (2026-12-20)
-- 실행: Supabase SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전하다.
-- 먼저 실행돼 있어야 하는 파일: schema.sql, admin.sql, verify_on_write.sql, nick_snapshot.sql (운영 DB 는 모두 반영된 상태)
--
-- | 기능 | 무엇을 하나 |
-- | 1 답글 | 댓글에 답글(한 단계). comments.parent_id — 답글의 답글은 같은 댓글 아래로 모은다 |
-- | 2 공감 | 글·댓글에 '공감' 한 번(다시 누르면 취소). reactions 표, posts·comments.like_count. 내 글·댓글에는 못 누름 |
-- | 3 알림 | 내 글에 달린 댓글, 내 댓글에 달린 답글을 모아 보는 my_notifications(). 읽은 시점은 브라우저에 둔다(서버 저장 없음) |
-- 서버 비용: 표 1개·열 3개·함수 3개. 메일·푸시는 보내지 않는다(메일 알림은 SMTP 연결 뒤 따로).

-- ------------------------------------------------------------ 1) 답글
alter table public.comments add column if not exists parent_id bigint references public.comments (id) on delete set null;
create index if not exists comments_parent on public.comments (parent_id) where parent_id is not null;
grant insert (post_id, body, author_id, parent_id) on public.comments to authenticated;

create or replace function public.comments_parent_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare ppost bigint; pparent bigint;
begin
  if new.parent_id is null then return new; end if;
  select post_id, parent_id into ppost, pparent from public.comments where id = new.parent_id and deleted_at is null;
  if not found or ppost is distinct from new.post_id then raise exception 'BAD_PARENT'; end if;
  if pparent is not null then new.parent_id := pparent; end if;   -- 답글의 답글은 원래 댓글 아래로(한 단계만)
  return new;
end $$;
drop trigger if exists comments_parent_bi on public.comments;
create trigger comments_parent_bi before insert on public.comments for each row execute function public.comments_parent_check();

-- ------------------------------------------------------------ 2) 공감
alter table public.posts add column if not exists like_count integer not null default 0;
alter table public.comments add column if not exists like_count integer not null default 0;

create table if not exists public.reactions (
  target_type text not null check (target_type in ('post', 'comment')),
  target_id bigint not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (target_type, target_id, user_id)
);
create index if not exists reactions_user on public.reactions (user_id, created_at desc);
alter table public.reactions enable row level security;
revoke all on public.reactions from anon, authenticated;
grant select on public.reactions to authenticated;
drop policy if exists reactions_own on public.reactions;
create policy reactions_own on public.reactions for select to authenticated using (user_id = auth.uid());   -- 내가 누른 것만 보인다(누가 눌렀는지는 공개하지 않음)

create or replace function public.toggle_reaction(p_type text, p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); owner uuid; liked boolean; n integer;
begin
  if me is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_type = 'post' then select author_id into owner from public.posts where id = p_id and deleted_at is null;
  elsif p_type = 'comment' then select author_id into owner from public.comments where id = p_id and deleted_at is null;
  else raise exception 'BAD_TARGET'; end if;
  if not found then raise exception 'NOT_FOUND'; end if;
  if owner = me then raise exception 'SELF_REACTION'; end if;
  if exists (select 1 from public.suspensions s where s.user_id = me and (s.until is null or s.until > now())) then raise exception 'SUSPENDED'; end if;
  perform pg_advisory_xact_lock(hashtext('react:' || me::text));
  if (select count(*) from public.reactions where user_id = me and created_at > now() - interval '1 day') >= 300 then raise exception 'DAILY_LIMIT'; end if;
  delete from public.reactions where target_type = p_type and target_id = p_id and user_id = me;
  if found then liked := false;
  else insert into public.reactions (target_type, target_id, user_id) values (p_type, p_id, me); liked := true;
  end if;
  select count(*) into n from public.reactions where target_type = p_type and target_id = p_id;
  perform set_config('app.sys', '1', true);   -- 글 수정일(updated_at)·'수정됨' 표시가 바뀌지 않게
  if p_type = 'post' then update public.posts set like_count = n where id = p_id;
  else update public.comments set like_count = n where id = p_id; end if;
  perform set_config('app.sys', '', true);
  return jsonb_build_object('liked', liked, 'count', n);
end $$;
revoke all on function public.toggle_reaction(text, bigint) from public, anon;
grant execute on function public.toggle_reaction(text, bigint) to authenticated;

-- ------------------------------------------------------------ 3) 알림: 내 글에 달린 댓글 + 내 댓글에 달린 답글
create or replace function public.my_notifications(p_since timestamptz default now() - interval '30 days', p_limit integer default 30)
returns table (comment_id bigint, post_id bigint, post_title text, board text, kind text, nick text, snippet text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, p.id, p.title, p.board,
         case when par.author_id = auth.uid() and c.parent_id is not null then 'reply' else 'comment' end,
         coalesce(c.author_nick, pr.nickname, '탈퇴한 회원'), left(regexp_replace(c.body, '\s+', ' ', 'g'), 80), c.created_at
    from public.comments c
    join public.posts p on p.id = c.post_id and p.deleted_at is null
    left join public.comments par on par.id = c.parent_id
    left join public.profiles pr on pr.id = c.author_id
   where auth.uid() is not null and c.deleted_at is null
     and c.author_id is distinct from auth.uid()
     and c.created_at > greatest(coalesce(p_since, now() - interval '30 days'), now() - interval '90 days')
     and (p.author_id = auth.uid() or par.author_id = auth.uid())
   order by c.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;
revoke all on function public.my_notifications(timestamptz, integer) from public, anon;
grant execute on function public.my_notifications(timestamptz, integer) to authenticated;

-- ------------------------------------------------------------ 백업에 공감 표 포함(backup.sql 과 같은 함수, 담는 표만 추가)
create or replace function public.admin_backup() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := jsonb_build_object('format', 'safeplum-board-backup', 'version', 1, 'exported_at', now());
  t text;
  rows jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;
  foreach t in array array['posts', 'comments', 'reports', 'suspensions', 'admin_log', 'visit_days', 'utm_hits', 'page_hits', 'reactions'] loop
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

-- ------------------------------------------------------------ 확인 (모두 true)
select
  (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'comments' and column_name = 'parent_id') as reply_on,
  (select count(*) = 2 from information_schema.columns where table_schema = 'public' and table_name in ('posts', 'comments') and column_name = 'like_count') as like_cols,
  (select to_regclass('public.reactions') is not null) as reactions_on,
  (select count(*) = 1 from pg_proc where proname = 'toggle_reaction') as toggle_on,
  (select count(*) = 1 from pg_proc where proname = 'my_notifications') as noti_on,
  (select count(*) = 1 from pg_trigger where tgname = 'comments_parent_bi') as parent_trigger_on;
