-- SafePlum 게시판 백업 (2026-12-20)
-- 운영 관리 → '백업' 탭의 [백업 파일 내려받기] 버튼이 부르는 함수. 운영자(is_admin)만 실행된다.
-- Supabase 무료 요금제는 백업 파일을 내려받을 수 없어서, 운영자 브라우저가 이 함수 결과를 JSON 파일로 저장한다(서버비 0).
-- 여러 번 실행해도 안전하다.
--
-- 담는 것: 회원(닉네임·역할·가입일 — 이메일 제외), 글(삭제한 글 포함), 댓글, 신고, 글쓰기 정지, 처리 기록, 날짜별 방문·유입·화면 집계
-- 빼는 것: 이메일·비밀번호(auth.users), 접속 기록(IP), 재가입 차단 목록, 방문자 번호 원본, 인증 기록
--   → 파일에 개인정보를 최소로 남기기 위함. 계정 자체는 Supabase 가 관리하므로 이 파일로 되살리는 대상이 아니다.

create or replace function public.admin_backup() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := jsonb_build_object('format', 'safeplum-board-backup', 'version', 1, 'exported_at', now());
  t text;
  rows jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;
  -- 표가 아직 없는 DB(SQL 일부만 실행)에서도 멈추지 않도록 있는 표만 담는다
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
