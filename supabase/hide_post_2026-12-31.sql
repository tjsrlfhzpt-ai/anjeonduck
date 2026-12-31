-- 게시글 숨기기(2026-12-31): 숨긴 글은 운영자와 작성자만 볼 수 있다. 여러 번 실행해도 안전.
-- 화면이 아니라 읽기 정책(RLS)에서 막는다 → 글 주소, 공개 API, 검색엔진용 정적 페이지(빌드) 모두에 적용된다.
-- 되돌리기: update public.posts set hidden_at = null; 만으로 모든 글이 다시 보인다.

alter table public.posts add column if not exists hidden_at timestamptz;
create index if not exists posts_hidden_idx on public.posts (hidden_at) where hidden_at is not null;

create or replace function public.post_visible(p_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.posts where id = p_id and (hidden_at is null or author_id = auth.uid() or public.is_admin()));
$$;
revoke all on function public.post_visible(bigint) from public;
grant execute on function public.post_visible(bigint) to anon, authenticated;

drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select
  using ((deleted_at is null and (hidden_at is null or author_id = auth.uid())) or public.is_admin());

-- 숨긴 글의 댓글도 함께 가린다(댓글을 쓴 본인·글 작성자·운영자만)
drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments for select
  using ((deleted_at is null and (author_id = auth.uid() or public.post_visible(post_id))) or public.is_admin());

create or replace function public.admin_set_hidden(p_id bigint, p_on boolean, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  perform public.admin_only();
  perform set_config('app.sys', '1', true);
  update public.posts set hidden_at = case when coalesce(p_on, false) then coalesce(hidden_at, now()) else null end
   where id = p_id and deleted_at is null returning title into t;
  perform set_config('app.sys', '', true);
  if t is null then raise exception 'NOT_FOUND'; end if;
  perform public.admin_note(case when p_on then '글 숨기기' else '글 숨김 해제' end, 'post #' || p_id, left(t, 80) || case when coalesce(btrim(p_reason), '') <> '' then ' — ' || btrim(p_reason) else '' end);
end $$;
revoke all on function public.admin_set_hidden(bigint, boolean, text) from public, anon;
grant execute on function public.admin_set_hidden(bigint, boolean, text) to authenticated;

-- 숨긴 글에는 다른 회원이 댓글·공감을 남기거나 알림으로 제목을 볼 수 없다(기존 함수에 조건만 추가)
CREATE OR REPLACE FUNCTION public.comments_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  new.author_id := auth.uid(); new.created_at := now(); new.deleted_at := null; new.deleted_by := null;
  if not exists (select 1 from public.posts where id = new.post_id and deleted_at is null) or not public.post_visible(new.post_id) then raise exception 'POST_NOT_FOUND'; end if;
  if not public.is_admin() then
    if exists (select 1 from public.comments where author_id = auth.uid() and created_at > now() - interval '10 seconds') then
      raise exception 'RATE_LIMIT';
    end if;
    if (select count(*) from public.comments where author_id = auth.uid() and created_at > now() - interval '1 day') >= 100 then
      raise exception 'DAILY_LIMIT';
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.toggle_reaction(p_type text, p_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); owner uuid; liked boolean; n integer;
begin
  if me is null then raise exception 'LOGIN_REQUIRED'; end if;
  if not exists (select 1 from public.member_verify v where v.user_id = me) and not public.is_admin() then raise exception 'VERIFY_REQUIRED'; end if;
  if p_type = 'post' then select author_id into owner from public.posts where id = p_id and deleted_at is null;
  elsif p_type = 'comment' then select author_id into owner from public.comments where id = p_id and deleted_at is null;
  else raise exception 'BAD_TARGET'; end if;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.post_visible(case when p_type = 'post' then p_id else (select c.post_id from public.comments c where c.id = p_id) end) then raise exception 'NOT_FOUND'; end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.my_notifications(p_since timestamp with time zone DEFAULT (now() - '30 days'::interval), p_limit integer DEFAULT 30)
 RETURNS TABLE(comment_id bigint, post_id bigint, post_title text, board text, kind text, nick text, snippet text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.id, p.id, p.title, p.board,
         case when c.parent_id is not null and (c.reply_to_user = auth.uid() or par.author_id = auth.uid()) then 'reply' else 'comment' end,
         coalesce(c.author_nick, pr.nickname, '탈퇴한 회원'), left(regexp_replace(c.body, '\s+', ' ', 'g'), 80), c.created_at
    from public.comments c
    join public.posts p on p.id = c.post_id and p.deleted_at is null and public.post_visible(p.id)
    left join public.comments par on par.id = c.parent_id
    left join public.profiles pr on pr.id = c.author_id
   where auth.uid() is not null and c.deleted_at is null
     and c.author_id is distinct from auth.uid()
     and c.created_at > greatest(coalesce(p_since, now() - interval '30 days'), now() - interval '90 days')
     and (p.author_id = auth.uid() or par.author_id = auth.uid() or c.reply_to_user = auth.uid())
   order by c.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 50);
$function$;
