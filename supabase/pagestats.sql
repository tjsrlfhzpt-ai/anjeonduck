-- 페이지별 이용 집계 (2026-11-30) — Supabase SQL Editor 에서 한 번 실행합니다. 여러 번 실행해도 됩니다.
--
-- 무엇을 세나: '어느 날, 어느 화면(주소 경로)이, 어디서 들어와(유입 사이트 이름만), 몇 번 열렸고 몇 번 인쇄됐는지'의 횟수만.
-- 세지 않는 것: 방문자를 구분하는 값(IP·계정·기기 번호·쿠키). 같은 사람이 여러 번 열면 여러 번으로 센다.
-- 브라우저(assets/ping.js)가 page_ping 을 부른다. 이 SQL 을 실행하기 전에는 요청이 조용히 실패하고 화면에는 영향이 없다.
-- 운영 화면: 게시판 → 운영 관리 → 현황 아래 '화면별 이용(최근 7일)'. 운영자(is_admin)만 읽을 수 있다.
-- 2026-11-30 추가: 양식·파일 내려받기 횟수(kind 'dl', 경로는 파일 주소). 파일별 합계만 public_file_downloads 로 누구나 읽는다
--   (자료실 '인기순' 정렬용 — 날짜·유입·방문자 정보는 내보내지 않는다).

create table if not exists public.page_hits (
  day date not null,
  kind text not null check (kind in ('view', 'print', 'dl')),
  path text not null,
  ref text not null default '',
  hits integer not null default 0,
  primary key (day, kind, path, ref)
);
alter table public.page_hits enable row level security;
-- 이미 만든 표의 종류 제한을 'dl' 포함으로 바꾼다(여러 번 실행해도 됨)
alter table public.page_hits drop constraint if exists page_hits_kind_check;
alter table public.page_hits add constraint page_hits_kind_check check (kind in ('view', 'print', 'dl'));
revoke all on public.page_hits from anon, authenticated;

-- 하루에 새로 생길 수 있는 (경로·유입) 조합 수 상한 — 주소를 바꿔 가며 표를 부풀리는 장난 방지.
-- 매번 count(*) 로 세지 않도록 날짜별 칸 수를 따로 둔다(레드팀 지적: visit_ping 의 count(*) 부하).
create table if not exists public.page_hit_days (
  day date primary key,
  combos integer not null default 0
);
alter table public.page_hit_days enable row level security;
revoke all on public.page_hit_days from anon, authenticated;

create or replace function public.page_ping(p_kind text, p_path text, p_ref text default '') returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
        n integer;
begin
  if p_kind is null or p_kind not in ('view', 'print', 'dl') then return; end if;
  p_path := coalesce(p_path, ''); p_ref := lower(coalesce(p_ref, ''));
  if p_kind = 'dl' then
    p_ref := '';
    if p_path !~ '^assets/files/' then return; end if;   -- 내려받기는 사이트 안 파일만
  end if;
  if p_path !~ '^[0-9A-Za-z_./-]{0,160}$' or p_path like '%..%' then return; end if;
  if p_ref <> '' and p_ref !~ '^[0-9a-z.-]{3,80}$' then return; end if;
  update public.page_hits set hits = hits + 1 where day = d and kind = p_kind and path = p_path and ref = p_ref;
  if found then return; end if;
  insert into public.page_hit_days (day, combos) values (d, 1)
  on conflict (day) do update set combos = public.page_hit_days.combos + 1
  returning combos into n;
  if n > 5000 then return; end if;
  insert into public.page_hits (day, kind, path, ref, hits) values (d, p_kind, p_path, p_ref, 1)
  on conflict (day, kind, path, ref) do update set hits = public.page_hits.hits + 1;
  if random() < 0.005 then
    delete from public.page_hits where day < d - 400;
    delete from public.page_hit_days where day < d - 400;
  end if;
end $$;
revoke execute on function public.page_ping(text, text, text) from public;
grant execute on function public.page_ping(text, text, text) to anon, authenticated;

-- 운영자용 요약: 최근 p_days 일(최대 90) — 많이 본 화면, 유입 사이트, 많이 인쇄한 화면, 날짜별 합계
create or replace function public.admin_page_stats(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
        f date;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  f := d - greatest(1, least(coalesce(p_days, 7), 90)) + 1;
  return jsonb_build_object(
    'from', f, 'to', d,
    'pages', coalesce((select jsonb_agg(x) from (select path, sum(hits) as n from public.page_hits where kind = 'view' and day >= f group by path order by n desc limit 30) x), '[]'::jsonb),
    'refs', coalesce((select jsonb_agg(x) from (select ref, sum(hits) as n from public.page_hits where kind = 'view' and day >= f and ref <> '' group by ref order by n desc limit 20) x), '[]'::jsonb),
    'prints', coalesce((select jsonb_agg(x) from (select path, sum(hits) as n from public.page_hits where kind = 'print' and day >= f group by path order by n desc limit 20) x), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(x order by x.day) from (select day, sum(hits) filter (where kind = 'view') as views, sum(hits) filter (where kind = 'print') as prints
                                                              from public.page_hits where day >= f group by day) x), '[]'::jsonb)
  );
end $$;
revoke execute on function public.admin_page_stats(integer) from public, anon;   -- Supabase 는 새 함수에 anon 실행 권한을 따로 주므로 함께 회수(2026-11-30 실행 때 확인)
grant execute on function public.admin_page_stats(integer) to authenticated;

-- 파일별 내려받기 합계(최근 p_days 일, 최대 365) — 자료실 '인기순'. 파일 경로와 횟수만 돌려준다.
create or replace function public.public_file_downloads(p_days integer default 90) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.n desc), '[]'::jsonb) from (
    select path, sum(hits)::integer as n from public.page_hits
    where kind = 'dl' and day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(coalesce(p_days, 90), 365)) + 1
    group by path order by n desc limit 500) x;
$$;
revoke execute on function public.public_file_downloads(integer) from public;
grant execute on function public.public_file_downloads(integer) to anon, authenticated;
