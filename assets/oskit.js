/* SafePlum 원스톱 공통 틀 (2026-12-04)
   사고 대응 · 협력업체 작업 · 신규 근로자 배치 원스톱이 함께 쓰는 화면 엔진.
   - 왼쪽 입력 ↔ 오른쪽 A4 문서(서류철 탭), 자동 저장(이 브라우저 localStorage), 저장 목록, 예시, 인쇄 묶음
   - 다른 작성기와 내용 주고받기: localStorage "safetake.handoff.v1" (대상 지정 · 30분 · 한 번만 읽음)
   - 서명: assets/docs.js 의 서명 패드·사진 저장소(IndexedDB)
   안전 원스톱(apps/onestop.html)은 이 엔진을 쓰지 않고 따로 둔다.
   각 원스톱은 OSKit.start(spec) 한 번만 부른다. spec 모양은 apps/os-*.html 머리 주석 참고. */
(function () {
  "use strict";
  if (window.OSKit) return;
  var HAND = "safetake.handoff.v1", MAXLIST = 40;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function S(v, max) { return typeof v === "string" ? v.slice(0, max || 2000) : (typeof v === "number" && isFinite(v) ? String(v) : ""); }
  function N(v, d) { var n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : (d == null ? 0 : d); }
  function pad(n) { return ("0" + n).slice(-2); }
  function ymd(d) { d = d || new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !!pd(s); }
  function addDays(s, n) { var d = pd(s) || new Date(); d.setDate(d.getDate() + n); return ymd(d); }
  // 월 단위 기한: 다음 달 같은 날(그달에 그날이 없으면 말일) — 산업재해조사표 '발생한 날부터 1개월 이내' 계산과 같은 방식(apps/form.body.html addM)
  function addMonths(s, m) { var d = pd(s); if (!d) return ""; var day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + m); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return ymd(d); }
  function diffDays(a, b) { var x = pd(a), y = pd(b); return x && y ? Math.round((y - x) / 86400000) : null; }
  function kdate(s) { var d = pd(s); return d ? d.getFullYear() + ". " + (d.getMonth() + 1) + ". " + d.getDate() + "." : ""; }
  function kdw(s) { var d = pd(s); return d ? kdate(s) + "(" + "일월화수목금토"[d.getDay()] + ")" : ""; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function hash(s) { var h = 5381; s = String(s); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function fin(w) {
    var s = String(w || "").replace(/[\s'"’”)\]」』.,!?]+$/, ""), c = s.charCodeAt(s.length - 1);
    if (c >= 0xAC00 && c <= 0xD7A3) return (c - 0xAC00) % 28;
    if (/[013678]$/.test(s)) return 1; if (/[lmnr]$/i.test(s)) return 8;
    return 0;
  }
  function josa(w, a, b) { return w + (fin(w) ? a : b); }
  function lget(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function lines(s) { return String(s || "").split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function nl(s) { return esc(s).replace(/\n/g, "<br>"); }

  var SPEC = null, ST = null, TAB = 0, saveT = 0, saveBad = false, rT = 0, needLeft = false;
  var IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+=*$/;
  var MEDIA = { id: "", sig: {}, ok: false };

  // ---------- 상태 경로(“info.date”, “vic.2.n”)
  function getP(path, o) {
    var cur = o || ST, ks = String(path).split(".");
    for (var i = 0; i < ks.length; i++) { if (cur == null) return undefined; cur = cur[ks[i]]; }
    return cur;
  }
  function setP(path, v) {
    var ks = String(path).split("."), cur = ST;
    for (var i = 0; i < ks.length - 1; i++) {
      var k = ks[i];
      if (cur[k] == null || typeof cur[k] !== "object") return false;   // 없는 경로는 만들지 않는다(저장 데이터 오염 방지)
      cur = cur[k];
    }
    var last = ks[ks.length - 1];
    if (!(last in cur) && !Array.isArray(cur)) return false;
    cur[last] = v; return true;
  }

  // ---------- 저장
  function cleanAll(x) {
    var o = x && typeof x === "object" ? x : {}, d = SPEC.clean(o);
    d.id = typeof o.id === "string" && /^[a-z0-9]{1,30}$/.test(o.id) ? o.id : uid();   // id 는 서명 저장 키에 쓰이므로 형식 제한
    d.created = +o.created || Date.now(); d.updated = +o.updated || 0; d.ex = !!o.ex; return d;
  }
  function save() {
    var ok = lset(SPEC.key, ST);
    if (!ok !== saveBad) { saveBad = !ok; renderLeft(); }
    status(ok ? "자동 저장됨 " + new Date().toTimeString().slice(0, 5) : "", !ok);
    return ok;
  }
  function status(m, isBad) { var s = $("status"); if (!s) return; s.textContent = isBad ? "저장 실패 — 이 브라우저 저장 공간이 부족합니다" : m; s.classList.toggle("bad", !!isBad); }
  function touch(opt) { ST.updated = Date.now(); clearTimeout(saveT); saveT = setTimeout(save, 400); schedule(opt); }
  function isBlank(s) { return !!s.ex || SPEC.isBlank(s); }
  function archive(s, quiet) {
    if (isBlank(s)) return true;
    var a = lget(SPEC.list, []); if (!Array.isArray(a)) a = [];
    a = a.filter(function (x) { return x && x.id !== s.id; });
    a.unshift(clone(s)); a.slice(MAXLIST).forEach(clearMedia); a = a.slice(0, MAXLIST);
    var ok = lset(SPEC.list, a);
    if (!ok && !quiet) modal("저장하지 못했습니다", "<p>이 브라우저의 저장 공간이 부족합니다. 저장 목록에서 오래된 문서를 지우거나 사이트 하단 '작성 내용 백업'으로 파일을 받아 두세요.</p>", [["닫기", ""]]);
    return ok;
  }

  // ---------- 서명(참석자·확인자) — 문서 id별로 묶어 이 기기 사진 저장소에만
  function mdoc(s) { return SPEC.id + ":" + s.id + ":sig"; }
  function loadMedia(force) {
    if (!MEDIA.ok) return;
    if (!force && MEDIA.id === ST.id) return;
    var id = ST.id; MEDIA.id = id; if (!force) MEDIA.sig = {};
    ADoc.listPhotos(mdoc(ST)).then(function (ps) {
      if (MEDIA.id !== id) return;
      var sg = {}; ps.forEach(function (p) { if (p.rel && IMG_RE.test(p.data || "")) sg[p.rel] = p.data; });
      MEDIA.sig = sg; renderLeft(); renderDocs();
    }).catch(function () { MEDIA.ok = false; });
  }
  function clearMedia(s) { if (MEDIA.ok && s && s.id && s.id !== ST.id) ADoc.clearPhotos(mdoc(s)); }
  function sign(name) {
    var nm = String(name || "").trim(); if (!nm) { toast("성명을 먼저 적으세요."); return; }
    if (!MEDIA.ok || !ADoc.signPad) { toast("이 브라우저에서는 서명 저장을 쓸 수 없습니다. 인쇄한 문서에 직접 서명받으세요."); return; }
    ADoc.signPad({ title: nm + " 서명", has: !!MEDIA.sig[nm], name: nm }, function (res) {
      var doc = mdoc(ST), pid = doc + ":" + hash(nm);
      var p = res === null ? ADoc.delPhoto(pid) : res && IMG_RE.test(res) ? ADoc.putPhoto({ id: pid, doc: doc, data: res, caption: nm + " 서명", rel: nm, taken: ymd(), ord: Date.now(), added: ymd() }) : null;
      if (!p) return;
      ST.ex = false;
      p.then(function () { loadMedia(true); toast(res === null ? nm + " 서명을 지웠습니다." : nm + " 서명을 저장했습니다."); }).catch(function () { toast("서명을 저장하지 못했습니다(브라우저 저장 공간 확인)."); });
    });
  }
  function sigImg(name) { var d = MEDIA.sig[String(name || "").trim()]; return d ? '<img src="' + d + '" alt="서명">' : ""; }

  // ---------- 화면 조각
  function opts(sel, v) {
    return sel.map(function (o) { var val = Array.isArray(o) ? o[0] : o, lb = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(val) === String(v) ? " selected" : "") + ">" + esc(lb) + "</option>"; }).join("");
  }
  // fld(이름, 경로, {type, sel, area, ph, req, w:"w2"|"w3", max, list})
  function fld(label, path, o) {
    o = o || {}; var v = getP(path); v = v == null ? "" : v;
    var cls = "fld" + (o.w ? " " + o.w : "") + (o.req ? " req" : ""), lb = "<span>" + esc(label) + (o.req ? " <i>*</i>" : "") + "</span>", ph = o.ph ? ' placeholder="' + esc(o.ph) + '"' : (o.req ? ' placeholder=" "' : ""), mx = ' maxlength="' + (o.max || (o.area ? 3000 : 300)) + '"';
    if (o.sel) return '<label class="' + cls + '">' + lb + '<select data-k="' + path + '">' + opts(o.sel, v) + "</select></label>";
    if (o.area) return '<label class="' + cls + '">' + lb + '<textarea data-k="' + path + '" rows="' + (o.rows || 3) + '"' + ph + mx + ">" + esc(v) + "</textarea></label>";
    var t = o.type || "text", im = t === "num" ? ' inputmode="decimal"' : "";
    return '<label class="' + cls + '">' + lb + '<input type="' + (t === "num" ? "text" : t) + '"' + im + ' data-k="' + path + '" value="' + esc(v) + '"' + ph + mx + (o.list ? ' list="' + o.list + '"' : "") + "></label>";
  }
  function chk(label, path, sub) { return '<label class="chk"><input type="checkbox" data-k="' + path + '"' + (getP(path) ? " checked" : "") + "><span>" + esc(label) + (sub ? ' <small style="color:#64748B">' + esc(sub) + "</small>" : "") + "</span></label>"; }
  // 배열 경로 안 값 켜고 끄기(여러 개)
  function chips(path, list) {
    var on = getP(path) || [];
    return '<div class="tg">' + list.map(function (o) { var v = Array.isArray(o) ? o[0] : o, lb = Array.isArray(o) ? o[1] : o, tt = Array.isArray(o) && o[2] ? ' title="' + esc(o[2]) + '"' : "", p = on.indexOf(v) >= 0; return '<button type="button" data-tog="' + path + '" data-v="' + esc(v) + '" aria-pressed="' + p + '"' + (p ? "" : ' class="off"') + tt + ">" + esc(lb) + "</button>"; }).join("") + "</div>";
  }
  // 하나만 고르기
  function radio(path, list) {
    var cur = getP(path);
    return '<div class="tg">' + list.map(function (o) { var v = Array.isArray(o) ? o[0] : o, lb = Array.isArray(o) ? o[1] : o, p = String(cur) === String(v); return '<button type="button" data-one="' + path + '" data-v="' + esc(v) + '" aria-pressed="' + p + '">' + esc(lb) + "</button>"; }).join("") + "</div>";
  }
  function ed(path, v, ph, cls) { return '<div class="ed' + (cls ? " " + cls : "") + '" contenteditable="true" data-b="' + path + '" data-ph="' + esc(ph || "") + '">' + esc(v == null ? getP(path) : v) + "</div>"; }
  function sheet(inner) { return '<div class="page"><table class="sheet"><thead><tr><td><div class="sp"></div></td></tr></thead><tbody><tr><td>' + inner + '</td></tr></tbody><tfoot><tr><td><div class="sp"></div></td></tr></tfoot></table></div>'; }
  function head(title, sub, appr) { return '<div class="dh"><div><h2>' + esc(title) + "</h2>" + (sub ? '<div class="dsub">' + sub + "</div>" : "") + "</div>" + (appr ? '<div class="appr-wrap" data-appr="' + esc(SPEC.id + "." + appr) + '"></div>' : "") + "</div>"; }
  function warnList(ws) {
    if (!ws.length) return '<ul class="warns"><li class="ok"><span class="ic">✓</span><span>확인할 것이 없습니다.</span></li></ul>';
    return '<ul class="warns">' + ws.map(function (w) { return '<li class="' + w.lv + '"><span class="ic">' + (w.lv === "err" ? "!" : w.lv === "warn" ? "!" : w.lv === "ok" ? "✓" : "i") + "</span><span>" + esc(w.t) + (w.go != null ? ' <button type="button" class="lnk" data-go="' + w.go + '">고치러 가기</button>' : "") + "</span></li>"; }).join("") + "</ul>";
  }
  function jd(lv, title, body, law) { return '<div class="jd ' + lv + '"><h3>' + esc(title) + "</h3><p>" + body + "</p>" + (law ? "<small>" + esc(law) + "</small>" : "") + "</div>"; }

  // ---------- 알림·창
  function toast(m) { var t = document.querySelector(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); } t.textContent = m; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 3000); }
  function confirmBox(msg) { return window.confirm(msg); }
  function modal(title, body, btns, onClick) {
    var m = document.createElement("div"); m.className = "mo"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-label", title);
    m.innerHTML = '<div class="mo-box"><div class="mo-h"><h2>' + esc(title) + '</h2></div><div class="mo-b">' + body + '</div><div class="mo-f">' + (btns || []).map(function (b) { return '<button type="button" class="btn' + (b[2] ? " " + b[2] : "") + '" data-mb="' + esc(b[1]) + '">' + esc(b[0]) + "</button>"; }).join("") + "</div></div>";
    function close() { m.remove(); document.removeEventListener("keydown", key); }
    function key(e) { if (e.key === "Escape") close(); }
    m.addEventListener("click", function (e) { if (e.target === m) { close(); return; } var b = e.target.closest("[data-mb]"); if (b) { if (onClick && onClick(b.dataset.mb, m) === false) return; close(); return; } if (onClick) onClick(null, m, e); });
    document.addEventListener("keydown", key);
    document.body.appendChild(m);
    var f = m.querySelector(".mo-f .btn"); if (f) f.focus();
    m.close = close;
    return m;
  }

  // ---------- 렌더
  function schedule(opt) { if (opt && opt.left) needLeft = true; clearTimeout(rT); rT = setTimeout(function () { if (needLeft) { needLeft = false; renderLeft(); } renderDocs(); renderSteps(); }, 90); }
  var DOC_ICO = '<svg viewBox="0 0 15 17" aria-hidden="true"><path d="M1.5 1.5h8l4 4v10h-12z" fill="#fff" stroke="#64748B" stroke-width="1.3"/><path d="M9.5 1.5v4h4" fill="none" stroke="#64748B" stroke-width="1.3"/><path d="M4 9h7M4 12h5" stroke="#94A3B8" stroke-width="1.2"/></svg>';
  var LINK_ICO = '<svg viewBox="0 0 15 17" aria-hidden="true"><path d="M6 10.5l3-4M5.2 7.6L3.6 9.2a2.3 2.3 0 0 0 3.2 3.2l1.6-1.6M9.8 9.4l1.6-1.6a2.3 2.3 0 0 0-3.2-3.2L6.6 6.2" fill="none" stroke="#B45309" stroke-width="1.5" stroke-linecap="round"/></svg>';
  function warnsAll() { try { return SPEC.warnings(K) || []; } catch (e) { return []; } }
  function renderSteps() {
    var c = SPEC.card(K, ST), ws = warnsAll().filter(function (x) { return x.lv === "err" || x.lv === "warn"; }).length;
    var card = '<div class="wcard"><span class="wl">' + esc(c.label) + '</span><span class="wn' + (c.name ? "" : " empty") + '">' + esc(c.name || c.empty) + "</span>" + (c.meta ? '<span class="wm">' + esc(c.meta) + "</span>" : "") +
      '<span class="wk">' + (c.kpis || []).map(function (k) { return "<span" + (k[2] ? ' class="hot"' : "") + ">" + esc(k[0]) + " <b>" + esc(k[1]) + "</b></span>"; }).join("") + "<span" + (ws ? ' class="hot"' : "") + ">확인할 것 <b>" + ws + "</b></span></span></div>";
    $("steps").innerHTML = card + '<div class="binder" role="tablist">' + SPEC.tabs.map(function (t, n) {
      var sm = t.st ? t.st(K) : ["", ""], lk = !t.doc;
      return '<button type="button" role="tab" class="os-step ' + (sm[1] || "") + (lk ? " link" : "") + '" data-step="' + n + '"' + (n === TAB ? ' aria-current="page" aria-selected="true"' : ' aria-selected="false"') + ">" + (lk ? LINK_ICO : DOC_ICO) + '<span><span class="t">' + esc(t.t) + '</span><span class="s">' + esc(sm[0] || t.s || "") + "</span></span></button>";
    }).join("") + "</div>";
  }
  function renderLeft() {
    var fp = $("fp"), y = fp.scrollTop, act = document.activeElement, actK = act && fp.contains(act) ? act.dataset.k || "" : "";
    var h = saveBad ? '<div class="savebad"><b>자동 저장이 되지 않고 있습니다.</b> 이 브라우저의 저장 공간이 부족합니다. 새로 고치면 지금 내용이 사라질 수 있으니 바로 인쇄·PDF로 남기거나 저장 목록의 오래된 문서를 지우세요.</div>' : "";
    h += SPEC.tabs[TAB].left(K);
    h += '<div class="nav-f">' + (TAB > 0 ? '<button type="button" class="btn" data-go="' + (TAB - 1) + '">← ' + esc(SPEC.tabs[TAB - 1].t) + "</button>" : "<span></span>") + (TAB < SPEC.tabs.length - 1 ? '<button type="button" class="btn btn-pri" data-go="' + (TAB + 1) + '">' + esc(SPEC.tabs[TAB + 1].t) + " →</button>" : "") + "</div>";
    $("fpi").innerHTML = h;
    fp.scrollTop = y;
    if (actK) { var el = fp.querySelector('[data-k="' + actK + '"]'); if (el && el.focus) { el.focus(); try { if (el.setSelectionRange && typeof el.value === "string" && /^(text|search|tel)$/.test(el.type || "text") && el.tagName !== "SELECT") el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} } }
  }
  function renderDocs() {
    loadMedia();
    var box = $("docs");
    if (!box.children.length) box.innerHTML = SPEC.tabs.map(function (t, n) { return '<div class="doc' + (t.land ? " land" : "") + '" data-doc="' + n + '"></div>'; }).join("");
    SPEC.tabs.forEach(function (t, n) {
      var el = box.querySelector('[data-doc="' + n + '"]');
      el.classList.toggle("cur", n === TAB);
      if (el.contains(document.activeElement)) { el._stale = true; return; }
      el.innerHTML = t.doc ? t.doc(K) : (t.print ? t.print(K) : '<div class="page"><div style="padding:30mm 12mm;text-align:center;color:#64748B;font-size:11pt">이 탭에는 인쇄할 문서가 없습니다. 왼쪽 목록에서 이어 쓸 서류를 고르세요.</div></div>');
      el._stale = false;
      if (window.ADoc) ADoc.mountAll(el);
    });
    fitZoom();
  }
  function fitZoom() {
    var pp = $("pp"), w = pp.clientWidth - 20, land = !!SPEC.tabs[TAB].land, pw = (land ? 297 : 210) * 3.7795;
    if (w > 0) $("docs").style.setProperty("--pz", String(Math.min(1, w / pw).toFixed(3)));
  }
  function go(n) {
    TAB = Math.max(0, Math.min(SPEC.tabs.length - 1, n));
    renderSteps(); renderLeft(); renderDocs();
    $("fp").scrollTop = 0; if (window.innerWidth < 1024) window.scrollTo(0, 0);
    var b = document.querySelector('.os-step[aria-current="page"]'); if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  // ---------- 다른 작성기로 넘기기 / 받기
  function sendTo(href, to, data) {
    clearTimeout(saveT); save();
    if (to) { var ok = lset(HAND, { to: to, at: Date.now(), data: data || {} }); if (!ok) toast("넘길 내용을 저장하지 못했습니다(저장 공간 부족). 빈 서식으로 엽니다."); }
    location.href = href;
  }
  function takeHand() {
    var h = lget(HAND, null);
    if (!h || typeof h !== "object" || h.to !== SPEC.id) return null;
    try { localStorage.removeItem(HAND); } catch (e) {}
    var d = h.data;
    if (!d || typeof d !== "object" || !(Date.now() - (+h.at || 0) < 30 * 60 * 1000)) return null;
    return d;
  }

  // ---------- 목록·새로·예시·인쇄
  function listModal() {
    var a = lget(SPEC.list, []); if (!Array.isArray(a)) a = [];
    var body = a.length ? '<ul class="svl">' + a.map(function (x, n) { var c = {}; try { c = SPEC.card(K, cleanAll(x)); } catch (e) {} return '<li><span class="m">' + esc(c.name || "(제목 없음)") + "<small>" + esc([c.meta, x.updated ? new Date(x.updated).toLocaleString("ko-KR", { year: "2-digit", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) + " 저장" : ""].filter(Boolean).join(" · ")) + '</small></span><button type="button" class="btn btn-sm" data-open="' + n + '">열기</button><button type="button" class="btn btn-sm btn-red" data-del="' + n + '">지우기</button></li>'; }).join("") + "</ul>"
      : '<div class="empty">저장 목록이 비어 있습니다. \'새로 작성\'이나 다른 문서를 열면 지금 문서가 여기에 보관됩니다.</div>';
    modal("저장 목록 (이 브라우저)", '<p class="hint">최근 ' + MAXLIST + "건까지 이 기기 브라우저에 보관합니다. 다른 기기로 옮기려면 사이트 하단 '작성 내용 백업'을 쓰세요.</p>" + body, [["닫기", ""]], function (v, m, e) {
      if (v != null) return;
      var o = e && e.target.closest("[data-open]"), d = e && e.target.closest("[data-del]");
      if (o) {
        var x = a[+o.dataset.open]; if (!x) return;
        if (!archive(ST)) return;   // 지금 문서를 목록 맨 위에 보관(빈 문서·예시는 보관하지 않음)
        lset(SPEC.list, (lget(SPEC.list, []) || []).filter(function (y) { return y && y.id !== x.id; }));
        ST = cleanAll(x); ST.ex = false; MEDIA.id = ""; m.close(); touch({ left: true }); go(0); toast("저장 목록에서 열었습니다.");
      }
      if (d) { if (!confirmBox("이 문서를 목록에서 지웁니다(서명 포함).")) return; clearMedia(a[+d.dataset.del]); a.splice(+d.dataset.del, 1); lset(SPEC.list, a); m.close(); listModal(); }
    });
  }
  function newDoc() {
    if (!isBlank(ST)) { if (!confirmBox("지금 문서를 저장 목록에 보관하고 새로 작성합니다.")) return; if (!archive(ST)) return; }
    var keep = SPEC.keep ? SPEC.keep(ST) : null;
    ST = cleanAll({}); if (keep && SPEC.restore) SPEC.restore(ST, keep); MEDIA.id = "";
    touch({ left: true }); go(0); toast("새 문서를 열었습니다." + (keep ? " 사업장·담당자는 그대로 두었습니다." : ""));
  }
  var exN = -1;
  function example() {
    var kept = false;
    if (!isBlank(ST)) { if (!archive(ST, true)) { toast("저장 공간이 부족해 예시를 열 수 없습니다."); return; } kept = true; }
    var all = SPEC.examples(K), n = all.length;
    exN = (exN + 1 + Math.floor(Math.random() * Math.max(1, n - 1))) % n;
    ST = cleanAll(all[exN]); ST.id = uid(); ST.ex = true; MEDIA.id = "";
    touch({ left: true }); go(TAB);
    toast((kept ? "쓰던 문서는 저장 목록에 보관했습니다. " : "") + "예시: " + (SPEC.card(K, ST).name || "") + " (다시 누르면 다른 예시) — 지어낸 내용입니다.");
  }
  function printModal() {
    var docs = SPEC.tabs.map(function (t, n) { return [n, t]; }).filter(function (x) { return x[1].doc; });
    var body = '<p class="hint">인쇄할 문서를 고르세요. 브라우저 인쇄 창에서 \'PDF로 저장\'을 고르면 파일로 남습니다. 여백은 문서에 들어 있으니 인쇄 창의 머리글·바닥글은 끄세요.</p><div class="prl">' +
      docs.map(function (x) { return '<label><input type="checkbox" data-pr="' + x[0] + '"' + (x[0] === TAB || TAB >= SPEC.tabs.length - 1 || !SPEC.tabs[TAB].doc ? " checked" : "") + "> " + esc(x[1].t) + (x[1].land ? " <small>A4 가로</small>" : " <small>A4</small>") + "</label>"; }).join("") + "</div>";
    modal("인쇄 · PDF", body, [["모두 고르기", "all"], ["취소", ""], ["인쇄", "go", "btn-green"]], function (v, m) {
      if (v === "all") { [].forEach.call(m.querySelectorAll("[data-pr]"), function (c) { c.checked = true; }); return false; }
      if (v !== "go") return;
      var sel = [].map.call(m.querySelectorAll("[data-pr]:checked"), function (c) { return +c.dataset.pr; });
      if (!sel.length) { toast("인쇄할 문서를 하나 이상 고르세요."); return false; }
      flushEdits(); renderDocs();
      [].forEach.call(document.querySelectorAll(".doc"), function (d) { d.classList.remove("pr", "first"); });
      sel.forEach(function (n, i) { var d = document.querySelector('.doc[data-doc="' + n + '"]'); if (d) { d.classList.add("pr"); if (!i) d.classList.add("first"); } });
      setTimeout(function () { window.print(); }, 60);
    });
  }
  function flushEdits() { [].forEach.call(document.querySelectorAll("#docs .ed[data-b]"), function (el) { var v = el.innerText.replace(/\n$/, ""); if (getP(el.dataset.b) !== v && typeof getP(el.dataset.b) === "string") setP(el.dataset.b, v); }); }

  // ---------- 이벤트
  function bind() {
    var fp = $("fp");
    fp.addEventListener("input", function (ev) {
      var el = ev.target; if (!el.dataset || !el.dataset.k || el.type === "checkbox" || el.tagName === "SELECT") return;
      if (setP(el.dataset.k, String(el.value).slice(0, +el.maxLength > 0 ? +el.maxLength : 3000))) { ST.ex = false; if (SPEC.onInput) SPEC.onInput(K, el.dataset.k); touch(); }
    });
    fp.addEventListener("change", function (ev) {
      var el = ev.target;
      if (el.dataset && el.dataset.actSel && SPEC.acts && SPEC.acts[el.dataset.actSel + "Sel"]) { SPEC.acts[el.dataset.actSel + "Sel"](K, el); return; }   // 목록에서 골라 넣기
      if (!el.dataset || !el.dataset.k) return;
      var v = el.type === "checkbox" ? el.checked : String(el.value);
      if (setP(el.dataset.k, v)) { ST.ex = false; if (SPEC.onInput) SPEC.onInput(K, el.dataset.k); touch({ left: true }); }
    });
    document.addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("button, [data-step]"); if (!b || b.closest(".mo") || b.closest(".ad-modal") || b.closest("[data-appr]")) return;
      if (b.dataset.step != null) { go(+b.dataset.step); return; }
      if (b.dataset.go != null) { go(+b.dataset.go); return; }
      if (b.dataset.tog) { var arr = getP(b.dataset.tog); if (!Array.isArray(arr)) return; var k = arr.indexOf(b.dataset.v); if (k >= 0) arr.splice(k, 1); else arr.push(b.dataset.v); ST.ex = false; if (SPEC.onInput) SPEC.onInput(K, b.dataset.tog); touch({ left: true }); return; }
      if (b.dataset.one) { var cur = getP(b.dataset.one); setP(b.dataset.one, cur === b.dataset.v && b.dataset.clear != null ? "" : b.dataset.v); ST.ex = false; if (SPEC.onInput) SPEC.onInput(K, b.dataset.one); touch({ left: true }); return; }
      if (b.dataset.add) { var a2 = getP(b.dataset.add), tpl = SPEC.rows && SPEC.rows[b.dataset.add]; if (!Array.isArray(a2) || !tpl) return; if (a2.length >= (tpl.max || 40)) { toast("최대 " + (tpl.max || 40) + "개까지 넣을 수 있습니다."); return; } a2.push(tpl.make(K)); ST.ex = false; touch({ left: true }); return; }
      if (b.dataset.del) { var a3 = getP(b.dataset.del), i3 = +b.dataset.i; if (!Array.isArray(a3) || !a3[i3]) return; var filled = Object.keys(a3[i3]).some(function (kk) { var x = a3[i3][kk]; return typeof x === "string" ? x.trim() : !!x; }); if (filled && !confirmBox("이 줄을 지웁니다.")) return; a3.splice(i3, 1); ST.ex = false; touch({ left: true }); return; }
      if (b.dataset.sign != null) { sign(b.dataset.sign); return; }
      if (b.dataset.act && SPEC.acts && SPEC.acts[b.dataset.act]) { SPEC.acts[b.dataset.act](K, b); return; }
    });
    fp.addEventListener("keydown", function (ev) {   // 직접 입력 후 Enter 로 넣기
      var el = ev.target; if (ev.key !== "Enter" || !el.dataset || !el.dataset.actIn || !SPEC.acts || !SPEC.acts[el.dataset.actIn + "In"]) return;
      ev.preventDefault(); SPEC.acts[el.dataset.actIn + "In"](K, el);
    });
    var docs = $("docs");
    docs.addEventListener("input", function (ev) {
      var el = ev.target.closest && ev.target.closest(".ed[data-b]"); if (!el) return;
      var v = el.innerText.replace(/\n$/, "");
      if (typeof getP(el.dataset.b) === "string" && setP(el.dataset.b, v.slice(0, 3000))) { ST.ex = false; ST.updated = Date.now(); clearTimeout(saveT); saveT = setTimeout(save, 500); needLeft = true; clearTimeout(rT); rT = setTimeout(function () { needLeft = false; renderLeft(); renderSteps(); }, 400); }
    });
    docs.addEventListener("focusout", function () { setTimeout(function () { if (!docs.contains(document.activeElement)) { var st = [].some.call(docs.querySelectorAll(".doc"), function (d) { return d._stale; }); if (st) renderDocs(); } }, 50); });
    docs.addEventListener("keydown", function (ev) { var el = ev.target.closest && ev.target.closest(".ed.one"); if (el && ev.key === "Enter") { ev.preventDefault(); el.blur(); } });
    docs.addEventListener("paste", function (ev) { var el = ev.target.closest && ev.target.closest(".ed[data-b]"); if (!el) return; ev.preventDefault(); var t = (ev.clipboardData || window.clipboardData).getData("text"); document.execCommand("insertText", false, t); });
    [].forEach.call(document.querySelectorAll(".mtabs button"), function (b) { b.addEventListener("click", function () { document.body.classList.toggle("v-form", b.dataset.v === "form"); document.body.classList.toggle("v-prev", b.dataset.v === "prev"); [].forEach.call(document.querySelectorAll(".mtabs button"), function (x) { x.setAttribute("aria-selected", String(x === b)); }); if (b.dataset.v === "prev") { flushEdits(); fitZoom(); } window.scrollTo(0, 0); }); });
    $("bEx").addEventListener("click", example);
    $("bNew").addEventListener("click", newDoc);
    $("bList").addEventListener("click", listModal);
    $("bPrint").addEventListener("click", printModal);
    window.addEventListener("resize", fitZoom);
    window.addEventListener("beforeprint", function () { flushEdits(); if (!document.querySelector(".doc.pr")) { var c = document.querySelector(".doc.cur"); if (c) c.classList.add("pr", "first"); } });
    window.addEventListener("afterprint", function () { [].forEach.call(document.querySelectorAll(".doc.pr"), function (x) { x.classList.remove("pr", "first"); }); });
    window.addEventListener("pagehide", function () { if (saveT) { clearTimeout(saveT); save(); } });
  }

  // 빈 표 줄(손으로 적을 칸) — 안내 글은 화면에만 보이고 인쇄되지 않는다
  function blankRows(cols, n, hint) {
    var h = "";
    for (var i = 0; i < n; i++) {
      h += '<tr class="blank"><td class="c">' + (i + 1) + "</td>";
      for (var c = 1; c < cols; c++) h += "<td>" + (i === 0 && c === 1 && hint ? '<span class="no-print muted">' + esc(hint) + "</span>" : "") + "</td>";
      h += "</tr>";
    }
    return h;
  }

  var K = {
    esc: esc, S: S, N: N, ymd: ymd, pd: pd, isDate: isDate, addDays: addDays, addMonths: addMonths, diffDays: diffDays, kdate: kdate, kdw: kdw, uid: uid, clone: clone, pick: pick, shuffle: shuffle, hash: hash, josa: josa, lines: lines, nl: nl, pad: pad,
    today: function () { return ymd(); },
    get: getP, set: setP, fld: fld, chk: chk, chips: chips, radio: radio, ed: ed, sheet: sheet, head: head, warnList: warnList, jd: jd, opts: opts,
    toast: toast, modal: modal, confirm: confirmBox, touch: touch, go: go, sendTo: sendTo, sign: sign, sigImg: sigImg, lget: lget, lset: lset,
    warnings: warnsAll, tab: function () { return TAB; }, blankRows: blankRows
  };
  Object.defineProperty(K, "st", { get: function () { return ST; } });

  function start(spec) {
    SPEC = spec;
    MEDIA.ok = !!(window.ADoc && ADoc.listPhotos);
    ST = cleanAll(lget(SPEC.key, null));
    bind();
    // 다른 작성기에서 넘긴 내용
    var hd = takeHand();
    if (hd && SPEC.handIn) {
      var from = S(hd.from, 40) || "다른 작성기";
      var nx = SPEC.handIn(K, hd, cleanAll({}));
      if (nx && confirmBox(from + "에서 넘긴 내용으로 새 문서를 엽니다.\n- " + nx.names.join("\n- ") + (isBlank(ST) ? "" : "\n\n지금 쓰던 문서는 저장 목록에 보관합니다."))) {
        if (isBlank(ST) || archive(ST)) { var keep = SPEC.keep ? SPEC.keep(ST) : null; ST = cleanAll(nx.st); if (keep && SPEC.restore) SPEC.restore(ST, keep, true); ST.updated = Date.now(); save(); toast(from + "에서 " + nx.names.length + "가지를 채웠습니다 — 나머지를 확인하세요."); }
      }
    }
    renderSteps(); renderLeft(); renderDocs();
    if (ST.updated && !hd) status("이어서 작성합니다 — " + new Date(ST.updated).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) + " 저장본");
    window.SPOneStopKit = { state: function () { return ST; }, warnings: warnsAll, go: go, example: example, K: K };
  }
  window.OSKit = { start: start };
})();
