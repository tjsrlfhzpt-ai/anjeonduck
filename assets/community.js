/* SafePlum 게시판(커뮤니티 · Q&A) — 화면 전용.
   권한 검증은 여기서 하지 않는다: 누가 무엇을 쓸 수 있는지는 supabase/schema.sql 의 RLS·함수가 결정하고,
   이 파일은 그 결과(성공·거절)를 보여 줄 뿐이다. 사용자가 쓴 글은 반드시 텍스트로만 넣는다(innerHTML 금지). */
(function () {
  "use strict";
  var CFG = window.ST_CM || {}, root = document.getElementById("cm");
  if (!root) return;
  var PAGE = root.dataset.page, REL = CFG.root || "../", PER = 20;
  var BOARDS = { free: "자유게시판", qna: "Q&A", job: "채용공고" };   // 2026-12-20 커뮤니티 → 자유게시판(주소 b=free·데이터는 그대로)
  // 회원 채용공고 등록을 열어 둘지(config/site.json features.job_posting). 닫혀 있어도 이미 올라온 공고의 열람·수정·삭제는 된다.
  // 자료 공유(커뮤니티 분류): 업종을 제목 앞 [업종]으로 붙여 제목 검색으로 모아 본다(DB 변경 없이). '제조-'로 시작하면 제조업 전체에 묶인다.
  var SHARE_CAT = "자료 공유";
  var SHARE_INDS = ["건설", "제조-기계·금속", "제조-전기·전자·반도체", "제조-화학·고무·플라스틱", "제조-식품", "제조-기타", "조선·해양", "농림·축산·어업", "물류·운수·배달", "서비스·유통·돌봄", "폐기물·수처리", "업종 공통"];
  var SHARE_RE = /^\[([^\]]{1,20})\]\s*/;
  // 가입 인사: 커뮤니티 첫 목록을 덮지 않게 따로 모은다. 예전 글은 분류가 없어 제목으로도 찾는다(2026-12-15).
  var GREET_CAT = "가입인사";
  // 2026-12-22 분류 8 → 5(supabase/board_tidy_2026-12-22.sql). SQL 실행 전 글과 옛 주소(?c=잡담 등)도 새 분류로 모아 본다
  var CAT_ALIAS = { "현장·일상": ["현장·일상", "현장 이야기", "잡담"], "진로·자격": ["진로·자격", "자격·교육", "이직·진로"] };
  var CAT_OLD = { "현장 이야기": "현장·일상", "잡담": "현장·일상", "자격·교육": "진로·자격", "이직·진로": "진로·자격" };
  // 운영자 정리([정리] 글·묻고 답한 FAQ): 기본 목록에서 빼고 칩 하나로 모은다. 열이 없으면(SQL 실행 전) 거르지 않는다
  var DG = "digest,";
  var HD = "hidden_at,";   // 2026-12-31 숨긴 글(운영자·작성자만 조회됨 — 서버 읽기 정책 supabase/hide_post_2026-12-31.sql). 숨김 표시는 운영자에게만 보인다(운영자 결정 2026-12-31)
  var DG_NAME = { free: "운영자 정리", qna: "자주 묻는 질문" };
  function noDig(e) { return /digest/.test(String((e && e.message) || "")); }
  // 제목 규칙은 분류가 생기기 전(12/16 이전) 글에만 — 그 뒤 "산재보험 가입했는데…" 같은 실무 글이 빠지지 않게(레드팀 D-19)
  var GREET_CUT = "2026-12-15T15:00:00Z";   // 2026-12-16 00:00 KST
  var GREET_OR = "category.eq." + GREET_CAT + ",and(created_at.lt.\"" + GREET_CUT + "\",or(title.ilike.*가입*인사*,title.ilike.*가입했*,title.ilike.*가입*햇*))";
  function noGreet(q) { return q.neq("category", GREET_CAT).or("created_at.gte.\"" + GREET_CUT + "\",and(title.not.ilike.*가입*인사*,title.not.ilike.*가입했*,title.not.ilike.*가입*햇*)"); }
  // 내 글 새 댓글: 마지막으로 본 댓글 수를 이 브라우저에만 적어 두고 비교한다(서버 저장 없음)
  function seenKey() { return "st.cm.seen." + (ME ? ME.id : "-"); }   // 계정마다 따로(공용 PC — 레드팀 D-20)
  function seenGet() { try { return JSON.parse(localStorage.getItem(seenKey()) || "null"); } catch (e) { return null; } }
  function seenSet(m) { try { localStorage.setItem(seenKey(), JSON.stringify(m)); } catch (e) {} }
  var JOB_POST = CFG.jobPost !== false, JOB_PAUSED = "채용공고 등록은 현재 준비 중입니다. 준비가 끝나면 다시 열겠습니다.";
  var ERR = {
    LOGIN_REQUIRED: "로그인이 필요합니다.", SELF_REACTION: "내 글·댓글에는 공감할 수 없습니다.", BAD_PARENT: "답글을 달 댓글이 삭제되었거나 다른 글의 댓글입니다. 새로 고침 후 다시 시도하세요.", VERIFY_REQUIRED: "이메일 인증을 한 번 마친 뒤 쓸 수 있습니다.",
    "Token has expired or is invalid": "인증 코드가 맞지 않거나 시간이 지났습니다. 코드를 다시 받아 주세요.", "Signups not allowed for otp": "가입된 이메일이 아닙니다.", RATE_LIMIT: "너무 빠르게 연속으로 등록했습니다. 잠시 뒤 다시 시도하세요.",
    DAILY_LIMIT: "오늘 쓸 수 있는 횟수를 넘었습니다. 내일 다시 시도하세요.", SUSPENDED: "글쓰기가 정지된 계정입니다. 마이페이지에서 기간과 사유를 확인할 수 있습니다.", ADMIN_ONLY: "운영자만 쓸 수 있는 기능입니다.",
    CANNOT_SUSPEND_ADMIN: "운영자 계정과 자기 자신은 정지할 수 없습니다.", REASON_REQUIRED: "사유를 2자 이상 적어 주세요.", BAD_DAYS: "기간은 1~3650일 사이로 정하세요.", USER_NOT_FOUND: "회원을 찾을 수 없습니다.", "Database error saving new user": "가입을 처리하지 못했습니다. 이용이 제한된 이메일일 수 있습니다. 문의 창구로 알려 주세요.", SIGNUP_BLOCKED: "이용이 제한된 이메일입니다. 문의 창구로 알려 주세요.",
    "Could not find the function": "아직 준비 중인 기능입니다. 잠시 뒤 다시 시도하세요.", NOT_FOUND: "대상을 찾을 수 없습니다. 이미 처리되었을 수 있습니다.",
    NOT_ALLOWED: "권한이 없거나 이미 삭제된 글입니다.",
    POST_NOT_FOUND: "삭제되었거나 없는 글입니다.", NICKNAME_INVALID: "닉네임은 한글·영문·숫자·밑줄 2~12자이며 운영자를 연상시키는 이름은 쓸 수 없습니다.",
    NICKNAME_TAKEN: "이미 쓰고 있는 닉네임입니다.", NICKNAME_COOLDOWN: "닉네임은 7일에 한 번만 바꿀 수 있습니다.",
    JOB_PAUSED: JOB_PAUSED,
    JOB_META_INVALID: "회사명(2~60자)을 적고, 마감일은 날짜로 고르거나 비워 두세요.", IMAGES_INVALID: "사진은 3장까지, 이 화면에서 올린 사진만 붙일 수 있습니다.", JOB_DAILY_LIMIT: "채용공고는 하루 5건까지 등록할 수 있습니다.", JOB_BIZNO_INVALID: "사업자등록번호 10자리를 확인해 주세요. 한 번 적으면 다음 공고부터 자동으로 채워집니다.", JOB_CONTACT_INVALID: "연락처를 전화번호나 이메일로 적어 주세요. 사서함 주소는 쓸 수 없습니다.", JOB_PAY_LOW: "적은 시급이 최저임금보다 낮습니다. 최저임금에 못 미치는 구인정보는 올릴 수 없습니다.",
    "Invalid login credentials": "이메일 또는 비밀번호가 맞지 않습니다.", "Email not confirmed": "이메일 인증이 끝나지 않았습니다. 받은 메일의 인증 링크를 눌러 주세요.",
    "email rate limit": "인증 메일 발송이 잠시 막혔습니다. 10분쯤 뒤 다시 눌러 주세요.",
    "over_email_send_rate_limit": "인증 메일 발송이 잠시 막혔습니다. 10분쯤 뒤 다시 눌러 주세요.",
    "aborted": "서버 응답이 15초 넘게 없어 멈췄습니다. 회사망·와이파이 연결을 확인하고 새로 고침해 주세요.", "AbortError": "서버 응답이 15초 넘게 없어 멈췄습니다. 회사망·와이파이 연결을 확인하고 새로 고침해 주세요.", 
    "rate limit": "요청이 몰려 잠시 막혔습니다. 몇 분 뒤 다시 시도해 주세요.", "posts_title_check": "제목은 2~80자로 적어 주세요.",
    "posts_body_check": "본문은 5~5,000자로 적어 주세요.", "comments_body_check": "댓글은 1~2,000자로 적어 주세요.",
    "Failed to fetch": "게시판 서버에 연결하지 못했습니다. 회사망에서 막혀 있을 수 있으니 휴대전화 데이터 등 다른 망에서 다시 열어 보세요.", "JWT expired": "로그인이 만료되었습니다. 다시 로그인해 주세요.",
    "should be at least": "비밀번호는 8자 이상으로 정해 주세요.", "same as the old": "이전과 다른 비밀번호를 적어 주세요."
  };
  function msg(e) {
    var m = String((e && (e.message || e.error_description)) || e || "") + (e && e.code ? " " + e.code : "");
    var ks = Object.keys(ERR).sort(function (a, b) { return b.length - a.length; }), lm = m.toLowerCase();
    for (var i = 0; i < ks.length; i++) if (lm.indexOf(ks[i].toLowerCase()) >= 0) return ERR[ks[i]];
    if (window.console) console.error("[게시판]", e);
    return "처리하지 못했습니다. 잠시 뒤 다시 시도하세요." + (m ? " (" + m.slice(0, 80) + ")" : "");
  }

  // ---- DOM 도우미: 문자열은 항상 텍스트 노드로 들어간다
  function h(tag, attrs) {
    var el = document.createElement(tag), i, k;
    for (k in attrs || {}) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === "class") el.className = attrs[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (k === "hidden" || k === "disabled" || k === "required" || k === "checked") el[k] = !!attrs[k];
      else el.setAttribute(k, attrs[k]);
    }
    for (i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  function show() { root.textContent = ""; if (SLOWAUTH) add(root, h("p", { class: "cm-note", role: "status" }, "로그인 정보를 불러오지 못해 읽기만 할 수 있습니다. 새로 고침하면 다시 확인합니다.")); for (var i = 0; i < arguments.length; i++) add(root, arguments[i]); }
  function note(text, kind) { return h("p", { class: "cm-note" + (kind ? " cm-" + kind : ""), role: kind === "err" ? "alert" : "status" }, text); }
  function loading() { show(h("p", { class: "cm-load", role: "status" }, "불러오는 중…")); }
  function qs(k) { return new URLSearchParams(location.search).get(k) || ""; }
  function url(page, params) {
    var p = new URLSearchParams(); for (var k in params || {}) if (params[k]) p.set(k, params[k]);
    var s = p.toString(); return REL + "board/" + (page ? page + "/" : "") + (s ? "?" + s : "");
  }
  function when(iso, full) {
    var d = new Date(iso), now = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    if (isNaN(d)) return "";
    var hm = p(d.getHours()) + ":" + p(d.getMinutes()), ymd = d.getFullYear() + "." + p(d.getMonth() + 1) + "." + p(d.getDate());
    if (full) return ymd + " " + hm;
    return d.toDateString() === now.toDateString() ? hm : (d.getFullYear() === now.getFullYear() ? ymd.slice(5) : ymd);
  }
  // 쓸 당시 닉네임 컬럼(supabase/nick_snapshot.sql). 아직 DB에 없으면 한 번 실패 후 빼고 다시 불러온다.
  var NICKCOL = "author_nick,";
  // 2026-12-20 대화 기능(supabase/community_2026-12-20.sql): 답글(parent_id)·공감(like_count). DB에 아직 없으면 한 번 실패 후 빼고 다시 불러온다.
  var CX = "parent_id,like_count,", PX = "like_count,";
  function noCols(e) { return /parent_id|like_count/.test(String((e && e.message) || "")); }
  // 2026-12-22(supabase/community_2026-12-22.sql): 질문자 본인 댓글을 뺀 답변 수. 없으면 댓글 수로 판단한다
  var AX = "answer_count,";
  function noAns(e) { return /answer_count/.test(String((e && e.message) || "")); }
  // 알림 읽음 표시: 계정별로 '마지막으로 모두 읽은 때'와 '글별로 마지막으로 본 때'를 이 브라우저에만 둔다(서버 저장 없음)
  function notiKey() { return "sp_noti:" + (ME ? ME.id : ""); }
  function notiGet() { try { return JSON.parse(localStorage.getItem(notiKey()) || "null") || { all: "", post: {} }; } catch (e) { return { all: "", post: {} }; } }
  function notiSet(v) { try { var ks = Object.keys(v.post || {}); if (ks.length > 200) ks.sort(function (a, b) { return v.post[a] < v.post[b] ? -1 : 1; }).slice(0, ks.length - 200).forEach(function (k) { delete v.post[k]; }); localStorage.setItem(notiKey(), JSON.stringify(v)); } catch (e) {} }
  // 공감 버튼: 누가 눌렀는지는 공개하지 않고 수만 보인다. 내 글·댓글에는 누를 수 없다
  function likeBtn(type, id, count, liked, own) {
    var n = +count || 0;
    if (own) return n ? h("span", { class: "cm-like is-own" }, "공감 " + n) : null;   // 내 글·댓글: 버튼 없이 수만
    var b = h("button", { type: "button", class: "cm-like" + (type === "post" ? " cm-like-big" : ""), "aria-pressed": String(!!liked) });
    function paint() { b.textContent = "공감" + (n ? " " + n : ""); }
    paint();
    b.setLiked = function (v) { b.setAttribute("aria-pressed", String(!!v)); paint(); };
    b.addEventListener("click", function () {
      if (!ME) {
        var old = b.parentNode && b.parentNode.querySelector(".cm-like-tip"); if (old) old.remove();
        var tip = h("span", { class: "cm-like-tip", role: "status" }, "로그인 후 공감할 수 있습니다 · ", h("a", { href: url("account", { next: location.pathname + location.search }) }, "로그인"));
        b.insertAdjacentElement("afterend", tip); setTimeout(function () { tip.remove(); }, 4000); return;
      }
      b.disabled = true;
      sb.rpc("toggle_reaction", { p_type: type, p_id: id }).then(function (r) {
        b.disabled = false;
        if (r.error) {
          if (/VERIFY_REQUIRED/.test(String(r.error.message || ""))) { var o = b.parentNode && b.parentNode.querySelector(".cm-like-tip"); if (o) o.remove(); var t2 = h("span", { class: "cm-like-tip", role: "status" }, "공감은 이메일 인증 후 누를 수 있습니다 · ", h("a", { href: url("account") }, "인증하기")); b.insertAdjacentElement("afterend", t2); setTimeout(function () { t2.remove(); }, 6000); return; }
          return window.alert(msg(r.error));
        }
        n = r.data.count; b.setAttribute("aria-pressed", String(!!r.data.liked)); paint();
      }, function (e) { b.disabled = false; window.alert(msg(e)); });
    });
    return b;
  }
  // '⋯' 메뉴: 신고·삭제·수정처럼 자주 안 쓰는 동작을 한곳에. 바깥을 누르면 닫힘
  function moreMenu(items) {
    items = items.filter(Boolean); if (!items.length) return null;
    var d = h("details", { class: "cm-mm" }, h("summary", { "aria-label": "더보기" }, "⋯"), h("div", { class: "cm-mm-p" }, items));
    d.addEventListener("toggle", function () {
      if (!d.open) return;
      var sm = d.querySelector("summary");
      function close(focus) { d.open = false; document.removeEventListener("click", off, true); document.removeEventListener("keydown", key, true); if (focus) sm.focus(); }
      function off(ev) { if (!d.contains(ev.target)) close(false); }
      function key(ev) { if (ev.key === "Escape") { ev.preventDefault(); close(true); } }
      setTimeout(function () { document.addEventListener("click", off, true); }, 0);
      document.addEventListener("keydown", key, true);
      var first = d.querySelector(".cm-mm-p button, .cm-mm-p a"); if (first) setTimeout(function () { first.focus(); }, 0);
    });
    return d;
  }
  function nick(row) {
    // 글·댓글은 쓸 당시 닉네임(author_nick)을 보여 준다. 탈퇴해 작성자 정보가 없으면 '탈퇴한 회원'.
    if (!row || !row.author) return "탈퇴한 회원";
    return row.author_nick || row.author.nickname || "탈퇴한 회원";
  }
  // 본문: 줄바꿈은 CSS(pre-wrap), https 주소만 링크로 만든다
  function rich(text) {
    var out = [], re = /https?:\/\/[^\s<>"']+/g, last = 0, m;
    while ((m = re.exec(text))) {
      var u = m[0].replace(/[.,)\]]+$/, "");
      out.push(text.slice(last, m.index), h("a", { href: u, target: "_blank", rel: "nofollow ugc noopener" }, u));
      last = m.index + u.length; re.lastIndex = last;
    }
    out.push(text.slice(last));
    return out;
  }
  function draft(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || "null");
      if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { /* 저장소를 못 써도 글쓰기는 된다 */ }
    return null;
  }

  // ---- 설정 전(운영자가 아직 Supabase를 연결하지 않음)
  if (!CFG.url || !CFG.key || !window.supabase) {
    show(h("div", { class: "empty" }, h("p", { class: "cm-empty-t" }, "게시판을 준비하고 있습니다"),
      h("p", null, "회원가입과 글쓰기 기능은 개설 준비가 끝나는 대로 열립니다."),
      h("p", { class: "btns" }, h("a", { class: "btn btn-ghost", href: REL + "board/rules/" }, "이용수칙 미리 보기"))));
    return;
  }
  // 인증 메일의 링크로 들어왔는지는 주소의 # 뒤에 적혀 있다. 클라이언트가 읽고 지우기 전에 먼저 봐 둔다.
  var HASH = location.hash || "";
  var ARRIVE = /type=signup/.test(HASH) ? "signup" : /type=magiclink/.test(HASH) ? "magiclink" : /error_code=|error=/.test(HASH) ? "error" : "";
  // 가입은 바로 되고 글쓰기 전에 한 번 인증하는 방식(config/site.json features.verify_on_write + supabase/verify_on_write.sql)
  var LATER = !!CFG.verifyLater;
  // 2026-11-27: 회사 방화벽·불안정한 망에서 응답 없는 요청이 '불러오는 중…'에 영원히 머물던 것 — 데이터 요청에 15초 제한을 건다(로그인 갱신·파일 올리기는 제외)
  function fetchT(input, init) {
    var u = String((input && input.url) || input || "");
    if (!window.AbortController || /\/auth\/v1\/|\/storage\/v1\//.test(u) || (init && init.signal)) return fetch(input, init);
    var ac = new AbortController(), t = setTimeout(function () { ac.abort(); }, 15000);
    init = Object.assign({}, init || {}, { signal: ac.signal });
    return fetch(input, init).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  var sb = window.supabase.createClient(CFG.url, CFG.key, { global: { fetch: fetchT } }), ME = null, RECOVERY = false, SLOWAUTH = false;

  function loadMe() {
    // 토큰 갱신이 멈추면(회사망 등) 화면 전체가 '불러오는 중'에 갇힌다 → 10초 뒤 로그인 없이 읽기로 연다
    var slow = new Promise(function (res) { setTimeout(function () { res({ data: { session: null }, slow: true }); }, 10000); });
    return Promise.race([sb.auth.getSession(), slow]).then(function (r) {
      if (r.slow) { ME = null; SLOWAUTH = true; return null; }
      var s = r.data && r.data.session;
      if (!s) { ME = null; try { localStorage.removeItem("safetake.adm"); } catch (e) {} return null; }
      return sb.from("profiles").select("id,nickname,role,nickname_changed_at").eq("id", s.user.id).maybeSingle().then(function (p) {
        ME = { id: s.user.id, email: s.user.email, nickname: (p.data && p.data.nickname) || "회원", role: (p.data && p.data.role) || "member" };
        // 헤더(모든 화면)에 '운영 관리' 링크를 보여 주기 위한 표시일 뿐이다. 실제 권한은 서버가 확인한다.
        try { if (ME.role === "admin") localStorage.setItem("safetake.adm", ME.id); else localStorage.removeItem("safetake.adm"); } catch (e) {}
        return loadVerified();
      });
    });
  }
  // 인증 여부는 화면 안내용이다. 실제로 글을 받을지는 서버(guard_verified 트리거)가 정한다.
  // member_verify 표가 아직 없으면(SQL 실행 전) null → 안내 없이 예전처럼 둔다.
  function loadVerified() {
    if (!ME) return Promise.resolve(ME);
    if (ME.role === "admin") { ME.verified = true; return Promise.resolve(ME); }
    return sb.from("member_verify").select("verified_at").eq("user_id", ME.id).maybeSingle().then(function (r) {
      ME.verified = r.error ? null : !!r.data;
      // 메일의 인증 링크를 눌러 들어온 경우: 이 세션으로 바로 인증 기록을 남긴다
      if (ME.verified === false && ARRIVE === "magiclink") {
        ARRIVE = "";
        return sb.rpc("mark_verified").then(function (x) { if (!x.error) ME.verified = true; return ME; }, function () { return ME; });
      }
      return ME;
    }, function () { ME.verified = null; return ME; });
  }
  function needVerify(e) { return ME && ME.role !== "admin" && /VERIFY_REQUIRED/.test(String((e && e.message) || "")); }
  // 글을 처음 쓰기 전 1회 이메일 인증 상자(댓글·가입 인사는 서버가 요구할 때만). done() 은 인증이 끝난 뒤 다시 그릴 함수.
  function verifyBox(done, compact) {
    var out = h("p", { class: "cm-note", role: "status", hidden: true });
    var code = h("input", { type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "10", pattern: "[0-9]{6,10}", placeholder: "메일로 받은 숫자 코드", "aria-label": "인증 코드" });
    var bSend = h("button", { type: "button", class: "btn" + (compact ? " btn-sm" : "") }, "인증 코드 받기");
    var bOk = h("button", { type: "submit", class: "btn" + (compact ? " btn-sm" : "") }, "인증 완료");
    var step2 = h("form", { class: "cm-verify-2", hidden: true, onsubmit: function (ev) {
      ev.preventDefault();
      var v = code.value.replace(/\D/g, "");
      if (v.length < 6) { out.textContent = "메일에 적힌 숫자 코드를 그대로 넣어 주세요."; out.className = "cm-note cm-err"; out.hidden = false; return; }
      busy(bOk, true, "확인 중…"); out.hidden = true;
      sb.auth.verifyOtp({ email: ME.email, token: v, type: "email" }).then(function (r) {
        if (r.error) throw r.error;
        return sb.rpc("mark_verified");
      }).then(function (r) {
        if (r && r.error) throw r.error;
        ME.verified = true; done();
      }).catch(function (e) { busy(bOk, false, "인증 완료"); out.textContent = msg(e); out.className = "cm-note cm-err"; out.hidden = false; });
    } }, h("div", { class: "cm-verify-row" }, code, bOk));
    bSend.addEventListener("click", function () {
      busy(bSend, true, "보내는 중…"); out.hidden = true;
      sb.auth.signInWithOtp({ email: ME.email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname + location.search } }).then(function (r) {
        if (r.error) throw r.error;
        busy(bSend, false, "코드 다시 받기");
        out.textContent = ME.email + " 로 보냈습니다. 메일이 안 보이면 스팸함을 확인하세요(다시 받기는 1분 뒤).";
        out.className = "cm-note cm-ok"; out.hidden = false; step2.hidden = false; code.focus();
      }).catch(function (e) { busy(bSend, false, "인증 코드 받기"); out.textContent = msg(e); out.className = "cm-note cm-err"; out.hidden = false; });
    });
    return h("div", { class: "cm-verify" + (compact ? " cm-verify-s" : "") },
      h("p", null, h("b", null, "등록 전에 이메일 인증 한 번")),
      h("p", { class: "hint" }, "가입한 메일로 받은 숫자 코드를 넣으면 바로 등록됩니다. 처음 한 번만 합니다."),
      h("p", { class: "btns" }, bSend), step2, out);
  }
  // 2026-12-20 디자인 검토: 탭은 밑줄형, 회원 줄(닉네임·마이페이지·로그아웃·새 알림)은 사이트 헤더(마이페이지·로그아웃·알림 종)와 겹쳐 뺌
  function tabs(cur) {
    return h("div", { class: "cm-top" },
      h("nav", { class: "cm-tabs2", "aria-label": "게시판" }, Object.keys(BOARDS).map(function (b) { return h("a", { class: "cm-tab2", href: url("", { b: b }), "aria-current": b === cur ? "page" : null }, BOARDS[b]); })),
      h("p", { class: "cm-top-r" }, ME && ME.role === "admin" ? h("a", { href: url("admin") }, "운영 관리") : null, h("a", { href: url("rules") }, "이용수칙")));
  }
  function setHead(title) {   // 정적 머리말(게시판/글 보기 …) 대신 지금 보는 게시판 이름. 설명 문장은 쓰지 않음
    var ph = document.querySelector(".phead h1"); if (ph) ph.textContent = title;
    var cr = document.querySelector(".phead .crumbs"), last = cr && cr.lastChild;   // 경로 마지막 칸(글자)도 같은 이름으로
    if (last && last.nodeType === 3 && last.textContent.trim()) last.textContent = title;
  }
  // 채용공고 마감 상태: 마감일이 없으면 상시, 지났으면 마감
  // 사업자등록번호: 숫자 10자리 + 국세청 검증번호 계산식
  function bizFmt(v) { var d = String(v || "").replace(/\D/g, ""); return d.length === 10 ? d.slice(0, 3) + "-" + d.slice(3, 5) + "-" + d.slice(5) : String(v || "").trim(); }
  function bizOk(v) { var d = String(v || "").replace(/\D/g, ""); if (!/^\d{10}$/.test(d)) return false; var w = [1, 3, 7, 1, 3, 7, 1, 3, 5], sum = 0; for (var i = 0; i < 9; i++) sum += +d[i] * w[i]; sum += Math.floor(+d[8] * 5 / 10); return (10 - sum % 10) % 10 === +d[9]; }
  // 최저임금(고용노동부 고시): 2026년 시간급 10,320원, 2027년 10,700원
  function minWage() { return new Date() >= new Date("2027-01-01T00:00:00+09:00") ? 10700 : 10320; }
  // '시급 9,000원'·'시급 1만원'처럼 시급으로 적은 금액만 최저임금과 비교한다(월급·연봉은 근로시간을 몰라 비교하지 않음)
  function payLow(v) { var m = /(?:시급|시간급|시간당)\s*[:：]?\s*(\d[\d,]*(?:\.\d+)?)\s*(만)?/.exec(String(v || "")); if (!m) return false; var n = parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 10000 : 1); return n >= 1000 && n < minWage(); }
  function jobState(m) {
    var d = m && /^\d{4}-\d{2}-\d{2}$/.test(m.deadline || "") ? m.deadline : "";
    if (!d) return { cls: "cm-st-ans", text: "상시", closed: false };
    var n = Math.round((Date.parse(d + "T00:00:00") - new Date(new Date().toDateString()).getTime()) / 864e5);
    if (n < 0) return { cls: "cm-st-wait", text: "마감", closed: true };
    return { cls: n <= 3 ? "cm-st-hot" : "cm-st-ok", text: n === 0 ? "오늘 마감" : "D-" + n, closed: false };
  }
  // 채용공고 화면에서는 상단 메뉴의 '채용'을 현재 위치로 표시한다(페이지는 게시판과 같은 파일을 쓴다)
  var NAV_JOB = false;
  document.addEventListener("DOMContentLoaded", function () { navJob(NAV_JOB); });  // 하단 메뉴는 이 스크립트보다 뒤에 있다
  function navJob(on) {
    NAV_JOB = on;
    [".gnb-item > a", ".dock a"].forEach(function (sel) {
      Array.prototype.forEach.call(document.querySelectorAll(sel), function (a) {
        var href = a.getAttribute("href") || "", isJob = /board\/(index\.html)?\?b=job$/.test(href), isBoard = /board\/(index\.html)?$/.test(href);
        if (isJob) { if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
        if (isBoard) { if (on) a.removeAttribute("aria-current"); else a.setAttribute("aria-current", "page"); }
      });
    });
  }
  function chatBox() {
    var c = CFG.chat; if (!c || !/^https:\/\/open\.kakao\.com\//.test(c.url || "")) return null;
    return h("a", { class: "cm-chat", href: c.url, target: "_blank", rel: "noopener" }, h("span", { class: "cm-chat-t" }, c.title || "오픈채팅방"), h("span", { class: "cm-chat-d" }, c.desc || ""), h("span", { class: "cm-chat-go" }, "카카오톡으로 참여 ↗"), c.qr ? h("span", { class: "cm-chat-qr" }, h("img", { src: (CFG.root || "") + c.qr, alt: "오픈채팅방 참여 QR 코드", width: "104", height: "104", loading: "lazy" }), h("span", {}, "휴대폰 카메라로 찍으면 바로 참여")) : null);
  }
  // ---- 사진 첨부: 브라우저에서 JPEG로 줄여(긴 변 1600px, 1MB 이하) 자기 폴더에 올린다. 다시 인코딩하므로 촬영 위치 등 EXIF 정보는 빠진다.
  var IMG_BUCKET = "post-images", IMG_MAX = 3, IMG_RE = /^[0-9a-f-]{36}\/[0-9a-z]{6,40}\.jpg$/;
  function imgUrl(path) { return CFG.url.replace(/\/+$/, "") + "/storage/v1/object/public/" + IMG_BUCKET + "/" + path; }
  function imgList(m) { return (m && Array.isArray(m.images) ? m.images : []).filter(function (x) { return typeof x === "string" && IMG_RE.test(x); }).slice(0, IMG_MAX); }
  function shrink(file) {
    return new Promise(function (ok, no) {
      if (!/^image\//.test(file.type || "")) return no(new Error("IMG_TYPE"));
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        URL.revokeObjectURL(u);
        var side = 1600, q = 0.85, tries = 0;
        (function go() {
          var k = Math.min(1, side / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
          var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
          c.toBlob(function (b) {
            if (!b) return no(new Error("IMG_TYPE"));
            if (b.size <= 1000000 || tries >= 5) return b.size <= 1000000 ? ok(b) : no(new Error("IMG_BIG"));
            tries++; q = Math.max(0.6, q - 0.1); side = Math.round(side * 0.8); go();
          }, "image/jpeg", q);
        })();
      };
      im.onerror = function () { URL.revokeObjectURL(u); no(new Error("IMG_TYPE")); };
      im.src = u;
    });
  }
  // 2026-12-06 탈퇴 직전: 남아 있는 내 글에 붙지 않은 사진(올리다 만 것·지운 글의 사진)은 지운다. 남는 글의 사진은 글과 함께 둔다.
  // Supabase 는 SQL 로 저장소 파일을 지우지 못하게 막아 두어, 본인 권한으로 화면에서 지운다. 실패해도 탈퇴는 진행한다.
  function cleanMyPhotos() {
    if (!ME || !ME.id) return Promise.resolve();
    var st = sb.storage.from(IMG_BUCKET);
    return Promise.all([st.list(ME.id, { limit: 1000 }), sb.from("posts").select("meta").eq("author_id", ME.id).is("deleted_at", null).limit(1000)]).then(function (r) {
      if (r[0].error || r[1].error) return null;
      var used = {};
      (r[1].data || []).forEach(function (p) { ((p.meta && p.meta.images) || []).forEach(function (x) { used[x] = 1; }); });
      var del = (r[0].data || []).filter(function (f) { return f && f.name && f.id; }).map(function (f) { return ME.id + "/" + f.name; }).filter(function (x) { return !used[x]; });
      return del.length ? st.remove(del) : null;
    }).catch(function () { return null; });
  }

  function upload(file) {
    return shrink(file).then(function (blob) {
      var path = ME.id + "/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + ".jpg";
      return sb.storage.from(IMG_BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false }).then(function (r) {
        if (r.error) throw r.error;
        return path;
      });
    });
  }
  function imgErr(e) {
    var m = String((e && e.message) || e || "");
    if (/IMG_TYPE/.test(m)) return "사진 파일(JPG·PNG 등)만 올릴 수 있습니다.";
    if (/IMG_BIG/.test(m)) return "사진이 너무 큽니다. 더 작은 사진으로 올려 주세요.";
    if (/not found/i.test(m)) return "사진 첨부 기능을 준비하고 있습니다. 사진 없이 등록해 주세요.";
    if (/row-level security|unauthorized|jwt/i.test(m)) return ME && ME.verified === false ? "사진은 이메일 인증을 마친 회원만 붙일 수 있습니다. 사진 없이 등록해 주세요." : "사진을 올릴 권한이 없습니다. 다시 로그인해 주세요.";
    return "사진을 올리지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
  }
  function gallery(m) {
    var a = imgList(m); if (!a.length) return null;
    return h("div", { class: "cm-imgs" }, a.map(function (p, i) {
      return h("a", { href: imgUrl(p), target: "_blank", rel: "noopener" }, h("img", { src: imgUrl(p), alt: "첨부 사진 " + (i + 1), loading: "lazy" }));
    }));
  }
  // ---- 채용공고 공유 카드: 회사명·마감일이 들어간 정사각형 이미지를 브라우저에서 그려 저장한다(서버를 쓰지 않는다)
  function jobCard(post, m) {
    return new Promise(function (ok, no) {
      var W = 800, c = document.createElement("canvas"); c.width = W; c.height = W;
      var x = c.getContext("2d"), F = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
      function rr(X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
      function fit(text, max, size, min, weight) { do { x.font = weight + " " + size + "px " + F; if (x.measureText(text).width <= max) break; size -= 4; } while (size > min); return size; }
      function wrap(text, max) {   // 두 줄까지. 띄어쓰기에서 먼저 나누고, 안 되면 글자 단위로 나눈다
        if (x.measureText(text).width <= max) return [text];
        var cut = -1, i;
        for (i = 1; i < text.length; i++) if (text.charAt(i) === " " && x.measureText(text.slice(0, i)).width <= max) cut = i;
        if (cut < 0) for (i = 1; i < text.length; i++) if (x.measureText(text.slice(0, i)).width <= max) cut = i;
        var a = text.slice(0, cut).trim(), b = text.slice(cut).trim();
        while (b.length > 1 && x.measureText(b).width > max) b = b.slice(0, -2) + "…";
        return [a, b];
      }
      x.fillStyle = "#EDE4F6"; x.fillRect(0, 0, W, W);
      x.fillStyle = "#5B2A86"; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = "800 40px " + F; x.fillText("SafePlum 안전·보건 채용공고", W / 2, 110);
      x.fillStyle = "#fff"; x.shadowColor = "rgba(60,20,90,.18)"; x.shadowBlur = 24; x.shadowOffsetY = 8; rr(60, 190, W - 120, 330, 28); x.fill();
      x.shadowColor = "transparent"; x.shadowBlur = 0; x.shadowOffsetY = 0;
      var co = String(m.company || post.title || "").trim().slice(0, 60), dl = /^\d{4}-\d{2}-\d{2}$/.test(m.deadline || "") ? "(~" + (+m.deadline.slice(5, 7)) + "/" + (+m.deadline.slice(8, 10)) + ")" : "(상시 채용)";
      x.fillStyle = "#111827"; var size = fit(co, W - 200, 84, 52, "800"), lines = wrap(co, W - 200);
      if (lines.length > 1) size = Math.min(size, 60); x.font = "800 " + size + "px " + F; lines = wrap(co, W - 200);
      var y0 = 330 - (lines.length - 1) * (size * 0.62);
      lines.forEach(function (t, i) { x.fillText(t, W / 2, y0 + i * size * 1.24); });
      x.font = "800 64px " + F; x.fillStyle = "#5B2A86"; x.fillText(dl, W / 2, 460);
      x.textAlign = "left"; x.fillStyle = "#3B1B5A"; x.font = "800 44px " + F;
      var tag = String(post.category || "").trim(); x.fillText(tag ? tag + " 채용" : "안전·보건 채용", 330, 610);
      x.font = "600 30px " + F; x.fillStyle = "#5B2A86"; x.fillText(String(m.region || "").slice(0, 16) || "공고 원문에서 조건 확인", 330, 668);
      x.font = "800 34px " + F; x.fillStyle = "#111827"; x.fillText("safeplum.com", 330, 730);
      var im = new Image();
      function done() { c.toBlob(function (b) { b ? ok(b) : no(new Error("CARD")); }, "image/png"); }
      im.onload = function () { x.drawImage(im, 70, 540, 230, 230); done(); };
      im.onerror = done;
      im.src = REL + "assets/img/plum/hero.webp";
    });
  }
  function busy(btn, on, label) { btn.disabled = on; if (label) btn.textContent = label; }

  // ---------------------------------------------------------------- 목록
  function pageList() {
    var b = BOARDS[qs("b")] ? qs("b") : "free", cat = qs("c"), kw = qs("q").slice(0, 40), p = Math.max(1, parseInt(qs("p"), 10) || 1), wait = b === "qna" && qs("w") === "1";
    if (b === "free" && CAT_OLD[cat]) cat = CAT_OLD[cat];
    var dig = b !== "job" && qs("d") === "1" && !!DG;   // 운영자 정리 칩
    document.title = BOARDS[b] + " · 게시판 | " + document.title.split(" | ").pop();
    setHead(BOARDS[b]);
    navJob(b === "job");
    loading();
    var job = b === "job";
    var q = sb.from("posts").select("id,board,category,title,created_at,comment_count,accepted_comment_id,notice," + (ME && ME.role === "admin" ? HD : "") + (b === "qna" ? AX : "") + (b !== "job" ? DG : "") + PX + NICKCOL + (job ? "meta," : "") + "author:profiles(nickname)", { count: "exact" }).is("deleted_at", null)
      .eq("board", b).order("notice", { ascending: false }).order("created_at", { ascending: false }).range((p - 1) * PER, p * PER - 1);
    var home = b === "free" && !cat && !kw;
    if (cat === GREET_CAT && b === "free") q = q.or(GREET_OR);
    else if (cat && b === "free" && CAT_ALIAS[cat]) q = q.in("category", CAT_ALIAS[cat]);
    else if (cat) q = q.eq("category", cat);
    if (b !== "job" && DG && !kw) q = q.eq("digest", dig);   // 검색할 때는 운영자 정리도 함께 찾는다
    else if (home && !DG) q = q.not("title", "ilike", "[정리]*");   // digest 열이 아직 없으면(SQL 실행 전) 제목으로 거른다 — 회원 글이 운영자 정리에 묻히지 않게(2026-12-23)
    if (kw) q = q.ilike("title", "%" + kw.replace(/[\\%_]/g, "\\$&") + "%");
    if (wait) q = q.eq(AX ? "answer_count" : "comment_count", 0).eq("notice", false);
    // 이번 주 인기글: 자유게시판 첫 쪽에만, 목록과 같은 모양의 행 최대 2개(공감 3 이상)
    var hot = home && !dig && p === 1 && PX ? noGreet(sb.from("posts").select("id,board,category,title,created_at,comment_count,like_count," + NICKCOL + "author:profiles(nickname)").is("deleted_at", null).eq("board", "free").eq("notice", false)
      .gte("created_at", new Date(Date.now() - 7 * 864e5).toISOString()).gte("like_count", 3)).eq(DG ? "digest" : "notice", false).order("like_count", { ascending: false }).limit(2) : Promise.resolve({ data: [] });
    // 가입 인사도 전체 목록에 다른 글과 같이 날짜순으로 모두 보인다(운영자 결정 2026-12-24)
    Promise.all([q, hot.then(function (r) { return r; }, function () { return { data: [] }; })]).then(function (res) {
      var r = res[0], hotRows = (res[1] && res[1].data) || [];
      if (r.error && NICKCOL && /author_nick/.test(String(r.error.message || ""))) { NICKCOL = ""; return pageList(); }
      if (r.error && HD && /hidden_at/.test(String(r.error.message || ""))) { HD = ""; return pageList(); }
      if (r.error && DG && noDig(r.error)) { DG = ""; return pageList(); }
      if (r.error && AX && noAns(r.error)) { AX = ""; return pageList(); }
      if (r.error && PX && noCols(r.error)) { PX = ""; CX = ""; return pageList(); }
      if (r.error && job && /meta/.test(String(r.error.message || ""))) return show(tabs(b), chatBox(), h("div", { class: "empty" }, h("p", { class: "cm-empty-t" }, "채용공고 게시판을 준비하고 있습니다")));
      if (r.error) return show(tabs(b), note(msg(r.error), "err"), h("p", { class: "btns" }, h("button", { type: "button", class: "btn btn-ghost", onclick: pageList }, "다시 시도")));
      var rows = r.data || [], total = r.count || 0, pages = Math.max(1, Math.ceil(total / PER));
      if (!rows.length && p > pages && total) { location.replace(url("", { b: b, c: cat, q: kw, w: wait ? "1" : "", d: dig ? "1" : "", p: pages > 1 ? pages : "" })); return; }
      var cats = (CFG.cats && CFG.cats[b]) || [];
      var writeHref = ME ? url("write", { b: b }) : url("account", { next: url("write", { b: b }) }), writeLabel = b === "qna" ? "질문하기" : job ? "공고 등록" : "글쓰기";
      var filter = h("div", { class: "cm-filter" },
        cats.length ? h("div", { class: "chips cm-chips" }, [h("a", { class: "chip", href: url("", { b: b, q: kw, w: wait ? "1" : "" }), "aria-current": !cat && !dig ? "true" : null }, "전체")].concat(
          cats.map(function (c) { return h("a", { class: "chip", href: url("", { b: b, c: c, q: kw, w: wait ? "1" : "" }), "aria-current": c === cat && !dig ? "true" : null }, c); }),
          DG && DG_NAME[b] ? [h("a", { class: "chip", href: url("", { b: b, d: "1" }), "aria-current": dig ? "true" : null }, DG_NAME[b])] : [])) : null,
        h("div", { class: "cm-filter-r" },
          b === "qna" ? h("label", { class: "cm-wait" }, h("input", { type: "checkbox", checked: wait, onchange: function () { location.href = url("", { b: b, c: cat, q: kw, w: this.checked ? "1" : "" }); } }), "답변 대기만") : null,
          h("form", { class: "cm-search", role: "search", onsubmit: function (ev) { ev.preventDefault(); location.href = url("", { b: b, c: cat, w: wait ? "1" : "", q: this.q.value.trim() }); } },
            h("input", { type: "search", name: "q", value: kw, placeholder: "제목 검색", "aria-label": "제목 검색", maxlength: "40" }), h("button", { type: "submit", class: "btn btn-sm btn-ghost" }, "검색")),
          job && !JOB_POST ? h("span", { class: "cm-paused" }, "공고 등록 준비 중") : h("a", { class: "btn btn-sm cm-write-b", href: writeHref }, writeLabel)));
      function row(x, hotRow) {
        var qna = x.board === "qna", c = x.notice ? "공지" : hotRow ? "인기" + (x.category ? " · " + x.category : "") : (x.category || "");
        var qs_ = qna && !x.notice ? (x.accepted_comment_id ? h("span", { class: "cm-qs cm-qs-ok" }, "채택") : !(x.answer_count != null ? x.answer_count : x.comment_count) ? h("span", { class: "cm-qs" }, "답변 대기") : null) : null;
        return h("li", { class: x.notice ? "is-notice" : hotRow ? "is-hot" : null }, h("a", { href: url("view", { id: x.id }) },
          h("span", { class: "cm-r-c" }, c),
          h("span", { class: "cm-r-t" }, x.hidden_at ? h("span", { class: "cm-qs cm-qs-hid" }, "숨김") : null, qs_, h("span", { class: "cm-r-tt" }, x.title), x.comment_count ? h("em", { class: "cm-r-n", "aria-label": (qna ? "답변 " : "댓글 ") + x.comment_count + "개" }, "[" + x.comment_count + "]") : null),
          h("span", { class: "cm-r-a" }, nick(x)),
          h("time", { class: "cm-r-d", datetime: x.created_at }, when(x.created_at)),
          h("span", { class: "cm-r-l", "aria-label": x.like_count ? "공감 " + x.like_count : null }, x.like_count ? "공감 " + (x.like_count > 999 ? "999+" : x.like_count) : "")));
      }
      var list;
      if (job) list = h("ul", { class: "cm-list" }, rows.map(function (x) {
        if (x.notice) return h("li", { class: "cm-notice" }, h("a", { href: url("view", { id: x.id }) }, h("span", { class: "cm-cat" }, "공지"), h("span", { class: "cm-t" }, x.title), h("span", { class: "cm-meta" }, h("time", { datetime: x.created_at }, when(x.created_at)))));
        var m = x.meta || {}, js = jobState(m);
        return h("li", { class: js.closed ? "cm-closed" : null }, h("a", { href: url("view", { id: x.id }) },
          h("span", { class: "cm-cat" }, x.category || "채용"),
          h("span", { class: "cm-t" }, h("b", { class: "cm-co" }, m.company || ""), " ", x.title, m.region ? h("span", { class: "cm-rg" }, " · " + m.region) : null),
          h("span", { class: "cm-st " + js.cls }, js.text), h("span", { class: "cm-meta" }, h("time", { datetime: x.created_at }, when(x.created_at)))));
      }));
      else {
        var hotIds = hotRows.map(function (x) { return x.id; });
        list = h("ul", { class: "cm-rows" }, [h("li", { class: "cm-rows-h", "aria-hidden": "true" }, h("span", null, "분류"), h("span", null, "제목"), h("span", null, "글쓴이"), h("span", null, "날짜"), h("span", null, "공감"))]
          .concat(rows.filter(function (x) { return x.notice; }).map(function (x) { return row(x); }),
            hotRows.map(function (x) { return row(x, true); }),
            rows.filter(function (x) { return !x.notice && hotIds.indexOf(x.id) < 0; }).map(function (x) { return row(x); })));
      }
      var filtered = kw || cat || wait || dig;
      var empty = !rows.length ? h("div", { class: "cm-empty" }, h("p", null, dig ? DG_NAME[b] + "에 모아 둔 글이 없습니다." : wait ? "답변 대기 중인 질문이 없습니다." : filtered ? "조건에 맞는 글이 없습니다." : b === "qna" ? "등록된 질문이 없습니다." : job ? (JOB_POST ? "회원이 올린 채용공고가 없습니다." : "등록된 채용공고가 없습니다. " + JOB_PAUSED) : "등록된 글이 없습니다."),
        filtered ? h("p", null, h("a", { href: url("", { b: b }) }, "전체 보기")) : null) : null;
      function pgUrl(n) { return url("", { b: b, c: cat, q: kw, w: wait ? "1" : "", d: dig ? "1" : "", p: n > 1 ? n : "" }); }
      var pager = null;
      if (pages > 1) {
        var s0 = Math.max(1, Math.min(p - 4, pages - 9)), nums = [];
        for (var i = s0; i <= Math.min(pages, s0 + 9); i++) nums.push(i === p ? h("span", { class: "cm-pg is-cur", "aria-current": "page" }, String(i)) : h("a", { class: "cm-pg", href: pgUrl(i) }, String(i)));
        pager = h("nav", { class: "cm-pager", "aria-label": "페이지" }, p > 1 ? h("a", { class: "cm-pg cm-pg-w", href: pgUrl(p - 1) }, "이전") : null,
          h("span", { class: "cm-pg-nums" }, nums), h("span", { class: "cm-pg-m" }, p + " / " + pages), p < pages ? h("a", { class: "cm-pg cm-pg-w", href: pgUrl(p + 1) }, "다음") : null);
      }
      var jobLink = job && CFG.jobsOpen ? h("a", { class: "job-today", href: REL + "jobs/" }, h("b", null, "SafePlum이 고른 채용공고 " + CFG.jobsOpen + "건"), " 대기업·공공기관·중견기업 안전·보건 공고") : null;
      var shareBar = b === "free" && cat === SHARE_CAT ? h("div", { class: "cm-filter cm-share" }, h("span", { class: "cm-share-l" }, "업종"),
        h("div", { class: "chips cm-chips" }, [h("a", { class: "chip", href: url("", { b: b, c: cat }), "aria-current": !kw ? "true" : null }, "전체"),
          h("a", { class: "chip", href: url("", { b: b, c: cat, q: "[제조-" }), "aria-current": kw === "[제조-" ? "true" : null }, "제조업 전체")].concat(
          SHARE_INDS.map(function (v) { var k = "[" + v + "]"; return h("a", { class: "chip", href: url("", { b: b, c: cat, q: k }), "aria-current": kw === k ? "true" : null }, v.replace(/^제조-/, "제조 · ")); })))) : null;
      var fab = !(job && !JOB_POST) ? h("a", { class: "cm-fab", href: writeHref }, writeLabel) : null;   // 휴대폰: 스크롤해도 따라오는 글쓰기
      show(tabs(b), jobLink, job ? chatBox() : null, filter, shareBar, empty || list, pager, fab,
        job ? h("p", { class: "cm-more" }, h("a", { href: REL + "jobs/" }, "고용24·사람인 등 다른 채용 사이트에서 더 찾기")) : null,
        job && CFG.jobNo ? h("p", { class: "job-no" }, "직업정보제공사업 신고번호 ", h("b", null, CFG.jobNo), CFG.jobOrg ? " (" + CFG.jobOrg + ")" : "") : null,
        job ? h("p", { class: "src-note" }, "채용공고는 회원이 직접 올린 것입니다. SafePlum은 채용을 알선하거나 내용을 보증하지 않으며, 조건·마감일은 공고를 올린 회사에 확인하세요. 금전·개인 금융정보를 요구하는 공고는 신고해 주세요.") : null);
      var curChip = root.querySelector(".cm-chips .chip[aria-current]");   // 휴대폰 가로 칩 줄: 고른 칩이 화면 밖이면 보이게
      if (curChip && curChip.parentNode.scrollWidth > curChip.parentNode.clientWidth) curChip.parentNode.scrollLeft = Math.max(0, curChip.offsetLeft - curChip.parentNode.offsetLeft - 16);
    }, function (e) { show(tabs(b), note(msg(e), "err")); });
  }

  // 가입 직후: 가입 인사 버튼을 맨 앞에(2026-12-22 에 뺐더니 인사 글이 끊겨 2026-12-23 되돌림)
  function welcomeNext() {
    return h("div", { class: "cm-next" },
      h("p", { class: "btns" }, h("a", { class: "btn btn-block", href: url("write", { b: "free", c: GREET_CAT }) }, "가입 인사 남기기")),
      h("p", { class: "btns" }, h("a", { class: "btn btn-ghost btn-block", href: url("") }, "게시판 둘러보기")),
      h("p", { class: "btns" }, h("a", { class: "btn btn-ghost btn-block", href: url("write", { b: "qna" }) }, "질문하기")));
  }

  // ---------------------------------------------------------------- 글 보기
  function pageView() {
    var id = parseInt(qs("id"), 10);
    if (!id) return show(note("주소가 올바르지 않습니다.", "err"), h("p", { class: "btns" }, h("a", { class: "btn btn-ghost", href: url("") }, "목록으로")));
    loading();
    Promise.all([
      sb.from("posts").select("*,author:profiles(nickname)").eq("id", id).is("deleted_at", null).maybeSingle(),
      sb.from("comments").select("id,body,created_at,author_id," + CX + NICKCOL + "author:profiles(nickname)").eq("post_id", id).is("deleted_at", null).order("created_at", { ascending: true }).limit(500)
    ]).then(function (rs) {
      var post = rs[0].data, err = rs[0].error || rs[1].error;
      if (err && NICKCOL && /author_nick/.test(String(err.message || ""))) { NICKCOL = ""; return pageView(); }
      if (err && CX && noCols(err)) { CX = ""; PX = ""; return pageView(); }
      if (err) return show(note(msg(err), "err"));
      if (!post) return show(h("div", { class: "empty" }, h("p", null, "삭제되었거나 없는 글입니다."), h("p", { class: "btns" }, h("a", { class: "btn btn-ghost", href: url("") }, "목록으로"))));
      var job = post.board === "job", jm = (job && post.meta) || {}, jst = job ? jobState(jm) : null; navJob(job);
      var qna = post.board === "qna", cms = rs[1].data || [], mine = ME && ME.id === post.author_id, admin = ME && ME.role === "admin", word = qna ? "답변" : "댓글";
      if (mine) { var sm = seenGet() || {}; sm[String(post.id)] = cms.length; seenSet(sm); }
      if (ME) { var nv = notiGet(); nv.post = nv.post || {}; nv.post[String(post.id)] = cms.reduce(function (m, c) { return c.created_at > m ? c.created_at : m; }, post.created_at || ""); notiSet(nv); }   // 이 글의 알림은 읽음 — 기기 시계 대신 서버가 적은 마지막 댓글 시각 기준
      var TALK = !!CX && !job, LB = {};   // TALK: 답글·공감 기능(DB 반영 후)
      document.title = post.title + " | " + document.title.split(" | ").pop();
      // 검색엔진용 글별 정적 페이지(board/post/ID/)가 만들어진 글이면 그 주소를 대표 주소(canonical)로 알린다 — 마지막 사이트 빌드 전에 쓴 커뮤니티·Q&A 글만
      try {
        if (!job && CFG.built && post.created_at && new Date(post.created_at) <= new Date(CFG.built)) {
          var cu = new URL(REL + "board/post/" + post.id + "/", location.href).href, cl = document.querySelector('link[rel="canonical"]'), og = document.querySelector('meta[property="og:url"]');
          if (!cl) { cl = document.createElement("link"); cl.rel = "canonical"; document.head.appendChild(cl); }
          cl.href = cu; if (og) og.content = cu;
        }
      } catch (e) {}
      function rpc(name, args, confirmText, after) {
        return function () {
          if (confirmText && !window.confirm(confirmText)) return;
          sb.rpc(name, args).then(function (r) { if (r.error) window.alert(msg(r.error)); else after(); });
        };
      }
      function report(type, tid) {
        return function () {
          if (!ME) { location.href = url("account", { next: location.pathname + location.search }); return; }
          var why = window.prompt("신고 사유 (2~300자)");
          if (why == null) return;
          if (why.trim().length < 2) return window.alert("신고 사유는 2자 이상입니다.");
          sb.rpc("report_content", { p_type: type, p_id: tid, p_reason: why.trim().slice(0, 300) }).then(function (r) { window.alert(r.error ? msg(r.error) : "신고가 접수되었습니다."); });
        };
      }
      var ph = document.querySelector(".phead"); if (ph) ph.hidden = true;   // 머리말 '글 보기' 대신 글 제목이 제목
      var postMenu = moreMenu([
        mine ? h("a", { href: url("write", { id: post.id }) }, "수정") : null,
        mine || admin ? h("button", { type: "button", onclick: rpc("delete_post", { p_id: post.id }, "이 글을 삭제할까요?", function () { location.href = url("", { b: post.board }); }) }, admin && !mine ? "삭제(운영자)" : "삭제") : null,
        !mine ? h("button", { type: "button", onclick: report("post", post.id) }, "신고") : null,
        admin ? h("button", { type: "button", onclick: rpc("admin_set_notice", { p_id: post.id, p_on: !post.notice }, post.notice ? "공지를 해제할까요?" : "이 글을 공지로 올릴까요?", pageView) }, post.notice ? "공지 해제" : "공지 지정") : null,
        admin && post.board !== "job" && "digest" in post ? h("button", { type: "button", onclick: rpc("admin_set_digest", { p_id: post.id, p_on: !post.digest }, post.digest ? "이 글을 기본 목록으로 되돌릴까요?" : "이 글을 '" + DG_NAME[post.board] + "'으로 옮길까요? 기본 목록에서 빠지고 검색에는 나옵니다.", pageView) }, post.digest ? DG_NAME[post.board] + "에서 빼기" : DG_NAME[post.board] + "로 옮기기") : null,
        admin && "hidden_at" in post ? h("button", { type: "button", onclick: rpc("admin_set_hidden", { p_id: post.id, p_on: !post.hidden_at }, post.hidden_at ? "숨김을 해제할까요? 모든 방문자가 다시 볼 수 있습니다." : "이 글을 숨길까요? 운영자와 작성자만 볼 수 있고, 다른 방문자에게는 목록·검색·주소 어디에서도 보이지 않습니다. 언제든 해제할 수 있습니다.", pageView) }, post.hidden_at ? "숨김 해제" : "숨기기") : null,
        admin && !mine && post.author ? h("a", { href: url("admin", { tab: "members", q: post.author.nickname }) }, "작성자 관리") : null]);
      var art = h("article", { class: "cm-post" },
        h("p", { class: "cm-post-cat" }, h("a", { href: url("", { b: post.board }) }, BOARDS[post.board]), post.category ? [" › ", h("a", { href: url("", { b: post.board, c: post.category }) }, post.category)] : null, post.notice ? " › 공지" : ""),
        admin && post.hidden_at ? h("p", { class: "cm-hid", role: "note" }, h("b", null, "숨긴 글"), " 운영자와 작성자만 볼 수 있습니다.") : null,
        h("h1", { class: "cm-post-t" }, post.title),
        h("div", { class: "cm-post-meta" }, h("span", null, nick(post), " · ", h("time", { datetime: post.created_at }, when(post.created_at, true)), post.updated_at ? " · 수정됨" : "",
          job ? "" : " · " + word + " " + cms.length, TALK && post.like_count ? " · 공감 " + post.like_count : ""), postMenu),
        job ? h("dl", { class: "cm-job" }, [["회사", jm.company], ["사업자등록번호", jm.bizno], ["근무지", jm.region], ["직무", post.category], ["경력", jm.career], ["고용형태", jm.employment], ["급여", jm.pay], ["채용 담당 연락처", jm.contact], ["마감", (jm.deadline || "상시 채용") + (jst.closed ? " (마감됨)" : "")]].filter(function (x) { return x[1]; }).map(function (x) { return [h("dt", null, x[0]), h("dd", null, x[1])]; })) : null,
        h("div", { class: "cm-body" }, rich(post.body)),
        gallery(post.meta),
        job ? h("p", { class: "cm-share" },
          h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () {
            var b = this; busy(b, true, "만드는 중…");
            (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { return jobCard(post, jm); }).then(function (blob) {
              var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "SafePlum_채용_" + String(jm.company || "공고").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 30) + ".png";
              document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); busy(b, false, "공유 카드 저장");
            }, function () { busy(b, false, "공유 카드 저장"); window.alert("카드를 만들지 못했습니다."); });
          } }, "공유 카드 저장"),
          h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () {
            var b = this, t = (jm.company ? jm.company + " " : "") + post.title + (jm.deadline ? " (~" + (+jm.deadline.slice(5, 7)) + "/" + (+jm.deadline.slice(8, 10)) + ")" : "") + "\n" + location.href;
            var fin = function () { b.textContent = "복사했습니다"; setTimeout(function () { b.textContent = "제목·링크 복사"; }, 1600); };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(fin, function () { window.prompt("아래 내용을 복사하세요", t); });
            else window.prompt("아래 내용을 복사하세요", t);
          } }, "제목·링크 복사")) : null,
        job ? h("div", { class: "cm-apply" }, h("b", null, "지원 방법"), /^https:\/\/\S+$/.test(jm.apply || "") ? h("a", { class: "btn" + (jst.closed ? " btn-ghost" : ""), href: jm.apply, target: "_blank", rel: "nofollow ugc noopener" }, "지원 페이지 열기") : h("span", null, rich(jm.apply || (jm.contact ? jm.contact + " 로 문의·지원" : "")))) : null,
        TALK ? h("p", { class: "cm-post-like" }, (LB["post:" + post.id] = likeBtn("post", post.id, post.like_count, false, mine))) : null);
      // 답글: 한 단계만 — 답글의 답글은 같은 댓글 아래에 '@닉네임'을 붙여 이어 쓴다
      var byId = {}, kids = {};
      cms.forEach(function (c) { byId[c.id] = c; });
      cms.forEach(function (c) { if (c.parent_id && byId[c.parent_id]) (kids[c.parent_id] = kids[c.parent_id] || []).push(c); });
      var tops = cms.filter(function (c) { return !c.parent_id || !byId[c.parent_id]; });
      // 댓글·답글 입력 상자: 등록 버튼은 상자 안. 인증 전 회원도 먼저 쓰고, 등록할 때 한 번 인증 → 인증이 끝나면 바로 등록
      function cbox(kind, parent, prefill, onCancel, target) {
        var dk = "st.cm.c." + post.id + "." + (parent ? parent.id : "0");
        var ta = h("textarea", { rows: kind === "reply" ? "2" : "3", maxlength: "2000", required: true, "aria-label": (kind === "reply" ? "답글" : word) + " 내용",
          placeholder: kind === "reply" ? "답글 쓰기" : qna ? "답변 쓰기 (경험담도 좋고, 근거 조문이 있으면 함께)" : "댓글 쓰기" });
        // 쓰던 답글이 있으면 지우지 않는다. 다른 사람에게 답하려고 누른 경우 앞의 @닉네임만 바꾼다
        var dv = draft(dk) || "";
        ta.value = dv ? (prefill && /^@\S+\s/.test(dv) ? dv.replace(/^@\S+\s/, prefill) : dv) : (prefill || "");
        var n = h("span", { class: "cm-cbox-n" }, ta.value.length + "/2000"), btn = h("button", { type: "submit", class: "btn btn-sm", disabled: !ta.value.trim() }, "등록");
        var out = h("p", { class: "cm-note", role: "status", hidden: true }), vslot = h("div");
        ta.addEventListener("input", function () { n.textContent = ta.value.length + "/2000"; btn.disabled = !ta.value.trim() || /^@\S+\s*$/.test(ta.value.trim()); draft(dk, ta.value.trim() ? ta.value : null); });
        function send() {
          var body = ta.value.trim(); if (!body || /^@\S+$/.test(body)) return;
          busy(btn, true, "등록 중…"); out.hidden = true;
          var row = { post_id: post.id, body: body, author_id: ME.id }; if (parent) row.parent_id = (target || parent).id;   // 실제로 답한 댓글을 보내야 그 작성자에게 알림이 간다(서버가 한 단계로 모음)
          sb.from("comments").insert(row).select("id").then(function (r) {
            if (r.error && needVerify(r.error)) { busy(btn, false, "등록"); vslot.textContent = ""; add(vslot, verifyBox(function () { vslot.textContent = ""; send(); }, true)); return; }
            if (r.error) { out.textContent = msg(r.error); out.className = "cm-note cm-err"; out.hidden = false; busy(btn, false, "등록"); return; }
            draft(dk, null); var nid = r.data && r.data[0] && r.data[0].id; if (nid) history.replaceState(null, "", location.pathname + location.search + "#c" + nid);
            pageView();
          }, function (e) { out.textContent = msg(e); out.className = "cm-note cm-err"; out.hidden = false; busy(btn, false, "등록"); });
        }
        return h("form", { class: "cm-cbox" + (kind === "reply" ? " cm-cbox-r" : ""), onsubmit: function (ev) {
          ev.preventDefault();
          vslot.textContent = ""; send();
        } }, ta, h("div", { class: "cm-cbox-f" }, n, onCancel ? h("button", { type: "button", class: "linkbtn", onclick: onCancel }, "취소") : null, btn), out, vslot);
      }
      function loginBox(label) { return h("a", { class: "cm-cbox cm-cbox-login", href: url("account", { next: location.pathname + location.search }) }, label); }
      var openBtn = null;
      function replyForm(top, to, slot, btn) {
        slot.textContent = "";
        if (openBtn) openBtn.setAttribute("aria-expanded", "false");
        openBtn = btn || null; if (openBtn) openBtn.setAttribute("aria-expanded", "true");
        if (!ME) { add(slot, loginBox("로그인하고 답글 쓰기")); return; }
        add(slot, cbox("reply", top, to && to.author_id && to.author_id !== ME.id ? "@" + nick(to) + " " : "", function () { slot.textContent = ""; if (openBtn) { openBtn.setAttribute("aria-expanded", "false"); openBtn.focus(); openBtn = null; } }, to || top));
        var ta = slot.querySelector("textarea"); ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
      }
      // 본인 댓글 고치기: 그 자리에서 입력칸으로 바꾼다(서버 함수 edit_comment 가 본인인지 확인)
      function editForm(c, el) {
        if (el.querySelector("form")) return;
        var ta = h("textarea", { rows: "3", maxlength: "2000", required: true, "aria-label": "댓글 수정" }), out = h("p", { class: "cm-note cm-err", role: "alert", hidden: true }), bs = h("button", { type: "submit", class: "btn btn-sm" }, "저장");
        ta.value = c.body;
        function back() { el.textContent = ""; add(el, rich(c.body)); }
        el.textContent = "";
        add(el, h("form", { class: "cm-cbox", onsubmit: function (ev) {
          ev.preventDefault(); var v = ta.value.trim(); if (!v) return; if (v === c.body) return back();
          busy(bs, true, "저장 중…"); out.hidden = true;
          sb.rpc("edit_comment", { p_id: c.id, p_body: v }).then(function (r) { if (r.error) throw r.error; c.body = v; back(); })
            .catch(function (e) { out.textContent = msg(e); out.hidden = false; busy(bs, false, "저장"); });
        } }, ta, h("div", { class: "cm-cbox-f" }, h("span", { class: "cm-cbox-n" }), h("button", { type: "button", class: "linkbtn", onclick: back }, "취소"), bs), out));
        ta.focus();
      }
      function cmItem(c, top, slot) {
        var cmine = ME && ME.id === c.author_id, picked = post.accepted_comment_id === c.id;
        var bodyEl = h("div", { class: "cm-body" }, rich(c.body));
        return h("li", { id: "c" + c.id, class: picked ? "cm-picked" : null },
          h("div", { class: "cm-cm-meta" }, h("span", null, h("b", null, nick(c)), c.author_id && c.author_id === post.author_id ? h("span", { class: "cm-op" }, qna ? "질문자" : "글쓴이") : null, " · ", h("time", { datetime: c.created_at }, when(c.created_at, true)), picked ? h("span", { class: "cm-picked-t" }, " · 채택된 답변") : null),
            moreMenu([cmine ? h("button", { type: "button", onclick: function () { this.closest("details").open = false; editForm(c, bodyEl); } }, "수정") : null,
              cmine || admin ? h("button", { type: "button", onclick: rpc("delete_comment", { p_id: c.id }, "이 " + (c.parent_id ? "답글" : word) + "을 삭제할까요?", pageView) }, "삭제") : null,
              !cmine ? h("button", { type: "button", onclick: report("comment", c.id) }, "신고") : null])),
          bodyEl,
          h("p", { class: "cm-cacts" },
            TALK ? h("button", { type: "button", class: "cm-ca", "aria-expanded": "false", onclick: function () { replyForm(top, c === top ? null : c, slot, this); } }, "답글") : null,
            TALK ? (LB["comment:" + c.id] = likeBtn("comment", c.id, c.like_count, false, cmine)) : null,
            qna && !c.parent_id && (mine || admin) ? h("button", { type: "button", class: "cm-ca", onclick: rpc("accept_answer", { p_comment: c.id }, null, pageView) }, picked ? "채택 취소" : "채택") : null));
      }
      var clist = h("ul", { class: "cm-cms" }, tops.map(function (c) {
        var slot = h("div", { class: "cm-reply-slot" }), li = cmItem(c, c, slot), ks = kids[c.id] || [];
        if (ks.length) add(li, h("ul", { class: "cm-replies", "aria-label": "답글 " + ks.length + "개" }, ks.map(function (k) { return cmItem(k, c, slot); })));
        add(li, slot);
        return li;
      }));
      var form = ME ? cbox("comment", null, "") : loginBox("로그인하고 " + word + " 쓰기");
      var nav = h("nav", { class: "cm-pn", "aria-label": "다른 글" }, h("span", { class: "cm-pn-p" }), h("a", { class: "cm-pn-l", href: url("", { b: post.board }) }, "목록"), h("span", { class: "cm-pn-n" }));
      show(tabs(post.board), art, h("h2", { class: "h-sm cm-cms-h" }, word + " " + cms.length), cms.length ? clist : null, form,
        qna ? h("p", { class: "src-note" }, "답변은 회원 개인의 의견입니다. 법 적용 여부는 법령 원문과 소관 기관에서 확인하세요.") : null,
        job && CFG.jobNo ? h("p", { class: "job-no" }, "직업정보제공사업 신고번호 ", h("b", null, CFG.jobNo), CFG.jobOrg ? " (" + CFG.jobOrg + ")" : "") : null,
        job ? h("p", { class: "src-note" }, "이 공고는 회원이 직접 올린 것입니다. SafePlum은 채용을 알선하거나 내용을 보증하지 않습니다. 지원 전 회사와 조건을 직접 확인하고, 금전이나 통장·비밀번호를 요구하면 응하지 말고 신고해 주세요.") : null,
        nav);
      // 이전 글(더 오래된)·다음 글(더 새로운): 같은 게시판, 공지 제외
      if (!post.notice) {
        var base = function () { return sb.from("posts").select("id,title").is("deleted_at", null).eq("board", post.board).eq("notice", false); };
        Promise.all([base().lt("created_at", post.created_at).order("created_at", { ascending: false }).limit(1), base().gt("created_at", post.created_at).order("created_at", { ascending: true }).limit(1)]).then(function (rr) {
          var pv = rr[0].data && rr[0].data[0], nx = rr[1].data && rr[1].data[0];
          if (pv) add(nav.querySelector(".cm-pn-p"), h("a", { href: url("view", { id: pv.id }), title: pv.title }, "‹ 이전 글"));
          if (nx) add(nav.querySelector(".cm-pn-n"), h("a", { href: url("view", { id: nx.id }), title: nx.title }, "다음 글 ›"));
        }, function () {});
      }
      if (TALK && ME) sb.from("reactions").select("target_type,target_id").eq("user_id", ME.id).in("target_id", [post.id].concat(cms.map(function (c) { return c.id; })).slice(0, 300))
        .then(function (r) { (r.data || []).forEach(function (x) { var b = LB[x.target_type + ":" + x.target_id]; if (b && b.setLiked) b.setLiked(true); }); }, function () {});
      if (window.SPNoti) window.SPNoti.refresh();   // 헤더 알림 종: 이 글 알림은 읽음
      var hm = /^#c(\d+)$/.exec(location.hash || ""), hel = hm && document.getElementById("c" + hm[1]);
      if (hel) { hel.classList.add("cm-hl"); hel.scrollIntoView({ block: "center" }); }
    }, function (e) { show(note(msg(e), "err")); });
  }

  // ---------------------------------------------------------------- 글쓰기·수정
  function pageWrite() {
    var id = parseInt(qs("id"), 10) || 0, b0 = BOARDS[qs("b")] ? qs("b") : "free";
    if (!id && b0 === "job" && !JOB_POST) {  // 새 채용공고는 받지 않는다(주소로 바로 들어온 경우 포함)
      navJob(true);
      return show(h("div", { class: "empty" }, h("p", { class: "cm-empty-t" }, "채용공고 등록 준비 중"), h("p", null, JOB_PAUSED),
        h("p", { class: "btns" }, h("a", { class: "btn", href: url("", { b: "job" }) }, "채용공고 보기"), h("a", { class: "btn btn-ghost", href: REL + "jobs/" }, "다른 채용 사이트에서 찾기"))));
    }
    if (!ME) { location.replace(url("account", { next: location.pathname + location.search })); return; }
    // 인증 전 회원도 먼저 쓰고, '등록'을 누를 때 한 번 인증 → 끝나면 바로 등록(쓰던 내용은 그대로)
    function form(post) {
      setHead(post ? "글 수정" : "글쓰기");
      var b = post ? post.board : b0, key = "st.cm.draft." + (id || "new");
      var saved = draft(key) || {};
      var selB = h("select", { name: "board", "aria-label": "게시판", disabled: !!post }, Object.keys(BOARDS).filter(function (k) { return JOB_POST || k !== "job" || (post && post.board === "job"); }).map(function (k) { return h("option", { value: k }, BOARDS[k]); }));
      selB.value = b;
      var selC = h("select", { name: "category", "aria-label": "분류" });
      function fillCats() {
        selC.textContent = ""; add(selC, h("option", { value: "" }, selB.value === "free" ? "분류를 고르세요" : "분류 선택(선택 사항)"));
        ((CFG.cats && CFG.cats[selB.value]) || []).forEach(function (c) { add(selC, h("option", { value: c }, c)); });
      }
      fillCats(); selB.addEventListener("change", fillCats);
      selC.value = (post && (CAT_OLD[post.category] || post.category)) || saved.category || (!post && (CAT_OLD[qs("c")] || qs("c"))) || "";
      if (post && post.category && selC.value !== (CAT_OLD[post.category] || post.category)) { add(selC, h("option", { value: post.category }, post.category)); selC.value = post.category; }   // 목록에 없는 분류(가입인사 등)는 그대로 둔다
      var greetNew = !post && selC.value === GREET_CAT;
      var indSel = h("select", { "aria-label": "업종" }, [h("option", { value: "" }, "업종 선택")].concat(SHARE_INDS.map(function (v) { return h("option", { value: v }, v.replace(/^제조-/, "제조 · ")); })));
      var shareNote = h("div", { class: "cm-share-note" },
        h("p", null, "파일은 네이버 MYBOX·구글 드라이브 '링크 공유' 주소를 본문에 붙이고, 화면·문서 사진은 3장까지 바로 붙일 수 있습니다."),
        h("p", null, "회사명·이름·서명·연락처는 지우고, 책·유료 강의자료를 찍은 것이나 다른 사이트 자료를 통째로 옮긴 것은 올리지 않습니다."));
      var title = h("input", { type: "text", name: "title", maxlength: "80", required: true, placeholder: "2~80자", "aria-label": "제목", value: (saved.title != null ? saved.title : (post && post.title)) || (greetNew ? "가입 인사드립니다" : "") });
      var body = h("textarea", { name: "body", rows: "14", maxlength: "5000", required: true, "aria-label": "내용" });
      body.value = (saved.body != null ? saved.body : (post && post.body)) || "";
      var vslot = h("div");
      var cnt = h("span", { class: "hint" }), out = h("p", { class: "cm-note cm-err", role: "alert", hidden: true }), btn = h("button", { type: "submit", class: "btn" }, post ? "수정 저장" : "등록");
      // 채용공고 전용 칸
      var pm = (post && post.meta) || {}, sm = saved.meta || {};
      function jv(k) { return sm[k] != null ? sm[k] : (pm[k] || ""); }
      var J = {
        company: h("input", { type: "text", maxlength: "60", autocomplete: "organization", "aria-label": "회사명", value: jv("company") }),
        contact: h("input", { type: "text", maxlength: "60", placeholder: "전화 또는 이메일", "aria-label": "연락처", value: jv("contact") }),
        // 직업안정법 제25조(2026-12-10 시행): 구인자를 확인할 수 없는 구인광고 게재 금지 → 사업자등록번호는 남기고, 지난 공고에서 자동으로 채운다
        bizno: h("input", { type: "text", inputmode: "numeric", maxlength: "12", placeholder: "숫자 10자리", "aria-label": "사업자등록번호", value: jv("bizno") }),
        region: h("input", { type: "text", maxlength: "40", placeholder: "예: 경기 화성", "aria-label": "근무지", value: jv("region") }),
        pay: h("input", { type: "text", maxlength: "60", placeholder: "예: 연봉 4,000만원, 회사 내규", "aria-label": "급여", value: jv("pay") }),
        career: h("input", { type: "text", maxlength: "40", placeholder: "예: 신입, 경력 3년 이상", "aria-label": "경력", value: jv("career") }),
        employment: h("select", { "aria-label": "고용형태" }, ["", "정규직", "계약직", "파견·도급", "인턴", "기타"].map(function (v) { return h("option", { value: v }, v || "선택 안 함"); })),
        deadline: h("input", { type: "date", "aria-label": "마감일" }),
        apply: h("input", { type: "text", maxlength: "300", placeholder: "비워 두면 위 연락처로 안내", "aria-label": "지원 방법", value: jv("apply") })
      };
      // 비워 둔 채 저장한 지원 방법(=연락처)·급여(=문의)는 수정 화면에서 다시 빈칸으로 보인다
      if (J.apply.value && J.apply.value === J.contact.value) J.apply.value = "";
      if (J.pay.value === "문의") J.pay.value = "";
      J.employment.value = jv("employment"); J.deadline.value = jv("deadline");
      function jmeta() { var o = {}; Object.keys(J).forEach(function (k) { o[k] = J[k].value.trim(); }); o.bizno = bizFmt(o.bizno); return o; }
      var jhint = h("small", { class: "hint" }, "구인자 확인용(직업안정법 제25조). 처음 한 번만 적으면 다음 공고부터 자동으로 채워집니다.");
      var jmore = h("details", { class: "cm-jmore" }, h("summary", null, "근무지·급여·마감일 더 적기 (선택)"),
        h("div", { class: "cm-row2e" }, field("근무지", J.region), field("급여", J.pay), field("경력", J.career), field("고용형태", J.employment), field("마감일", J.deadline, "비워 두면 상시 채용"), field("지원 방법", J.apply)));
      jmore.open = ["region", "pay", "career", "employment", "deadline", "apply"].some(function (k) { return !!J[k].value; });
      var jbox = h("div", { class: "cm-jobf" }, h("div", { class: "cm-row2e" }, field("회사명", J.company), field("연락처", J.contact)),
        h("label", { class: "cm-f" }, h("span", null, "사업자등록번호"), J.bizno, jhint), jmore,
        h("p", { class: "hint" }, "최저임금(시간급 " + minWage().toLocaleString() + "원)에 못 미치는 공고는 올릴 수 없습니다."));
      // 지난 공고의 회사명·연락처·사업자등록번호를 빈칸에만 채운다(다른 기기에서도 되도록 서버의 본인 글에서 읽는다)
      var jfilled = false;
      function fillLast() {
        if (jfilled || post || !ME) return; jfilled = true;
        sb.from("posts").select("meta").eq("board", "job").eq("author_id", ME.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(1).then(function (r) {
          var m = r.data && r.data[0] && r.data[0].meta; if (!m) return;
          var same = !J.company.value.trim() || J.company.value.trim() === m.company, n = 0;   // 다른 회사 공고를 쓰는 중이면 채우지 않는다
          if (!same) return;
          ["company", "contact", "bizno"].forEach(function (k) { if (!J[k].value.trim() && m[k]) { J[k].value = m[k]; n++; } });
          if (n) { jhint.textContent = "지난 공고에서 불러왔습니다. 다른 회사면 고쳐 주세요."; tick(); }
        }, function () {});
      }
      // 사진 첨부(모든 게시판)
      var imgs = imgList(saved.meta && saved.meta.images ? saved.meta : pm), imgs0 = imgList(pm);
      var pick = h("input", { type: "file", accept: "image/*", multiple: true, class: "cm-file", "aria-label": "사진 선택" });
      var pickBtn = h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () { pick.click(); } }, "사진 첨부");
      var thumbs = h("ul", { class: "cm-thumbs" }), pst = h("span", { class: "hint", role: "status" });
      function drawImgs() {
        thumbs.textContent = "";
        imgs.forEach(function (p, i) {
          thumbs.appendChild(h("li", null, h("img", { src: imgUrl(p), alt: "첨부 사진 " + (i + 1) }),
            h("button", { type: "button", class: "cm-thumb-x", "aria-label": "첨부 사진 " + (i + 1) + " 빼기", onclick: function () { imgs.splice(i, 1); drawImgs(); tick(); } }, "×")));
        });
        thumbs.hidden = !imgs.length; pickBtn.disabled = imgs.length >= IMG_MAX;
        pst.textContent = imgs.length + " / " + IMG_MAX + "장";
      }
      pick.addEventListener("change", function () {
        var files = Array.prototype.slice.call(pick.files || []); pick.value = "";
        if (!files.length) return;
        var room = IMG_MAX - imgs.length, over = files.length > room; files = files.slice(0, room);
        out.hidden = true; pickBtn.disabled = true; btn.disabled = true; pst.textContent = "사진을 올리는 중…";
        files.reduce(function (pr, f) { return pr.then(function () { return upload(f).then(function (path) { imgs.push(path); drawImgs(); pst.textContent = "사진을 올리는 중…"; }); }); }, Promise.resolve())
          .then(function () { if (over) { out.textContent = "사진은 " + IMG_MAX + "장까지 붙일 수 있어 나머지는 올리지 않았습니다."; out.hidden = false; } },
                function (e) { console.error("[게시판] 사진", e); out.textContent = imgErr(e); out.hidden = false; })
          .then(function () { btn.disabled = false; drawImgs(); tick(); });
      });
      var imgHint = h("p", { class: "hint" });
      var imgBox = h("div", { class: "cm-imgf" }, h("p", { class: "cm-imgf-h" }, pickBtn, pst, pick), thumbs,
        imgHint);
      // 수정할 때 제목 앞 [업종]은 떼어 업종 칸으로
      (function () { var m0 = SHARE_RE.exec(title.value); if (m0 && SHARE_INDS.indexOf(m0[1]) >= 0) { indSel.value = m0[1]; title.value = title.value.slice(m0[0].length); } })();
      function syncShare() { var on = selB.value === "free" && selC.value === SHARE_CAT; indSel.hidden = !on; shareNote.hidden = !on; }
      selB.addEventListener("change", syncShare); selC.addEventListener("change", syncShare);
      var privHint = h("span", { class: "hint" }, "실명·연락처·사업장명은 쓰지 않습니다.");
      function syncJob() {
        var on = selB.value === "job"; jbox.hidden = !on; if (on) fillLast();
        title.required = body.required = !on; privHint.hidden = on; imgHint.textContent = on ? "최대 3장 · 공고 이미지를 올릴 수 있습니다." : "최대 3장 · 얼굴·명찰·차량번호·사업장명이 보이면 가리고 올립니다.";
        title.placeholder = on ? "비워 두면 자동으로 만듭니다 (예: ○○건설 안전관리자 채용)" : "2~80자";
        body.placeholder = on ? "가지고 있는 공고문을 그대로 붙여 넣으세요. 공고 이미지만 올려도 됩니다." : greetNew ? "예) 경기 남부 제조업 안전관리자 2년차입니다." : selB.value === "qna" ? "예) 50인 미만 제조업인데 안전보건관리담당자를 따로 둬야 하나요? 지금은 공장장이 겸직합니다." : "예) 야간 정비 때 LOTO 어떻게 하세요? 저희는 개인 자물쇠만 쓰는데 교대 때 열쇠 인계가 문제입니다.";
      }
      selB.addEventListener("change", syncJob); syncJob(); syncShare(); navJob(selB.value === "job"); selB.addEventListener("change", function () { navJob(selB.value === "job"); });
      function tick() { cnt.textContent = body.value.length.toLocaleString() + " / 5,000자"; var dm = jmeta(); dm.images = imgs.slice(); draft(key, { title: title.value, body: body.value, category: selC.value, meta: dm }); }
      [title, body, selC].concat(Object.keys(J).map(function (k) { return J[k]; })).forEach(function (el) { el.addEventListener("input", tick); el.addEventListener("change", tick); }); drawImgs(); tick();
      show(h("form", { class: "cm-form cm-write", onsubmit: function (ev) {
        ev.preventDefault();
        var t = title.value.trim(), bd = body.value.trim();
        if (selB.value === "free" && !selC.value && !(post && !post.category)) { out.textContent = "분류를 고르세요."; out.hidden = false; selC.focus(); return; }
        if (selB.value === "free" && selC.value === SHARE_CAT) {
          if (!indSel.value) { out.textContent = "자료 공유 글은 업종을 골라 주세요(여러 업종에 맞으면 '업종 공통')."; out.hidden = false; indSel.focus(); return; }
          t = "[" + indSel.value + "] " + t.replace(SHARE_RE, "");
          if (t.length > 80) { out.textContent = "업종 표시를 포함해 제목이 80자를 넘습니다. 제목을 조금 줄여 주세요."; out.hidden = false; title.focus(); return; }
        }
        var isJob = selB.value === "job", mt = isJob ? jmeta() : null;
        if (isJob) {   // 비워 둔 제목·내용·지원 방법은 적어 준 내용으로 채운다
          if (mt.company.length < 2) { out.textContent = "회사명을 적어 주세요."; out.hidden = false; J.company.focus(); return; }
          if (!t) t = (mt.company + " " + (selC.value && selC.value !== "기타" ? selC.value : "안전·보건 담당자") + " 채용").slice(0, 80);
          if (bd.length < 5) bd = (bd ? bd + "\n" : "") + (imgs.length ? "자세한 내용은 첨부한 공고 이미지를 확인해 주세요." : "자세한 내용은 연락처로 문의해 주세요.");
        }
        if (t.length < 2) { out.textContent = ERR.posts_title_check; out.hidden = false; title.focus(); return; }
        if (bd.length < 5) { out.textContent = ERR.posts_body_check; out.hidden = false; body.focus(); return; }
        if (isJob && !post && !JOB_POST) { out.textContent = JOB_PAUSED; out.hidden = false; return; }
        if (isJob && !bizOk(mt.bizno) && !(post && !pm.bizno)) { out.textContent = "사업자등록번호 10자리를 확인해 주세요. 한 번 적으면 다음 공고부터 자동으로 채워집니다."; out.hidden = false; J.bizno.focus(); return; }
        if (isJob && (mt.contact.length < 7 || /사서함|P\.?\s*O\.?\s*Box/i.test(mt.contact) || !(/@/.test(mt.contact) || /\d{2,4}-?\d{3,4}-?\d{4}/.test(mt.contact)))) { out.textContent = "연락처를 전화번호나 이메일로 적어 주세요. 사서함 주소는 쓸 수 없습니다."; out.hidden = false; J.contact.focus(); return; }
        if (isJob && payLow(mt.pay)) { out.textContent = ERR.JOB_PAY_LOW; out.hidden = false; jmore.open = true; J.pay.focus(); return; }
        if (isJob && /^http:\/\//i.test(mt.apply)) { out.textContent = "지원 페이지 주소는 https:// 로 시작해야 합니다."; out.hidden = false; jmore.open = true; J.apply.focus(); return; }
        if (isJob) { mt.apply = mt.apply || mt.contact; mt.pay = mt.pay || "문의"; }   // 비워 두면 연락처로 안내
        function askVerify() {
          vslot.textContent = "";
          add(vslot, verifyBox(function () { vslot.textContent = ""; var f = btn.form; if (f.requestSubmit) f.requestSubmit(); else btn.click(); }, true));
          vslot.scrollIntoView({ block: "center" });
        }
        // 가입 인사는 인증 없이 받는다(2026-12-24). 서버가 인증을 요구하면 그때 상자를 보여 준다
        if (ME.verified === false && !(selB.value === "free" && selC.value === GREET_CAT)) { askVerify(); return; }
        vslot.textContent = "";
        busy(btn, true, "저장 중…"); out.hidden = true;
        var rowU = { title: t, body: bd, category: selC.value }, rowI = { board: selB.value, category: selC.value, title: t, body: bd, author_id: ME.id };
        var metaOut = isJob ? mt : {};
        if (imgs.length) metaOut.images = imgs.slice();
        // 사진이 없고 원래도 없던 일반 글은 meta 를 보내지 않는다(예전 DB에서도 그대로 동작)
        if (isJob || imgs.length || imgs0.length) { rowU.meta = metaOut; rowI.meta = metaOut; }
        var req = post ? sb.from("posts").update(rowU).eq("id", post.id).select("id") : sb.from("posts").insert(rowI).select("id");
        req.then(function (r) {
          var row = r.data && r.data[0];
          if (r.error && needVerify(r.error)) { busy(btn, false, post ? "수정 저장" : "등록"); askVerify(); return; }
          if (r.error || !row) { out.textContent = r.error ? msg(r.error) : ERR.NOT_ALLOWED; out.hidden = false; busy(btn, false, post ? "수정 저장" : "등록"); return; }
          draft(key, null);
          // 수정하면서 뺀 사진은 저장이 끝난 뒤에 지운다(실패해도 글은 이미 저장됨)
          var gone = imgs0.filter(function (x) { return imgs.indexOf(x) < 0; });
          var done = function () { location.href = url("view", { id: row.id }); };
          if (gone.length) sb.storage.from(IMG_BUCKET).remove(gone).then(done, done); else done();
        }, function (e) { out.textContent = msg(e) + " 작성하던 내용은 이 브라우저에 임시 저장되어 있습니다."; out.hidden = false; busy(btn, false, post ? "수정 저장" : "등록"); });
      } },
        h("div", { class: "cm-row2" }, field("게시판", selB), field("분류", selC)), indSel, shareNote, jbox, field("제목", title), field("내용", body),
        h("p", { class: "cm-cnt" }, privHint, cnt), imgBox, out, vslot,
        h("p", { class: "hint cm-wfoot" }, "게시 닉네임 ", h("b", null, ME.nickname), " · ", h("a", { href: REL + "board/rules/", target: "_blank" }, "이용수칙"), " · 작성 중인 내용은 이 브라우저에 임시 저장"),
        h("p", { class: "btns cm-wbtns" }, btn, h("a", { class: "btn btn-ghost", href: post ? url("view", { id: post.id }) : url("", { b: b }) }, "취소"))));
    }
    if (!id) return form(null);
    loading();
    sb.from("posts").select("*").eq("id", id).is("deleted_at", null).maybeSingle().then(function (r) {
      if (r.error) return show(note(msg(r.error), "err"));
      if (!r.data || r.data.author_id !== ME.id) return show(note("본인이 쓴 글만 수정할 수 있습니다.", "err"), h("p", { class: "btns" }, h("a", { class: "btn btn-ghost", href: url("") }, "목록으로")));
      form(r.data);
    });
  }

  // ---------------------------------------------------------------- 로그인·가입·내 계정
  function field(label, input, hint) { return h("label", { class: "cm-f" }, h("span", null, label), input, hint ? h("small", { class: "hint" }, hint) : null); }
  // 비밀번호 확인 칸: 두 번 입력해 오타를 막는다. 다르면 칸 아래에 바로 알려 주고 제출을 막는다.
  function pwConfirm(pw) {
    var c = h("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true }), m = h("small", { class: "cm-pwm", "aria-live": "polite" });
    function chk() {
      var same = c.value === pw.value;
      c.setCustomValidity(c.value && !same ? "비밀번호가 서로 다릅니다." : "");
      m.textContent = !c.value ? "" : same ? "비밀번호가 일치합니다." : "비밀번호가 서로 다릅니다.";
      m.className = "cm-pwm" + (c.value ? (same ? " ok" : " no") : "");
      return same;
    }
    pw.addEventListener("input", chk); c.addEventListener("input", chk);
    return { el: h("label", { class: "cm-f" }, h("span", null, "비밀번호 확인"), c, m), same: chk, input: c };
  }
  function pageAccount() {
    setHead(ME ? "마이페이지" : "로그인");
    var here = location.origin + location.pathname;
    function result(out, text, ok) { out.textContent = text; out.className = "cm-note " + (ok ? "cm-ok" : "cm-err"); out.hidden = false; }
    // 2026-11-27 보안: "/\\evil.example" 같은 주소가 외부로 나가던 것 — 같은 사이트 주소일 때만 이동
    function goNext() { var n = qs("next"), u = null; try { u = n && n.charAt(0) === "/" ? new URL(n, location.origin) : null; } catch (e) { u = null; } location.href = u && u.origin === location.origin && !/[\\\s]/.test(n) ? u.pathname + u.search + u.hash : url(""); }

    if (RECOVERY) {
      var np = h("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true }), o0 = h("p", { hidden: true }), b0 = h("button", { type: "submit", class: "btn" }, "비밀번호 변경"), c0 = pwConfirm(np);
      return show(h("form", { class: "cm-form cm-auth", onsubmit: function (ev) {
        ev.preventDefault(); if (!c0.same()) { c0.input.focus(); return result(o0, "비밀번호가 서로 다릅니다. 다시 확인해 주세요."); } busy(b0, true);
        sb.auth.updateUser({ password: np.value }).then(function (r) { busy(b0, false); if (r.error) return result(o0, msg(r.error)); RECOVERY = false; result(o0, "비밀번호를 바꿨습니다.", true); setTimeout(function () { location.href = url(""); }, 900); });
      } }, h("h2", { class: "h-sm" }, "새 비밀번호 설정"), field("새 비밀번호", np, "8자 이상"), c0.el, o0, h("p", { class: "btns" }, b0)));
    }

    if (ARRIVE === "signup" && ME) {
      ARRIVE = "";
      return show(h("div", { class: "cm-auth cm-welcome" },
        h("img", { src: REL + "assets/img/ico/cheer.webp", width: "96", height: "96", alt: "" }),
        h("h2", { class: "h-sm" }, "가입이 완료되었습니다"),
        h("p", { class: "cm-note cm-ok" }, "이메일 인증이 끝났습니다. ", h("b", null, ME.nickname), " 님으로 로그인되어 있어 다시 로그인할 필요가 없습니다."),
        welcomeNext(),
        h("p", { class: "cm-alt" }, h("a", { href: url("account") }, "마이페이지(닉네임·비밀번호 변경)"))));
    }
    if (ME) {
      var nn = h("input", { type: "text", maxlength: "12", required: true, value: ME.nickname }), o1 = h("p", { hidden: true }), b1 = h("button", { type: "submit", class: "btn btn-ghost" }, "닉네임 변경");
      var pw = h("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true }), o2 = h("p", { hidden: true }), b2 = h("button", { type: "submit", class: "btn btn-ghost" }, "비밀번호 변경"), c2 = pwConfirm(pw);
      var o3 = h("p", { hidden: true }), susBox = h("p", { class: "cm-note cm-err", role: "status", hidden: true });
      var admBox = null;
      if (ME.role === "admin") {
        var admSum = h("p", { class: "cm-admbox-s" }, "오늘 현황을 불러오는 중…");
        admBox = h("div", { class: "cm-admbox" }, h("div", null, h("b", null, "운영자 계정입니다"), admSum), h("a", { class: "btn btn-sm", href: url("admin") }, "운영 관리 열기"));
        sb.rpc("admin_stats", {}).then(function (r) {
          var x = r && r.data;
          admSum.textContent = x ? "오늘 방문자 " + x.visitors_today + "명 · 가입 " + x.joins_today + "명 · 처리할 신고 " + x.open_reports + "건" : "방문자 수, 가입자, 신고, 회원 정지·강제 탈퇴를 관리합니다.";
        }, function () { admSum.textContent = "방문자 수, 가입자, 신고, 회원 정지·강제 탈퇴를 관리합니다."; });
      }
      sb.from("suspensions").select("until,reason").eq("user_id", ME.id).maybeSingle().then(function (r) {
        var x = r && r.data; if (!x || (x.until && new Date(x.until) <= new Date())) return;
        susBox.textContent = "글쓰기가 정지된 상태입니다. 기간: " + (x.until ? when(x.until, true) + "까지" : "기한 없음") + " · 사유: " + x.reason + " — 이의가 있으면 문의 창구로 알려 주세요.";
        susBox.hidden = false;
      }, function () {});
      // 2026-12-20 내 활동: 내가 쓴 글·댓글(최근 10개)
      var act = h("div", { class: "cm-act" }, h("p", { class: "cm-load", role: "status" }, "불러오는 중…"));
      Promise.all([
        sb.from("posts").select("id,board,title,created_at,comment_count").eq("author_id", ME.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(10),
        sb.from("comments").select("id,body,created_at,post_id,post:posts(id,title,deleted_at)").eq("author_id", ME.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(10)
      ]).then(function (rr) {
        var ps = rr[0].data || [], cs = ((rr[1].data) || []).filter(function (c) { return c.post && !c.post.deleted_at; });
        function list(rows, f) { return rows.length ? h("ul", { class: "cm-act-l" }, rows.map(f)) : h("p", { class: "hint" }, "아직 없습니다."); }
        var pane = h("div"), cur = "p";
        var tb = h("div", { class: "cm-act-t", role: "tablist" });
        function draw() {
          tb.textContent = ""; pane.textContent = "";
          [["p", "내 글 " + ps.length], ["c", "내 댓글 " + cs.length]].forEach(function (x) { add(tb, h("button", { type: "button", role: "tab", "aria-selected": String(cur === x[0]), onclick: function () { cur = x[0]; draw(); } }, x[1])); });
          add(pane, cur === "p" ? list(ps, function (x) { return h("li", null, h("a", { href: url("view", { id: x.id }) }, h("span", { class: "cm-act-1" }, x.title + (x.comment_count ? " [" + x.comment_count + "]" : "")), h("span", { class: "cm-act-2" }, BOARDS[x.board] + " · " + when(x.created_at)))); })
            : list(cs, function (c) { return h("li", null, h("a", { href: url("view", { id: c.post_id }) + "#c" + c.id }, h("span", { class: "cm-act-1" }, String(c.body || "").replace(/\s+/g, " ").slice(0, 70)), h("span", { class: "cm-act-2" }, c.post.title + " · " + when(c.created_at)))); }));
        }
        draw(); act.textContent = ""; add(act, [tb, pane]);
      }, function () { act.textContent = ""; });
      return show(h("div", { class: "cm-auth" },
        susBox, admBox, h("h2", { class: "h-sm" }, "내 활동"), act, h("p", { class: "cm-note" }, "이메일 ", h("b", null, ME.email), " · 이메일은 다른 회원에게 보이지 않습니다."),
        h("form", { class: "cm-form", onsubmit: function (ev) {
          ev.preventDefault(); busy(b1, true);
          sb.rpc("set_nickname", { p: nn.value.trim() }).then(function (r) { busy(b1, false); result(o1, r.error ? msg(r.error) : "닉네임을 바꿨습니다.", !r.error); });
        } }, field("닉네임", nn, "한글·영문·숫자·밑줄 2~12자 · 바꿔도 이미 쓴 글에는 쓸 당시 닉네임이 남습니다"), o1, h("p", { class: "btns" }, b1)),
        h("form", { class: "cm-form", onsubmit: function (ev) {
          ev.preventDefault(); if (!c2.same()) { c2.input.focus(); return result(o2, "비밀번호가 서로 다릅니다. 다시 확인해 주세요."); } busy(b2, true);
          sb.auth.updateUser({ password: pw.value }).then(function (r) { busy(b2, false); if (!r.error) { pw.value = ""; c2.input.value = ""; c2.same(); } result(o2, r.error ? msg(r.error) : "비밀번호를 바꿨습니다.", !r.error); });
        } }, field("새 비밀번호", pw, "8자 이상"), c2.el, o2, h("p", { class: "btns" }, b2)),
        // 2026-12-02 작성 내용 백업 — 작성 도구 데이터는 계정이 아니라 브라우저에 있어 로그인해도 다른 기기로 따라오지 않는다
        h("div", { class: "cm-form" }, h("h3", { class: "h-sm" }, "작성 내용 백업"),
          h("p", { class: "hint" }, "작성 도구에 쓴 내용(보관함 일지·결재란·사진)은 회원 계정이 아니라 이 기기 브라우저에 저장됩니다. 로그인해도 다른 기기로 따라오지 않으니, 기기를 바꿀 때는 백업 파일로 옮기세요."),
          (function () { var bi = window.ADoc && ADoc.backupInfo && ADoc.backupInfo(); return bi ? h("p", { class: "hint" }, bi.at ? "마지막 백업: " + ADoc.backupWhen(bi.at) + (bi.changed ? " · 그 뒤 고친 작성기 " + bi.changed + "개" : "") : "이 브라우저에서는 아직 백업한 적이 없습니다.") : null; })(),
          h("p", { class: "btns" }, h("button", { type: "button", class: "btn btn-ghost", "data-mydata": "" }, "백업 받기 · 불러오기"))),
        h("div", { class: "cm-form cm-danger" }, h("h3", { class: "h-sm" }, "회원 탈퇴"),
          h("p", { class: "hint" }, "탈퇴하면 계정과 이메일이 바로 삭제되며 되돌릴 수 없습니다. 쓴 글과 댓글은 지워지지 않고 작성자가 '탈퇴한 회원'으로 바뀝니다(글에 붙인 사진도 함께 남고, 글에 붙지 않은 사진은 지웁니다). 지우고 싶은 글은 탈퇴 전에 직접 삭제하세요."), o3,
          h("p", { class: "btns" }, h("button", { type: "button", class: "btn btn-ghost", onclick: function () {
            if (window.prompt("탈퇴하려면 '탈퇴'라고 입력하세요.") !== "탈퇴") return;
            cleanMyPhotos().then(function () { return sb.rpc("delete_my_account"); }).then(function (r) { if (r.error) return result(o3, msg(r.error)); sb.auth.signOut().then(function () { location.href = url(""); }, function () { location.href = url(""); }); });
          } }, "회원 탈퇴")))));
    }

    var mode = qs("mode") === "join" ? "join" : qs("mode") === "reset" ? "reset" : "login";
    // 어디서 넘어왔는지에 맞춰 왜 로그인이 필요한지 한 줄로 알려 준다
    function why() {
      var n = qs("next"), t = "";
      if (/board\/write\/.*b=job/.test(n)) t = !JOB_POST ? "" : "채용공고는 회원이면 누구나 무료로 등록할 수 있습니다. 로그인하거나 무료로 가입해 주세요.";
      else if (/board\/write\/.*b=qna/.test(n)) t = "질문은 회원이면 누구나 올릴 수 있습니다. 로그인하거나 무료로 가입해 주세요.";
      else if (/board\/write\//.test(n)) t = "글쓰기는 회원이면 누구나 할 수 있습니다. 로그인하거나 무료로 가입해 주세요.";
      else if (/board\/view\//.test(n)) t = "댓글·신고는 로그인한 뒤에 할 수 있습니다.";
      return t ? h("p", { class: "cm-why" }, t) : null;
    }
    function sw(m, text) { return h("a", { href: url("account", { mode: m === "login" ? "" : m, next: qs("next") }) }, text); }
    var email = h("input", { type: "email", autocomplete: "email", required: true, maxlength: "120" }), out = h("p", { hidden: true });
    if (ARRIVE === "error") {   // 만료됐거나 이미 쓴 인증 링크
      ARRIVE = ""; mode = "login";
      out.textContent = "인증 링크가 만료되었거나 이미 사용된 링크입니다. 인증을 이미 마쳤다면 아래에서 로그인하세요. 로그인이 안 되면 회원가입을 다시 하면 인증 메일을 새로 받을 수 있습니다.";
      out.className = "cm-note cm-err"; out.hidden = false;
    }
    if (mode === "login") {
      var pw1 = h("input", { type: "password", autocomplete: "current-password", required: true }), bl = h("button", { type: "submit", class: "btn btn-block" }, "로그인");
      return show(h("form", { class: "cm-form cm-auth", onsubmit: function (ev) {
        ev.preventDefault(); busy(bl, true); out.hidden = true;
        sb.auth.signInWithPassword({ email: email.value.trim(), password: pw1.value }).then(function (r) { if (r.error) { busy(bl, false); return result(out, msg(r.error)); } goNext(); });
      } }, why(), h("h2", { class: "h-sm" }, "로그인"), field("이메일", email), field("비밀번호", pw1), out, h("p", { class: "btns" }, bl),
        h("p", { class: "cm-alt" }, sw("reset", "비밀번호 찾기")),
        h("div", { class: "cm-joinbox" }, h("p", null, h("b", null, "아직 회원이 아니신가요?"), LATER ? " 가입은 무료이고 바로 끝납니다. 이름·전화번호는 받지 않습니다." : " 가입은 무료이고 1분이면 됩니다. 이메일 인증만 하면 되고 이름·전화번호는 받지 않습니다."),
          h("a", { class: "btn btn-ghost btn-block", href: url("account", { mode: "join", next: qs("next") }) }, "무료 회원가입"))));
    }
    if (mode === "reset") {
      var br = h("button", { type: "submit", class: "btn btn-block" }, "재설정 메일 보내기");
      return show(h("form", { class: "cm-form cm-auth", onsubmit: function (ev) {
        ev.preventDefault(); busy(br, true);
        sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: here }).then(function (r) { busy(br, false); result(out, r.error ? msg(r.error) : "가입된 이메일이면 비밀번호 재설정 메일을 보냈습니다. 메일함(스팸함 포함)을 확인하세요.", !r.error); });
      } }, h("h2", { class: "h-sm" }, "비밀번호 찾기"), field("가입한 이메일", email), out, h("p", { class: "btns" }, br), h("p", { class: "cm-alt" }, sw("login", "로그인으로"))));
    }
    var nk = h("input", { type: "text", maxlength: "12", required: true, autocomplete: "nickname" }), pw2 = h("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true });
    var ag1 = h("input", { type: "checkbox", required: true }), ag2 = h("input", { type: "checkbox", required: true }), ag3 = h("input", { type: "checkbox", required: true }), bj = h("button", { type: "submit", class: "btn btn-block" }, LATER ? "가입하기" : "인증 메일 받기"), cj = pwConfirm(pw2);
    show(h("form", { class: "cm-form cm-auth", onsubmit: function (ev) {
      ev.preventDefault(); out.hidden = true;
      if (!cj.same()) { cj.input.focus(); return result(out, "비밀번호가 서로 다릅니다. 다시 확인해 주세요."); }
      var n = nk.value.trim();
      if (!/^[0-9A-Za-z가-힣_]{2,12}$/.test(n)) return result(out, ERR.NICKNAME_INVALID);
      busy(bj, true);
      sb.rpc("nickname_available", { p: n }).then(function (r) {
        if (r.error) throw r.error;
        if (!r.data) { busy(bj, false); result(out, n.length < 2 ? ERR.NICKNAME_INVALID : "이미 쓰고 있거나 쓸 수 없는 닉네임입니다."); return null; }
        return sb.auth.signUp({ email: email.value.trim(), password: pw2.value, options: { data: { nickname: n }, emailRedirectTo: here } });
      }).then(function (r) {
        if (!r) return;
        busy(bj, false);
        if (r.error) return result(out, msg(r.error));
        if (r.data && r.data.session) {
          if (qs("next")) return goNext();
          return loadMe().then(function () {
            show(h("div", { class: "cm-auth cm-welcome" },
              h("img", { src: REL + "assets/img/ico/cheer.webp", width: "96", height: "96", alt: "" }),
              h("h2", { class: "h-sm" }, "가입이 완료되었습니다"),
              h("p", { class: "cm-note cm-ok" }, h("b", null, (ME && ME.nickname) || n), " 님으로 로그인되었습니다."),
              welcomeNext()));
          });
        }
        result(out, "인증 메일을 보냈습니다. 메일의 링크를 누르면 가입이 끝납니다. 메일이 안 보이면 스팸함을 확인하세요. 이미 가입한 이메일이라면 메일이 가지 않으니 로그인하거나 비밀번호 찾기를 이용하세요.", true);
      }).catch(function (e) { busy(bj, false); result(out, msg(e)); });
    } }, why(), h("h2", { class: "h-sm" }, "무료 회원가입"),
      h("p", { class: "hint" }, LATER ? "누구나 무료로 바로 가입합니다. 이름·전화번호는 받지 않습니다. 질문·자료 글을 처음 쓸 때만 이메일 인증을 한 번 합니다." : "누구나 무료로 가입합니다. 이름·전화번호는 받지 않고 이메일 인증만 하면 됩니다."),
      field("이메일", email, LATER ? "로그인과 글쓰기 전 1회 인증에 씁니다 · 다른 회원에게 보이지 않습니다" : "인증 메일을 받을 주소 · 다른 회원에게 보이지 않습니다"), field("비밀번호", pw2, "8자 이상"), cj.el, field("닉네임", nk, "한글·영문·숫자·밑줄 2~12자 · 글에 공개됩니다"),
      h("label", { class: "cm-chk" }, ag1, h("span", null, h("a", { href: REL + "board/rules/", target: "_blank" }, "게시판 이용수칙"), "에 동의합니다. (필수)")),
      h("div", { class: "cm-consent" }, h("b", null, "개인정보 수집·이용 안내"),
        h("ul", null, h("li", null, "수집 항목: 이메일 주소, 비밀번호(암호화 저장), 닉네임"), h("li", null, "이용 목적: 본인 확인(인증 메일), 로그인, 글·댓글 작성자 표시, 이용 제한 등 운영 조치"),
          h("li", null, "보유 기간: 회원 탈퇴 시까지(탈퇴하면 바로 삭제)"), h("li", null, "동의하지 않을 수 있으며, 그 경우 가입과 글쓰기를 할 수 없습니다. 읽기와 작성 도구는 가입 없이 쓸 수 있습니다.")),
        h("p", null, "처리 위탁·국외 보관 등 자세한 내용은 ", h("a", { href: REL + "privacy/", target: "_blank" }, "개인정보 처리방침"), "에 있습니다.")),
      h("label", { class: "cm-chk" }, ag3, h("span", null, "위 개인정보 수집·이용에 동의합니다. (필수)")),
      h("label", { class: "cm-chk" }, ag2, h("span", null, "만 14세 이상입니다. (필수)")),
      out, h("p", { class: "btns" }, bj), h("p", { class: "cm-alt" }, "이미 회원이면 ", sw("login", "로그인"))));
  }

  // ---------------------------------------------------------------- 운영 관리 (운영자 전용 · 권한은 서버 함수가 다시 확인한다)
  function pageAdmin() {
    document.title = "운영 관리 | " + document.title.split(" | ").pop();
    if (!ME) { location.href = url("account", { next: location.pathname + location.search }); return; }
    if (ME.role !== "admin") return show(note("운영자만 볼 수 있는 화면입니다.", "err"), h("p", { class: "btns" }, h("a", { class: "btn btn-ghost", href: url("") }, "게시판으로")));
    var TABS = [["stats", "현황"], ["reports", "신고"], ["members", "회원"], ["deleted", "숨김·삭제"], ["log", "처리 기록"], ["access", "접속 기록"], ["backup", "백업"]];
    var tab = TABS.some(function (t) { return t[0] === qs("tab"); }) ? qs("tab") : "stats", box = h("div", { class: "cm-adm-body" });
    function go(t, extra) { var p = { tab: t }; for (var k in extra || {}) p[k] = extra[k]; history.replaceState(null, "", url("admin", p)); tab = t; draw(); }
    function head() {
      return h("div", { class: "cm-top" }, h("div", { class: "seg cm-tabs", role: "group", "aria-label": "운영 관리" },
        TABS.map(function (t) { return h("button", { type: "button", class: "cm-tab", "aria-pressed": String(t[0] === tab), onclick: function () { go(t[0]); } }, t[1]); })));
    }
    function fail(e) {
      var m = String((e && e.message) || "");
      box.textContent = "";
      add(box, /could not find the function|does not exist|schema cache/i.test(m)
        ? note("운영 관리 기능을 준비하고 있습니다. Supabase SQL Editor 에서 supabase/admin.sql 을 한 번 실행해야 합니다.", "err") : note(msg(e), "err"));
    }
    function call(name, args, confirmText, after) {
      if (confirmText && !window.confirm(confirmText)) return;
      sb.rpc(name, args || {}).then(function (r) { if (r.error) window.alert(msg(r.error)); else (after || draw)(); }, function (e) { window.alert(msg(e)); });
    }
    function table(heads, rows, empty) {
      if (!rows.length) return h("div", { class: "empty" }, h("p", null, empty));
      return h("div", { class: "cm-tblw" }, h("table", { class: "cm-tbl cm-adm-t" }, h("thead", null, h("tr", null, heads.map(function (x) { return h("th", { scope: "col" }, x); }))), h("tbody", null, rows)));
    }
    function link(r) { return r.post_id ? h("a", { href: url("view", { id: r.post_id }), target: "_blank", rel: "noopener" }, r.title || "(제목 없음)") : (r.title || "(삭제되어 볼 수 없음)"); }
    function load(name, args, render) {
      box.textContent = ""; add(box, h("p", { class: "cm-load", role: "status" }, "불러오는 중…"));
      sb.rpc(name, args || {}).then(function (r) { if (r.error) return fail(r.error); box.textContent = ""; add(box, render(r.data || [])); }, fail);
    }
    // 유입 사이트를 경로별로 묶는다
    function refGroups(refs) {
      var o = { "네이버 검색": 0, "네이버 블로그": 0, "구글 검색": 0, "빙·다음 검색": 0, "그 밖": 0 };
      (refs || []).forEach(function (x) {
        var r = x.ref || "", k = /blog\.naver\.com$/.test(r) ? "네이버 블로그" : /search\.naver\.com$/.test(r) ? "네이버 검색" : /^(www\.)?google\./.test(r) ? "구글 검색" : /bing\.com$|search\.daum\.net$/.test(r) ? "빙·다음 검색" : "그 밖";
        o[k] += +x.n || 0;
      });
      return o;
    }
    function drawStats() {
      load("admin_stats", {}, function (s) {
        function tile(label, v, sub, to) {
          var kids = [h("span", { class: "cm-tile-l" }, label), h("b", { class: "cm-tile-v" }, String(v)), sub ? h("span", { class: "cm-tile-s" }, sub) : null];
          return to ? h("button", { type: "button", class: "cm-tile", onclick: to }, kids) : h("div", { class: "cm-tile" }, kids);
        }
        var days = s.days || [];
        // 2026-11-30: 화면별 이용(최근 7일) — supabase/pagestats.sql 을 실행해야 보인다
        var pbox = h("div", { class: "cm-pstats" }, h("p", { class: "hint" }, "화면별 이용 집계를 불러오는 중…"));
        sb.rpc("admin_page_stats", { p_days: 7 }).then(function (r) {
          pbox.textContent = "";
          if (r.error || !r.data) { add(pbox, [h("p", { class: "hint" }, "화면별 이용 집계가 아직 없습니다. Supabase SQL Editor 에서 supabase/pagestats.sql 을 한 번 실행하면 이 자리에 보입니다.")]); return; }
          var p = r.data, lnk = function (path) { return h("a", { href: CFG.root + path, target: "_blank", rel: "noopener" }, "/" + path); };
          // 2026-11-30: 많이 받은 파일(최근 30일) — 자료실 '인기순'과 같은 집계
          var dbox = h("div", null, h("p", { class: "hint" }, "내려받기 집계를 불러오는 중…"));
          sb.rpc("public_file_downloads", { p_days: 30 }).then(function (d) {
            dbox.textContent = "";
            var rows = (!d.error && Array.isArray(d.data)) ? d.data.slice(0, 20) : [];
            add(dbox, [h("h3", { class: "h-sm", style: "margin:18px 0 8px" }, "많이 받은 파일 (최근 30일)"),
              table(["파일", "받기"], rows.map(function (x) { return h("tr", null, h("td", null, lnk(x.path)), h("td", null, String(x.n))); }), d.error ? "집계를 불러오지 못했습니다(pagestats.sql 최신본 실행 필요)." : "기록이 없습니다.")]);
          }, function () { dbox.textContent = "내려받기 집계를 불러오지 못했습니다."; });
          // 2027-01-01: 검색·블로그 유입을 직전 7일과 비교 — 한 곳이 절반 넘게 줄면 표시(12/17 구글 유입 급감을 2주 뒤에야 알았음)
          var cbox = h("div", null, h("p", { class: "hint" }, "유입 비교를 불러오는 중…"));
          sb.rpc("admin_page_stats", { p_days: 14 }).then(function (r2) {
            cbox.textContent = "";
            if (r2.error || !r2.data) { add(cbox, h("p", { class: "hint" }, "유입 비교를 불러오지 못했습니다.")); return; }
            var now = refGroups(p.refs), all = refGroups(r2.data.refs);
            add(cbox, [h("h3", { class: "h-sm", style: "margin:18px 0 8px" }, "어디서 왔나 — 직전 7일과 비교"),
              table(["경로", "최근 7일", "직전 7일", "변화"], Object.keys(all).map(function (k) {
                var a = now[k] || 0, b = Math.max(0, all[k] - a), pct = b ? Math.round((a - b) / b * 100) : null, drop = b >= 30 && a < b / 2;
                return h("tr", null, h("td", null, k), h("td", null, String(a)), h("td", null, String(b)), h("td", null, pct == null ? "–" : (pct > 0 ? "+" : "") + pct + "%" + (drop ? " · 확인 필요" : "")));
              }), "기록이 없습니다."),
              h("p", { class: "src-note" }, "최근 7일에는 오늘(집계 중)이 들어갑니다. 연휴가 낀 주는 줄어 보입니다. 구글이나 네이버가 '확인 필요'면 서치콘솔·서치어드바이저에서 색인과 알림을 확인하세요.")]);
          }, function () { cbox.textContent = "유입 비교를 불러오지 못했습니다."; });
          var sum = (p.days || []).reduce(function (a, d) { return [a[0] + (+d.views || 0), a[1] + (+d.prints || 0)]; }, [0, 0]);
          add(pbox, [
            h("h3", { class: "h-sm", style: "margin:18px 0 8px" }, "화면별 이용 (최근 7일 · 화면 열림 " + sum[0] + " · 인쇄 " + sum[1] + ")"),
            table(["많이 본 화면", "열림"], (p.pages || []).map(function (x) { return h("tr", null, h("td", null, lnk(x.path)), h("td", null, String(x.n))); }), "기록이 없습니다."),
            cbox,
            h("h3", { class: "h-sm", style: "margin:18px 0 8px" }, "유입 사이트"),
            table(["사이트", "열림"], (p.refs || []).map(function (x) { return h("tr", null, h("td", null, x.ref), h("td", null, String(x.n))); }), "기록이 없습니다(직접 방문·즐겨찾기는 빠짐)."),
            h("h3", { class: "h-sm", style: "margin:18px 0 8px" }, "많이 인쇄한 화면"),
            table(["화면", "인쇄"], (p.prints || []).map(function (x) { return h("tr", null, h("td", null, lnk(x.path)), h("td", null, String(x.n))); }), "기록이 없습니다."),
            dbox,
            h("p", { class: "src-note" }, "같은 탭에서 같은 화면은 한 번만 셉니다. 방문자를 구분하는 값은 저장하지 않으며, 추적 거부(Do Not Track·GPC)를 켠 브라우저는 세지 않습니다.")]);
        }, function () { pbox.textContent = "화면별 이용 집계를 불러오지 못했습니다."; });
        var bkAge = backupAgeDays(), bkNote = (bkAge == null || bkAge > 7)
          ? h("p", { class: "cm-adm-bar" }, h("span", { class: "hint" }, bkAge == null ? "게시판 백업을 받은 기록이 없습니다." : "게시판 백업이 " + bkAge + "일 전입니다."), h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () { go("backup"); } }, "백업 받기")) : null;
        return [bkNote, h("div", { class: "cm-tiles" },
            tile("오늘 방문자", s.visitors_today, "어제 " + s.visitors_yesterday + "명"),
            tile("오늘 가입", s.joins_today, "전체 회원 " + s.members + "명", function () { go("members"); }),
            tile("오늘 글 · 댓글", s.posts_today + " · " + s.comments_today),
            tile("처리할 신고", s.open_reports, "정지 중 " + s.suspended + "명", function () { go("reports"); })),
          h("h3", { class: "h-sm", style: "margin:18px 0 8px" }, "최근 14일"),
          table(["날짜", "방문자", "가입", "글", "댓글"], days.map(function (d) {
            return h("tr", null, h("td", { class: "cm-meta" }, d.day + (d.day === s.today ? " (오늘)" : "")), h("td", null, String(d.visitors) + (d.day < "2026-12-27" ? " (로봇 포함)" : "")), h("td", null, String(d.joins)), h("td", null, String(d.posts)), h("td", null, String(d.comments)));
          }), "기록이 없습니다."),
          h("p", { class: "src-note" }, "2026-12-27부터 검색 로봇을 빼고, 화면을 만지거나 8초 넘게 본 방문만 셉니다(그 전 숫자는 로봇이 섞여 실제보다 큽니다). 방문자는 하루에 한 번, 그날만 쓰는 임의 번호로 셉니다(같은 사람이 PC와 휴대폰으로 오면 2명). 누가 방문했는지는 기록하지 않습니다. 날짜는 한국 시간 기준이며, 이 기능을 켠 날부터 집계됩니다."), pbox];
      });
    }
    function kick(m) {
      var why = window.prompt(m.nickname + " 님을 강제 탈퇴시킵니다. 계정이 바로 삭제되며 되돌릴 수 없습니다.\n\n사유를 적어 주세요(2~200자, 처리 기록에 남습니다).", ""); if (why == null) return;
      if (why.trim().length < 2) return window.alert(ERR.REASON_REQUIRED);
      var purge = window.confirm("이 회원이 쓴 글·댓글도 함께 가릴까요?\n\n[확인] 글·댓글도 가림 (3개월 뒤 완전 삭제)\n[취소] 글은 남김 (작성자가 '탈퇴한 회원'으로 표시)");
      var block = window.confirm("같은 이메일로 다시 가입하지 못하게 막을까요?\n\n[확인] 재가입 차단\n[취소] 차단하지 않음");
      if (!window.confirm("마지막 확인: " + m.nickname + " 님을 강제 탈퇴시킵니다.\n· 글·댓글: " + (purge ? "함께 가림" : "남김") + "\n· 재가입: " + (block ? "차단" : "허용") + "\n\n진행할까요?")) return;
      call("admin_delete_user", { p_user: m.id, p_reason: why.trim(), p_purge: purge, p_block: block });
    }
    function drawReports() {
      var open = qs("done") !== "1";
      load("admin_reports", { p_open: open }, function (rows) {
        return [h("p", { class: "cm-adm-bar" }, h("button", { type: "button", class: "chip", "aria-pressed": String(open), onclick: function () { go("reports"); } }, "처리 전"),
          h("button", { type: "button", class: "chip", "aria-pressed": String(!open), onclick: function () { go("reports", { done: "1" }); } }, "처리 완료"),
          h("span", { class: "hint" }, "같은 글·댓글에 들어온 신고는 한 줄로 묶어 보여 줍니다.")),
          table(["대상", "신고 사유", "작성자", "신고", open ? "조치" : "처리"], rows.map(function (r) {
            var kind = r.target_type === "post" ? "글" : "댓글";
            return h("tr", null,
              h("td", null, h("span", { class: "cm-cat" }, kind), " ", link(r), r.gone ? h("span", { class: "cm-st cm-st-wait" }, "삭제됨") : null, h("p", { class: "cm-adm-snip" }, r.snippet || "")),
              h("td", null, r.reasons), h("td", null, r.author || "탈퇴한 회원"),
              h("td", { class: "cm-meta" }, r.n + "건 · ", h("time", { datetime: r.last_at }, when(r.last_at))),
              open ? h("td", { class: "cm-adm-acts" },
                !r.gone ? h("button", { type: "button", class: "btn btn-sm", onclick: function () {
                  call(r.target_type === "post" ? "delete_post" : "delete_comment", { p_id: r.target_id }, "이 " + kind + "을 삭제할까요? (3개월 안에는 복구할 수 있습니다)", function () { call("admin_handle_report", { p_type: r.target_type, p_id: r.target_id, p_note: "삭제" }); });
                } }, "삭제") : null,
                h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () {
                  var n = window.prompt("처리 메모 (예: 문제없음, 경고함)", r.gone ? "삭제됨" : "문제없음"); if (n == null) return;
                  call("admin_handle_report", { p_type: r.target_type, p_id: r.target_id, p_note: n });
                } }, r.gone ? "처리 완료" : "문제없음"),
                r.author_id ? h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () { go("members", { q: r.author }); } }, "작성자 관리") : null)
              : h("td", { class: "cm-meta" }, (r.handled_note || "") + " · ", h("time", { datetime: r.handled_at }, when(r.handled_at))));
          }), open ? "처리할 신고가 없습니다." : "처리한 신고가 없습니다.")];
      });
    }
    function suspend(m) {
      var d = window.prompt(m.nickname + " 님의 글쓰기를 며칠 동안 정지할까요?\n숫자(예: 7, 30)를 적거나, 기한 없이 정지하려면 0을 적으세요.", "7");
      if (d == null) return;
      d = parseInt(d, 10); if (isNaN(d) || d < 0 || d > 3650) return window.alert(ERR.BAD_DAYS);
      var why = window.prompt("정지 사유 (회원 본인에게 보입니다 · 2~200자)", ""); if (why == null) return;
      if (why.trim().length < 2) return window.alert(ERR.REASON_REQUIRED);
      call("admin_suspend", { p_user: m.id, p_days: d === 0 ? null : d, p_reason: why.trim() });
    }
    function drawMembers() {
      var q = qs("q").slice(0, 20), only = qs("sus") === "1";
      load("admin_members", { p_q: q, p_only_suspended: only }, function (rows) {
        var inp = h("input", { type: "search", name: "q", value: q, placeholder: "닉네임 검색", "aria-label": "닉네임 검색", maxlength: "20" });
        return [h("div", { class: "cm-adm-bar" },
          h("form", { class: "cm-search", role: "search", onsubmit: function (ev) { ev.preventDefault(); go("members", { q: inp.value.trim(), sus: only ? "1" : "" }); } }, inp, h("button", { type: "submit", class: "btn btn-sm btn-ghost" }, "검색")),
          h("button", { type: "button", class: "chip", "aria-pressed": String(only), onclick: function () { go("members", { q: q, sus: only ? "" : "1" }); } }, "정지 중인 회원만"),
          h("span", { class: "hint" }, "가입일 최신순 200명까지. 이메일은 앞 두 글자만 보입니다(전체 주소는 Supabase 대시보드).")),
          table(["닉네임", "이메일(일부)", "가입 · 최근 로그인", "글·댓글", "신고 받음", "상태", "조치"], rows.map(function (m) {
            return h("tr", null,
              h("td", null, h("b", null, m.nickname), m.role === "admin" ? h("span", { class: "cm-st cm-st-ans" }, "운영자") : null),
              h("td", { class: "cm-meta" }, m.email || "", m.verified === false ? h("span", { class: "cm-st cm-st-wait" }, "미인증") : null),
              h("td", { class: "cm-meta" }, h("time", { datetime: m.created_at }, when(m.created_at, true)), h("br"), m.last_seen ? "로그인 " + when(m.last_seen, true) : "로그인 기록 없음"),
              h("td", { class: "cm-meta" }, m.posts + " · " + m.comments), h("td", { class: "cm-meta" }, String(m.reported)),
              h("td", null, m.suspended ? [h("span", { class: "cm-st cm-st-hot" }, "정지"), " ", h("span", { class: "cm-meta" }, (m.until ? when(m.until, true) + "까지" : "기한 없음")), h("p", { class: "cm-adm-snip" }, m.reason || "")] : "정상"),
              h("td", { class: "cm-adm-acts" }, m.role === "admin" ? null : [m.suspended
                ? h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () { call("admin_unsuspend", { p_user: m.id }, m.nickname + " 님의 정지를 해제할까요?"); } }, "정지 해제")
                : h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () { suspend(m); } }, "글쓰기 정지"),
                h("button", { type: "button", class: "btn btn-sm btn-ghost cm-danger-b", onclick: function () { kick(m); } }, "강제 탈퇴")]));
          }), q || only ? "조건에 맞는 회원이 없습니다." : "회원이 없습니다."),
          h("p", { class: "src-note" }, "정지된 회원은 글·댓글을 새로 쓰거나 고칠 수 없고, 읽기·자기 글 삭제·신고는 할 수 있습니다. 강제 탈퇴는 계정을 바로 삭제하며 되돌릴 수 없습니다.")];
      });
    }
    // 숨긴 글 모아 보기(삭제와 달리 기한 없이 남고, 해제하면 바로 다시 보인다)
    function hiddenBox() {
      var box = h("div", { class: "cm-adm-hid" });
      sb.from("posts").select("id,board,title,created_at,hidden_at," + NICKCOL + "author:profiles(nickname)").is("deleted_at", null).not("hidden_at", "is", null).order("hidden_at", { ascending: false }).limit(100).then(function (r) {
        if (r.error) return;
        add(box, [h("h3", { class: "h-sm" }, "숨긴 글 " + r.data.length), table(["게시판", "제목", "작성자", "숨긴 때", "조치"], r.data.map(function (x) {
          return h("tr", null, h("td", null, h("span", { class: "cm-cat" }, BOARDS[x.board])), h("td", null, h("a", { href: url("view", { id: x.id }) }, x.title)), h("td", null, nick(x)),
            h("td", { class: "cm-meta" }, h("time", { datetime: x.hidden_at }, when(x.hidden_at, true))),
            h("td", { class: "cm-adm-acts" }, h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () { call("admin_set_hidden", { p_id: x.id, p_on: false }, "이 글을 모든 방문자에게 다시 보이게 할까요?"); } }, "숨김 해제")));
        }), "숨긴 글이 없습니다.")]);
      });
      return box;
    }
    function drawDeleted() {
      load("admin_deleted", {}, function (rows) {
        return [table(["종류", "내용", "작성자", "삭제", "조치"], rows.map(function (r) {
          return h("tr", null, h("td", null, h("span", { class: "cm-cat" }, r.kind === "post" ? "글" : "댓글")),
            h("td", null, h("b", null, r.title || ""), h("p", { class: "cm-adm-snip" }, r.snippet || "")), h("td", null, r.author || "탈퇴한 회원"),
            h("td", { class: "cm-meta" }, h("time", { datetime: r.deleted_at }, when(r.deleted_at, true)), " · " + (r.by_self ? "본인" : "운영자")),
            h("td", { class: "cm-adm-acts" }, h("button", { type: "button", class: "btn btn-sm btn-ghost", onclick: function () { call("admin_restore", { p_kind: r.kind, p_id: r.id }, "이 " + (r.kind === "post" ? "글" : "댓글") + "을 다시 보이게 할까요?"); } }, "복구")));
        }), "삭제한 글·댓글이 없습니다."),
        hiddenBox(),
        h("p", { class: "src-note" }, "삭제한 글은 3개월 동안 운영자만 볼 수 있게 보관한 뒤 완전히 지워집니다. 본인이 지운 글을 복구할 때는 신중하게 판단하세요.")];
      });
    }
    function drawLog() {
      load("admin_logs", {}, function (rows) {
        return table(["일시", "운영자", "조치", "대상", "메모"], rows.map(function (r) {
          return h("tr", null, h("td", { class: "cm-meta" }, h("time", { datetime: r.created_at }, when(r.created_at, true))), h("td", null, r.admin || ""), h("td", null, h("b", null, r.action)), h("td", null, r.target), h("td", null, r.note));
        }), "아직 처리 기록이 없습니다.");
      });
    }
    function drawAccess() {
      load("admin_access_logs", {}, function (rows) {
        return [table(["일시", "운영자", "한 일", "내용", "접속 IP"], rows.map(function (r) {
          return h("tr", null, h("td", { class: "cm-meta" }, h("time", { datetime: r.at }, when(r.at, true))), h("td", null, r.admin || ""), h("td", null, r.what), h("td", null, r.detail), h("td", { class: "cm-meta" }, r.ip || "-"));
        }), "아직 기록이 없습니다."),
        h("p", { class: "src-note" }, "운영자가 회원 정보를 조회하거나 계정을 삭제한 기록입니다. 최근 200건만 보여 주며, 기록 자체는 지우지 않고 보관합니다. Supabase 대시보드에서 직접 본 기록은 여기에 남지 않습니다.")];
      });
    }
    // 2026-12-20: 게시판 백업 — 무료 요금제는 DB 백업을 내려받을 수 없어 운영자 브라우저가 JSON 으로 저장한다(supabase/backup.sql)
    var BK_KEY = "sp_board_backup_at";
    function lastBackup() { try { return localStorage.getItem(BK_KEY) || ""; } catch (e) { return ""; } }
    function backupAgeDays() { var t = Date.parse(lastBackup()); return isNaN(t) ? null : Math.floor((Date.now() - t) / 86400000); }
    function drawBackup() {
      box.textContent = "";
      var age = backupAgeDays(), st = h("p", { class: "cm-load", role: "status" });
      var btn = h("button", { type: "button", class: "btn" }, "백업 파일 내려받기");
      btn.onclick = function () {
        btn.disabled = true; st.textContent = "백업 자료를 모으는 중…";
        sb.rpc("admin_backup", {}).then(function (r) {
          btn.disabled = false;
          if (r.error) {
            st.textContent = /could not find the function|does not exist|schema cache/i.test(String(r.error.message || ""))
              ? "백업 기능이 아직 DB에 없습니다. Supabase SQL Editor 에서 supabase/run_all_2026-12-20.sql(또는 backup.sql)을 한 번 실행해 주세요." : msg(r.error);
            return;
          }
          var d = r.data || {}, n = function (k) { return Array.isArray(d[k]) ? d[k].length : 0; };
          var day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
          var blob = new Blob([JSON.stringify(d, null, 1)], { type: "application/json" });
          var a = h("a", { href: URL.createObjectURL(blob), download: "safeplum-board-backup-" + day + ".json" });
          document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
          try { localStorage.setItem(BK_KEY, new Date().toISOString()); } catch (e) {}
          st.textContent = "내려받았습니다 — 글 " + n("posts") + " · 댓글 " + n("comments") + " · 회원 " + n("profiles") + " · 신고 " + n("reports") + "건";
        }, function (e) { btn.disabled = false; st.textContent = msg(e); });
      };
      add(box, [
        h("p", null, age == null ? "이 브라우저에서 백업한 기록이 없습니다." : "마지막 백업: " + (age === 0 ? "오늘" : age + "일 전") + (age > 7 ? " — 일주일이 지났습니다. 지금 한 번 받아 두세요." : "")),
        h("p", { class: "btns" }, btn), st,
        h("p", { class: "src-note" }, "글(삭제한 글 포함)·댓글·신고·글쓰기 정지·처리 기록·회원 닉네임과 날짜별 집계를 JSON 파일 하나로 받습니다. 이메일·비밀번호·접속 IP는 넣지 않습니다. 그래도 회원이 쓴 글과 닉네임이 들어 있으니 공개 저장소(GitHub)나 오픈채팅에 올리지 말고, 내 PC나 개인 드라이브에 보관하세요. 일주일에 한 번 받는 것을 권장합니다.")]);
    }
    function draw() { show(head(), box); ({ stats: drawStats, reports: drawReports, members: drawMembers, deleted: drawDeleted, log: drawLog, access: drawAccess, backup: drawBackup })[tab](); }
    draw();
  }

  var ROUTES = { list: pageList, view: pageView, write: pageWrite, account: pageAccount, admin: pageAdmin };
  sb.auth.onAuthStateChange(function (ev) { if (ev === "PASSWORD_RECOVERY") { RECOVERY = true; if (PAGE === "account") pageAccount(); } });
  loading();
  if (qs("logout") && PAGE === "account") {   // 헤더의 '로그아웃'
    var bye = function () { location.replace(url("")); };
    sb.auth.signOut().then(bye, bye);
    return;
  }
  loadMe().then(function () { (ROUTES[PAGE] || pageList)(); }, function (e) { show(note(msg(e), "err")); });
})();
