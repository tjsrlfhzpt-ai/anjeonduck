-- SafePlum 채용공고 등록 간편화 (2026-12-29). 다시 실행해도 된다. 기존 글은 바뀌지 않는다.
--  · 지원 방법·급여 필수 해제(비어 있으면 연락처로 안내)
--  · 사업자등록번호·연락처는 유지: 직업안정법 제25조(법률 제21787호, 2026-12-10 시행) — 구인자를 확인할 수 없거나 연락처가 사서함 등인 구인광고 게재 금지
--  · 등록 뒤 수정으로 사업자등록번호·연락처를 지우는 것도 막는다(전에는 등록할 때만 검사). 사업자등록번호가 없던 옛 공고의 수정은 막지 않는다.
create or replace function public.job_meta_ok(m jsonb) returns boolean
language sql immutable as $$
  select char_length(btrim(coalesce(m ->> 'company', ''))) between 2 and 60
     and char_length(coalesce(m ->> 'apply', '')) <= 300
     and coalesce(m ->> 'deadline', '') ~ '^(\d{4}-\d{2}-\d{2})?$'
     and char_length(coalesce(m ->> 'region', '')) <= 40
     and char_length(coalesce(m ->> 'career', '')) <= 40
     and char_length(coalesce(m ->> 'employment', '')) <= 20;
$$;

create or replace function public.posts_job_compliance() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.board <> 'job' or public.is_admin() then return new; end if;
  if tg_op = 'UPDATE' then
    if new.meta is not distinct from old.meta or coalesce(old.meta ->> 'bizno', '') = '' then return new; end if;
  end if;
  if not public.bizno_ok(new.meta ->> 'bizno') then raise exception 'JOB_BIZNO_INVALID'; end if;
  c := btrim(coalesce(new.meta ->> 'contact', ''));
  if char_length(c) < 7 or c ~* '(사서함|p\.?\s*o\.?\s*box)' or not (c ~ '@' or c ~ '\d{2,4}-?\d{3,4}-?\d{4}') then raise exception 'JOB_CONTACT_INVALID'; end if;
  return new;
end $$;

drop trigger if exists posts_job_compliance on public.posts;
create trigger posts_job_compliance before insert or update on public.posts
  for each row execute function public.posts_job_compliance();
