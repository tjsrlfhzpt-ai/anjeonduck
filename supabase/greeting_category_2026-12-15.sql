-- 2026-12-15 · 예전 가입 인사 글을 '가입인사' 분류로 옮기기 (커뮤니티 첫 목록 정리)
-- 실행: Supabase 대시보드 > SQL Editor 에 붙여 넣고 Run. 여러 번 실행해도 결과는 같습니다.
-- 바뀌는 것: posts.category 만. 제목·본문·작성자·작성일·수정일(updated_at)은 그대로입니다.
-- 화면(community.js)은 이 SQL을 실행하지 않아도 제목에 '가입…인사'·'가입했' 이 들어간 글은 이미 첫 목록에서 뺍니다.
-- 이 SQL은 제목만으로 구분이 안 되는 인사 글(안녕하세요·감사합니다·good 등)까지 정리합니다.
-- 되돌리기: 아래 맨 끝 주석의 update 문(원래 분류로 되돌림)을 실행합니다.

begin;
select set_config('app.sys', '1', true);   -- posts_before_update 트리거가 수정일을 바꾸지 않게(이 트랜잭션 안에서만)

-- 실행 전 확인용: 옮길 글 목록
select id, category as 원래_분류, title from public.posts
 where board = 'free' and deleted_at is null and id in (
   145,144,143,142,141,140,139,138,137,136,135,134,133,132,131,130,129,128,125,124,123,122,
   120,119,118,117,114,113,112,111,110,109,108,107,106,104,103,102,101,100,97)
 order by id;

update public.posts set category = '가입인사'
 where board = 'free' and deleted_at is null and category <> '가입인사' and id in (
   145,144,143,142,141,140,139,138,137,136,135,134,133,132,131,130,129,128,125,124,123,122,
   120,119,118,117,114,113,112,111,110,109,108,107,106,104,103,102,101,100,97);

select set_config('app.sys', '', true);
commit;

-- 되돌리기(필요할 때만): 2026-12-15 기준 원래 분류
-- begin; select set_config('app.sys','1',true);
-- update public.posts set category = '잡담' where id in (144,143,142,141,139,138,137,136,134,133,132,129,125,124,123,114,111,107,106,104,103,101,97);
-- update public.posts set category = '자료 요청' where id = 122;
-- update public.posts set category = '' where id in (145,140,135,131,130,128,120,119,118,117,113,112,110,109,108,102,100);
-- select set_config('app.sys','',true); commit;
