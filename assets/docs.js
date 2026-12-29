/* SafePlum 문서 공통 모듈 — 결재란 · 인쇄용 서명 이미지 · 사진 첨부 · 내 데이터 백업
   서버 없이 이 기기(브라우저)에만 저장한다.
   - 결재란/서명: localStorage "safetake.appr.*"
   - 사진: IndexedDB "safetake" / store "photos" (용량이 커서 localStorage 대신)
   - 백업: "safetake." 로 시작하는 localStorage 전부 + 사진을 JSON 하나로 내보내고 불러온다. */
(function () {
  "use strict";
  if (window.ADoc) return;
  var P = "safetake.";
  // 예전 이름으로 저장된 입력값을 새 이름으로 한 번 옮긴다(같은 키가 이미 있으면 건드리지 않음)
  try {
    var OLD = ["anjeon", "duck."].join("");
    if (!localStorage.getItem(P + "migrated")) {
      var mv = [];
      for (var mi = 0; mi < localStorage.length; mi++) { var mk = localStorage.key(mi); if (mk && mk.indexOf(OLD) === 0) mv.push(mk); }
      mv.forEach(function (k) { var nk = P + k.slice(OLD.length); if (localStorage.getItem(nk) === null) localStorage.setItem(nk, localStorage.getItem(k)); localStorage.removeItem(k); });
      localStorage.setItem(P + "migrated", "1");
    }
  } catch (e) { /* 저장소를 못 쓰는 환경 */ }
  // 2026-12-16 레드팀 D-12: 저장된 내용이 있으면 브라우저에 '지우지 말아 달라(persist)'고 요청한다.
  // 크롬·엣지는 대개 받아 주고, 아이폰 Safari는 7일 넘게 안 쓰면 지울 수 있어(홈 화면 추가 시 덜함) 백업 창에서 따로 안내한다.
  try {
    var hasData = false;
    for (var pi = 0; pi < localStorage.length; pi++) { var pk = localStorage.key(pi); if (pk && pk.indexOf(P) === 0 && pk !== P + "migrated") { hasData = true; break; } }
    if (hasData && navigator.storage && navigator.storage.persisted && navigator.storage.persist)
      navigator.storage.persisted().then(function (ok) { if (!ok) return navigator.storage.persist(); }).catch(function () {});
  } catch (e) {}
  var IS_SAFARI = /^((?!chrome|crios|fxios|edg|android).)*safari/i.test(navigator.userAgent || "");
  // 2026-12-20 레드팀 E-07: 카카오톡·네이버 앱 등 앱 안 브라우저는 저장 공간이 크롬·사파리와 따로라서, 거기서 쓴 내용은 그 앱 안에서만 보인다
  var INAPP = (function (ua) {
    var m = /KAKAOTALK/i.test(ua) ? "카카오톡" : /NAVER\(inapp|NAVER\//i.test(ua) ? "네이버 앱" : /Instagram/i.test(ua) ? "인스타그램" : /FBAN|FBAV/i.test(ua) ? "페이스북" : /\bLine\//i.test(ua) ? "라인" : /BAND\//i.test(ua) ? "밴드" : /DaumApps/i.test(ua) ? "다음 앱" : "";
    return m;
  })(navigator.userAgent || "");
  function inAppBar() {
    if (!INAPP || !document.body) return;
    try { if (sessionStorage.getItem("sp_inapp_hide")) return; } catch (e) {}
    var href = location.href, android = /android/i.test(navigator.userAgent || "");
    var ext = INAPP === "카카오톡" ? "kakaotalk://web/openExternal?url=" + encodeURIComponent(href)
      : android ? "intent://" + href.replace(/^https?:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;end" : "";
    var bar = document.createElement("div");
    bar.className = "ad-inapp no-print"; bar.setAttribute("role", "note");
    bar.style.cssText = "position:sticky;top:0;z-index:60;background:#FFF7E6;border-bottom:1px solid #F2D19B;color:#5B3B00;font-size:13.5px;line-height:1.5;padding:8px 12px;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center";
    var msg = document.createElement("span");
    msg.textContent = INAPP + " 안에서 열린 화면입니다. 여기서 쓴 내용은 " + INAPP + " 안에만 저장되어 크롬·사파리에서는 보이지 않습니다.";
    bar.appendChild(msg);
    function btn(label, fn) { var b = document.createElement("button"); b.type = "button"; b.textContent = label; b.style.cssText = "border:1px solid #D9A441;background:#fff;color:#5B3B00;border-radius:8px;padding:3px 10px;font:inherit;font-weight:700;cursor:pointer"; b.addEventListener("click", fn); bar.appendChild(b); }
    if (ext) btn(android || INAPP === "카카오톡" ? "크롬·기본 브라우저로 열기" : "브라우저로 열기", function () { location.href = ext; });
    else btn("주소 복사", function () { var done = function () { toast("주소를 복사했습니다. 사파리에 붙여 넣어 여세요."); }; if (navigator.clipboard) navigator.clipboard.writeText(href).then(done, function () { window.prompt("이 주소를 복사해 사파리에서 여세요.", href); }); else window.prompt("이 주소를 복사해 사파리에서 여세요.", href); });
    btn("닫기", function () { bar.remove(); try { sessionStorage.setItem("sp_inapp_hide", "1"); } catch (e) {} });
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (INAPP) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", inAppBar); else inAppBar(); }
  // 2026-11-27 보안: 사진 data URL 은 끝까지 base64 인지 검사한다(백업 파일에 '" onerror=…' 를 끼워 넣는 XSS 차단)
  var BAD_RE = /<\s*\/?\s*(script|iframe|object|embed|svg|math|link|meta|style|base|form|frame)\b|\bon[a-z]{3,}\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i;
  var IMG_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/]+=*$/;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function lget(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast("이 브라우저에 저장하지 못했습니다(저장 공간 부족 또는 사생활 보호 모드)."); return false; } }
  function pad(n) { return ("0" + n).slice(-2); }
  function ymd(d) { d = d || new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }

  // ---------- 공통 스타일(어느 페이지에 붙어도 같은 모양)
  var CSS = "" +
    ".ad-appr{border-collapse:collapse;font-size:12px;color:#111;background:#fff;margin-left:auto}" +
    ".ad-appr th,.ad-appr td{border:1px solid #111;text-align:center;padding:2px 4px;min-width:62px;font-weight:600;vertical-align:middle}" +
    ".ad-appr .ad-h{min-width:0;width:22px;padding:2px;line-height:1.25;background:#fff}" +
    ".ad-appr .ad-t{outline:0;min-height:16px;border-radius:3px;white-space:nowrap}" +
    ".ad-appr .ad-t:focus,.ad-appr .ad-n:focus{background:#E6F0FD}" +
    ".ad-appr td.ad-s{height:46px;padding:0;position:relative;cursor:pointer}" +
    ".ad-appr td.ad-s:hover{background:#F3F7FD}" +
    ".ad-appr td.ad-s img{display:block;max-width:92px;max-height:40px;margin:auto}" +
    ".ad-appr td.ad-s .ad-d{position:absolute;right:2px;bottom:0;font-size:9px;font-weight:500;color:#555}" +
    ".ad-appr td.ad-s .ad-ph{font-size:10.5px;color:#9aa3ad;font-weight:500}" +
    ".ad-appr td.ad-nm{font-size:11px;font-weight:500;height:18px;padding:0 3px}" +
    ".ad-appr .ad-n{outline:0;min-height:15px;white-space:nowrap}" +
    ".ad-appr .ad-n:empty::before{content:attr(data-ph);color:#b8c0ca}" +
    ".ad-ctl{display:flex;flex-wrap:wrap;gap:4px 10px;justify-content:flex-end;margin-top:4px;font-size:11.5px}" +
    ".ad-ctl button{font:inherit;background:none;border:0;padding:2px 0;color:#1F6FD1;cursor:pointer}" +
    ".ad-ctl button:hover{text-decoration:underline}" +
    ".ad-wrap{display:inline-block;vertical-align:top}" +
    ".ad-ctl.ad-sz{gap:4px 6px;align-items:center;color:#46546A;background:#F4F7FB;border:1px solid #E3E8EF;border-radius:8px;padding:4px 8px}" +
    ".ad-ctl.ad-sz b{font-weight:600;min-width:38px;text-align:center;font-variant-numeric:tabular-nums}" +
    ".ad-ctl.ad-sz button.st{border:1px solid #C9D3E0;border-radius:6px;min-width:24px;height:22px;padding:0 4px;background:#fff;text-decoration:none}" +
    ".ad-ctl.ad-sz .g{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}" +
    ".ad-ctl.ad-offbar{color:#6B788C;border:1px dashed #C9D3E0;border-radius:8px;padding:4px 8px;margin-top:0}" +
    ".ad-modal{position:fixed;inset:0;z-index:1000;background:rgba(10,20,35,.55);display:flex;align-items:center;justify-content:center;padding:16px}" +
    ".ad-box{background:#fff;color:#18243A;border-radius:16px;box-shadow:0 20px 50px rgba(0,0,0,.3);width:100%;max-width:520px;padding:20px;max-height:92vh;overflow:auto}" +
    ".ad-box h2{font-size:18px;margin:0 0 4px;color:#17365D}.ad-box p{margin:0 0 10px;font-size:14px;color:#46546A;line-height:1.55}" +
    ".ad-cv{width:100%;height:200px;border:2px dashed #C9D3E0;border-radius:12px;touch-action:none;background:#fff;cursor:crosshair;display:block}" +
    ".ad-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:12px}" +
    ".ad-btn{display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 16px;border-radius:10px;border:1px solid #1F6FD1;background:#1F6FD1;color:#fff;font:inherit;font-weight:700;font-size:14px;cursor:pointer}" +
    ".ad-btn.g{background:#fff;color:#1F6FD1;border-color:#E3E8EF}.ad-btn.r{background:#fff;color:#C8352B;border-color:#F3C9C5}" +
    ".ad-btn:disabled{opacity:.5;cursor:default}" +
    /* 백업 창(2026-12-02) */
    ".ad-sum{background:#F4F6F9;border:1px solid #E3E8EF;border-radius:10px;padding:10px 12px;font-size:13.5px!important}" +
    ".ad-sum .ad-warn{color:#B45309;font-weight:700}" +
    ".ad-step{border-top:1px solid #E3E8EF;padding-top:12px;margin-top:12px}" +
    ".ad-step h3{font-size:15px;margin:0 0 6px;color:#17365D}" +
    ".ad-step ul,.ad-step ol{margin:0 0 10px 20px;padding:0;font-size:14px;color:#46546A;line-height:1.7}" +
    ".ad-step ul{list-style:disc}.ad-step ol{list-style:decimal}" +
    ".ad-step .ad-row{justify-content:flex-start;margin-top:4px}" +
    ".ad-done{border:1px solid #BFDBFE;background:#EFF4FF;border-radius:10px;padding:10px 12px;font-size:13.5px!important;color:#18243A!important}" +
    ".ad-caut{font-size:13px!important;color:#B45309!important}" +
    ".ad-more{border-top:1px solid #E3E8EF;margin-top:12px;padding-top:10px;font-size:13px;color:#46546A}" +
    ".ad-more summary{cursor:pointer;font-weight:700;color:#17365D}" +
    ".ad-more ul{margin:8px 0 10px 18px;list-style:disc;line-height:1.6}" +
    ".ad-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#17365D;color:#fff;padding:10px 16px;border-radius:10px;font-size:14px;z-index:1100;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:90vw}" +
    /* 사진 */
    ".ad-photos{margin-top:18px}" +
    ".ad-ph-h{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px}" +
    ".ad-ph-h h3{font-size:14px;margin:0;padding-left:8px;border-left:4px solid #17365D;color:#111}" +
    ".ad-ph-acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12.5px}" +
    ".ad-ph-acts label.ad-btn{height:32px;padding:0 12px;font-size:13px}" +
    ".ad-ph-acts select{height:32px;border:1px solid #E3E8EF;border-radius:8px;font:inherit;padding:0 6px;background:#fff;color:#18243A}" +
    ".ad-grid{display:grid;grid-template-columns:repeat(var(--ad-cols,2),minmax(0,1fr));gap:10px}" +
    ".ad-fig{min-width:0;margin:0;border:1px solid #111;display:flex;flex-direction:column;break-inside:avoid;page-break-inside:avoid;background:#fff}" +
    ".ad-fig .ad-img{height:var(--ad-h,230px);display:flex;align-items:center;justify-content:center;background:#F4F6F9;overflow:hidden;border-bottom:1px solid #111}" +
    ".ad-fig img{max-width:100%;max-height:100%;object-fit:contain;display:block}" +
    ".ad-cap{display:grid;grid-template-columns:auto minmax(0,1fr);font-size:12px;color:#111}" +
    ".ad-cap>b{padding:3px 6px;border-right:1px solid #111;border-bottom:1px solid #ccc;background:#F4F6F9;font-weight:700;white-space:nowrap}" +
    ".ad-cap>div,.ad-cap>select{padding:3px 6px;border-bottom:1px solid #ccc;min-height:22px;outline:0}" +
    ".ad-cap>*:nth-last-child(-n+2){border-bottom:0}" +
    ".ad-cap>select{min-width:0;width:100%;text-overflow:ellipsis;border:0;border-bottom:1px solid #ccc;font:inherit;background:#fff;color:#111;appearance:auto}" +
    ".ad-cap [contenteditable]:empty::before{content:attr(data-ph);color:#9aa3ad}" +
    ".ad-cap [contenteditable]:focus{background:#E6F0FD}" +
    ".ad-fig-ctl{display:flex;justify-content:flex-end;gap:8px;padding:3px 6px;border-top:1px dashed #ccc;font-size:11.5px}" +
    ".ad-fig-ctl button{font:inherit;background:none;border:0;color:#1F6FD1;cursor:pointer;padding:0}" +
    ".ad-fig-ctl button.del{color:#C8352B}" +
    ".ad-empty{border:1px dashed #C9D3E0;border-radius:10px;padding:18px;text-align:center;color:#6B788C;font-size:13px}" +
    ".ad-cam{font:inherit;font-size:11px;line-height:1;border:1px solid #D8E7FA;background:#EDF4FD;color:#1F6FD1;border-radius:6px;padding:3px 5px;cursor:pointer;margin-left:4px;vertical-align:middle}" +
    ".ad-cam b{font-weight:700}" +
    "@media (pointer:coarse){.ad-ctl button{min-height:34px;padding:6px 10px}}" +
    "@media (pointer:fine){.ad-mob{display:none !important}}" +
    "@media (max-width:640px){.ad-grid{grid-template-columns:repeat(min(var(--ad-cols,2),2),minmax(0,1fr))}.ad-fig .ad-img{height:160px}}" +
    "@media print{.ad-toast,.ad-modal,.ad-noprint,.ad-ctl,.ad-ph-acts,.ad-fig-ctl,.ad-cam{display:none !important}.ad-photos.ad-none{display:none}.ad-appr td.ad-s .ad-ph{visibility:hidden}.ad-appr td.ad-s:hover{background:none}.ad-photos{break-before:auto}.ad-cap>select{appearance:none;-webkit-appearance:none}.ad-cap>select[data-empty]{color:transparent}.ad-cap [contenteditable]:empty::before,.ad-appr .ad-n:empty::before{content:none}.ad-empty{display:none}}";
  (function () { var s = document.createElement("style"); s.id = "ad-css"; s.textContent = CSS; (document.head || document.documentElement).appendChild(s); })();

  var tt;
  function toast(msg) {
    var el = document.querySelector(".ad-toast");
    if (!el) { el = document.createElement("div"); el.className = "ad-toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = msg; el.hidden = false; clearTimeout(tt); tt = setTimeout(function () { el.hidden = true; }, 2600);
  }

  // =====================================================================
  // 결재란
  // =====================================================================
  var DEF = P + "appr.default";
  var BASE = { cols: ["담당", "검토", "승인"], names: ["", "", ""] };
  function defLine() {
    var d = lget(DEF, null);
    if (!d || !d.cols || !d.cols.length) d = BASE;
    return { cols: d.cols.slice(), names: (d.names || []).slice(), sh: d.sh || 0, cw: d.cw || 0 };
  }
  function apprState(key) {
    var s = lget(P + "appr." + key, null), d = defLine();
    if (!s || !s.cols) return { own: false, cols: d.cols, names: d.names, sh: d.sh, cw: d.cw, off: !!(s && s.off), signs: (s && s.signs) || [], dates: (s && s.dates) || [] };
    s.own = true; s.names = s.names || []; s.signs = s.signs || []; s.dates = s.dates || []; return s;
  }
  var INST = [];
  function apprSave(key, s, from) {
    lset(P + "appr." + key, { cols: s.cols, names: s.names, signs: s.signs, dates: s.dates, sh: s.sh || 0, cw: s.cw || 0, off: !!s.off });
    INST.forEach(function (it) { if (it.key === key && it.el !== from && document.contains(it.el)) it.draw(); });
  }

  function mountApproval(el, key, opts) {
    opts = opts || {};
    if (!el) return;
    var szOpen = false, lastOff = null;
    function draw() {
      var s = apprState(key), n = s.cols.length;
      el.classList.toggle("ad-off", !!s.off); el.classList.toggle("ad-sized", !!s.cw);
      if (lastOff !== !!s.off) { lastOff = !!s.off; try { el.dispatchEvent(new CustomEvent("ad-appr", { bubbles: true, detail: { off: lastOff } })); } catch (e) {} }
      if (s.off) {
        el.innerHTML = '<div class="ad-ctl ad-offbar ad-noprint">결재란을 뺐습니다(인쇄에도 안 나옵니다) <button type="button" data-a="on">결재란 다시 넣기</button></div>';
        return;
      }
      var sh = s.sh ? ' style="height:' + s.sh + 'px"' : "", cw = s.cw ? ' style="width:' + s.cw + 'px;min-width:' + s.cw + 'px"' : "",
        im = (s.sh || s.cw) ? ' style="' + (s.sh ? "max-height:" + Math.max(14, s.sh - 6) + "px;" : "") + (s.cw ? "max-width:" + Math.max(40, s.cw - 6) + "px" : "") + '"' : "";
      var h = '<table class="ad-appr' + (opts.cls ? " " + opts.cls : "") + '" aria-label="결재란"' + (s.cw ? ' style="width:auto"' : "") + '><tr><th rowspan="3" class="ad-h">' + esc(opts.label || "결<br>재").replace(/&lt;br&gt;/g, "<br>") + "</th>";
      for (var i = 0; i < n; i++) h += '<th' + cw + '><div class="ad-t" contenteditable="true" role="textbox" aria-label="결재 칸 ' + (i + 1) + ' 이름" data-i="' + i + '">' + esc(s.cols[i]) + "</div></th>";
      h += "</tr><tr>";
      for (var j = 0; j < n; j++) {
        var sg = s.signs[j];
        h += '<td class="ad-s"' + sh + ' data-sign="' + j + '" tabindex="0" role="button" aria-label="' + esc(s.cols[j]) + ' 서명' + (sg ? " (서명됨, 누르면 다시 서명)" : " 넣기") + '">' +
          (sg ? '<img src="' + esc(sg) + '"' + im + ' alt="' + esc(s.cols[j]) + ' 서명">' + (s.dates[j] ? '<span class="ad-d">' + esc(String(s.dates[j]).slice(5).replace("-", ".")) + "</span>" : "") : '<span class="ad-ph ad-noprint">서명</span>') + "</td>";
      }
      h += "</tr><tr>";
      for (var k = 0; k < n; k++) h += '<td class="ad-nm"><div class="ad-n" contenteditable="true" role="textbox" aria-label="' + esc(s.cols[k]) + ' 성명" data-ph="성명" data-n="' + k + '">' + esc(s.names[k] || "") + "</div></td>";
      h += "</tr></table>";
      h += '<div class="ad-ctl ad-noprint"><button type="button" data-a="add">＋ 칸</button><button type="button" data-a="del"' + (n <= 1 ? " disabled" : "") + '>－ 칸</button>' +
        '<button type="button" data-a="def" title="지금 결재란(칸 이름·성명)을 모든 서식의 기본값으로">모든 서식 기본으로</button>' +
        (s.own ? '<button type="button" data-a="reset">기본값으로</button>' : "") +
        '<button type="button" data-a="size" aria-expanded="' + szOpen + '">크기 조절</button><button type="button" data-a="off" title="이 서식에서 결재란을 뺍니다. 다시 넣을 수 있습니다">결재란 빼기</button></div>';
      if (szOpen) h += '<div class="ad-ctl ad-sz ad-noprint" role="group" aria-label="결재란 크기"><span class="g">높이 <button type="button" class="st" data-a="h-" aria-label="서명 칸 높이 줄이기">－</button><b>' + (s.sh ? s.sh + "px" : "기본") + '</b><button type="button" class="st" data-a="h+" aria-label="서명 칸 높이 늘리기">＋</button></span><span class="g">너비 <button type="button" class="st" data-a="w-" aria-label="칸 너비 줄이기">－</button><b>' + (s.cw ? s.cw + "px" : "기본") + '</b><button type="button" class="st" data-a="w+" aria-label="칸 너비 늘리기">＋</button></span>' + ((s.sh || s.cw) ? '<button type="button" data-a="sz0">원래 크기</button>' : "") + "</div>";
      el.innerHTML = h;
    }
    function own() { var s = apprState(key); if (!s.own) { s.own = true; } return s; }
    el.addEventListener("input", function (ev) {
      var t = ev.target, s = own();
      if (t.dataset.i != null) s.cols[+t.dataset.i] = t.textContent.trim();
      else if (t.dataset.n != null) s.names[+t.dataset.n] = t.textContent.trim();
      else return;
      apprSave(key, s, el);
    });
    el.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && ev.target.isContentEditable) { ev.preventDefault(); ev.target.blur(); }
      if ((ev.key === "Enter" || ev.key === " ") && ev.target.dataset && ev.target.dataset.sign != null) { ev.preventDefault(); sign(+ev.target.dataset.sign); }
    });
    el.addEventListener("click", function (ev) {
      var c = ev.target.closest("[data-sign]");
      if (c) { sign(+c.dataset.sign); return; }
      var b = ev.target.closest("[data-a]"); if (!b) return;
      var s = own(), a = b.dataset.a;
      if (a === "size") { szOpen = !szOpen; draw(); return; }
      if (a === "h+" || a === "h-" || a === "w+" || a === "w-") {
        var hb = s.sh, wb = s.cw, td = el.querySelector("td.ad-s"), th = el.querySelector(".ad-appr th:not(.ad-h)");
        if (a[0] === "h") { if (!hb) hb = td ? Math.round(td.getBoundingClientRect().height) : 46; s.sh = Math.max(16, Math.min(120, hb + (a[1] === "+" ? 6 : -6))); }
        else { if (!wb) wb = th ? Math.round(th.getBoundingClientRect().width) : 62; s.cw = Math.max(36, Math.min(160, wb + (a[1] === "+" ? 8 : -8))); }
        apprSave(key, s); draw(); return;
      }
      if (a === "sz0") { s.sh = 0; s.cw = 0; apprSave(key, s); draw(); return; }
      if (a === "off" || a === "on") { s.off = a === "off"; szOpen = false; apprSave(key, s); draw(); if (a === "on") { var f = el.querySelector('[data-a="off"]'); if (f) f.focus(); } return; }
      if (a === "add") { if (s.cols.length >= 6) { toast("결재 칸은 6개까지 둘 수 있습니다."); return; } s.cols.push("확인"); s.names.push(""); }
      else if (a === "del") { if (s.cols.length <= 1) return; s.cols.pop(); s.names.pop(); s.signs.length = Math.min(s.signs.length, s.cols.length); s.dates.length = Math.min(s.dates.length, s.cols.length); }
      else if (a === "def") { lset(DEF, { cols: s.cols, names: s.names, sh: s.sh || 0, cw: s.cw || 0 }); toast("이 결재란을 모든 서식의 기본값으로 저장했습니다. 이미 고친 서식은 그대로입니다."); }
      else if (a === "reset") { var sg = s.signs, dt = s.dates, d = defLine(); try { localStorage.removeItem(P + "appr." + key); } catch (e) {} if (sg.some(Boolean)) apprSave(key, { cols: d.cols, names: d.names, signs: sg.slice(0, d.cols.length), dates: dt.slice(0, d.cols.length) }); }
      if (a !== "def" && a !== "reset") apprSave(key, s);
      draw();
    });
    function sign(i) {
      var s = apprState(key);
      openPad({ title: (s.cols[i] || "결재") + " 서명", has: !!s.signs[i], name: s.names[i] || "" }, function (res) {
        var st = own();
        if (res === null) { st.signs[i] = null; st.dates[i] = null; }
        else { st.signs[i] = res; st.dates[i] = ymd(); }
        apprSave(key, st); draw();
      });
    }
    INST = INST.filter(function (it) { return document.contains(it.el) && it.el !== el; });
    INST.push({ key: key, el: el, draw: draw });
    draw();
    return { redraw: draw, setOff: function (off) { var st = own(); if (!!st.off === !!off) return; st.off = !!off; apprSave(key, st); draw(); }, isOff: function () { return !!apprState(key).off; } };
  }

  // 인쇄 전용 서식(화면에 서식이 안 보이는 도구)용: 저장된 결재란을 그대로 그린 읽기 전용 표
  function apprHTML(key) {
    var s = apprState(key), n = s.cols.length;
    if (s.off) return "";
    var cw = s.cw ? ' style="width:' + s.cw + 'px;min-width:' + s.cw + 'px"' : "", sh = s.sh ? ' style="height:' + s.sh + 'px"' : "";
    var h = '<table class="ad-appr"' + (s.cw ? ' style="width:auto"' : "") + '><tr><th rowspan="3" class="ad-h">결<br>재</th>';
    for (var i = 0; i < n; i++) h += "<th" + cw + ">" + esc(s.cols[i]) + "</th>";
    h += "</tr><tr>";
    for (var j = 0; j < n; j++) h += '<td class="ad-s"' + sh + '>' + (s.signs[j] ? '<img src="' + esc(s.signs[j]) + '" alt="">' + (s.dates[j] ? '<span class="ad-d">' + esc(String(s.dates[j]).slice(5).replace("-", ".")) + "</span>" : "") : "") + "</td>";
    h += "</tr><tr>";
    for (var k = 0; k < n; k++) h += '<td class="ad-nm">' + esc(s.names[k] || "") + "</td>";
    return h + "</tr></table>";
  }
  function mountAll(root) { [].forEach.call((root || document).querySelectorAll("[data-appr]"), function (el) { if (!el.dataset.mounted) { el.dataset.mounted = "1"; mountApproval(el, el.dataset.appr); } }); }
  document.addEventListener("DOMContentLoaded", function () { mountAll(document); });

  // ---------- 서명 패드
  function openPad(o, done) {
    var m = document.createElement("div");
    m.className = "ad-modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-label", o.title);
    m.innerHTML = '<div class="ad-box"><h2>' + esc(o.title) + '</h2><p>손가락이나 마우스로 아래 칸에 서명하세요. 서명 이미지는 이 기기의 브라우저에만 저장됩니다.</p><p style="font-size:12.5px;color:#6B788C">이 기능은 인쇄용 서명 이미지를 넣는 기능입니다. 기관 전자 제출 시스템이 요구하는 인증·서명은 해당 기관 안내를 따르세요.</p>' +
      '<canvas class="ad-cv" aria-label="서명 칸"></canvas>' +
      '<div class="ad-row">' + (o.name ? '<button type="button" class="ad-btn g" data-b="stamp">성명 도장으로</button>' : "") +
      (o.has ? '<button type="button" class="ad-btn r" data-b="remove">서명 지우기</button>' : "") +
      '<button type="button" class="ad-btn g" data-b="clear">다시 쓰기</button><button type="button" class="ad-btn g" data-b="cancel">취소</button><button type="button" class="ad-btn" data-b="ok" disabled>저장</button></div></div>';
    document.body.appendChild(m);
    var cv = m.querySelector("canvas"), ctx, drawn = false, down = false, last = null, prev = document.activeElement;
    function size() { var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr; ctx = cv.getContext("2d"); ctx.scale(dpr, dpr); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0B1F3A"; ctx.lineWidth = o.lw || 2.6; }
    size();
    function pt(ev) { var r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
    cv.addEventListener("pointerdown", function (ev) { down = true; last = pt(ev); cv.setPointerCapture(ev.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, 7); ctx.fillStyle = "#0B1F3A"; ctx.fill(); mark(); });
    cv.addEventListener("pointermove", function (ev) { if (!down) return; var p = pt(ev); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; mark(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { cv.addEventListener(t, function () { down = false; }); });
    function mark() { if (!drawn) { drawn = true; m.querySelector('[data-b="ok"]').disabled = false; } }
    function close(v) { m.remove(); document.removeEventListener("keydown", key); if (prev && prev.focus) prev.focus(); if (v !== undefined) done(v); }
    function key(ev) { if (ev.key === "Escape") close(); }
    document.addEventListener("keydown", key);
    function trimmed() {
      // 여백을 잘라 작게 저장
      var w = cv.width, h = cv.height, d = ctx.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (var y = 0; y < h; y += 2) for (var x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 <= x0) return null;
      var pw = x1 - x0 + 12, ph = y1 - y0 + 12, sc = Math.min(1, 240 / pw, 100 / ph), o2 = document.createElement("canvas");
      o2.width = Math.max(1, Math.round(pw * sc)); o2.height = Math.max(1, Math.round(ph * sc));
      o2.getContext("2d").drawImage(cv, x0 - 6, y0 - 6, pw, ph, 0, 0, o2.width, o2.height);
      return o2.toDataURL("image/png");
    }
    function stamp() {
      var c = document.createElement("canvas"), n = o.name.slice(0, 4), s = 96; c.width = s; c.height = s; var g = c.getContext("2d");
      g.strokeStyle = g.fillStyle = "#C8352B"; g.lineWidth = 5; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 5, 0, 7); g.stroke();
      g.font = "700 " + (n.length > 3 ? 20 : 26) + "px 'Malgun Gothic','Apple SD Gothic Neo',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      if (n.length <= 3) g.fillText(n, s / 2, s / 2 + 1); else { g.fillText(n.slice(0, 2), s / 2, s / 2 - 12); g.fillText(n.slice(2), s / 2, s / 2 + 14); }
      return c.toDataURL("image/png");
    }
    m.addEventListener("click", function (ev) {
      if (ev.target === m) { close(); return; }
      var b = ev.target.closest("[data-b]"); if (!b) return;
      var a = b.dataset.b;
      if (a === "clear") { ctx.clearRect(0, 0, cv.width, cv.height); drawn = false; m.querySelector('[data-b="ok"]').disabled = true; }
      else if (a === "cancel") close();
      else if (a === "remove") close(null);
      else if (a === "stamp") close(stamp());
      else if (a === "ok") { var u = trimmed(); close(u || undefined); }
    });
    setTimeout(function () { var f = m.querySelector('[data-b="cancel"]'); if (f) f.focus(); }, 30);
  }

  // =====================================================================
  // 사진 (IndexedDB)
  // =====================================================================
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error("이 브라우저는 사진 저장(IndexedDB)을 지원하지 않습니다.")); return; }
      var r = indexedDB.open("safetake", 1);
      r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains("photos")) { var st = d.createObjectStore("photos", { keyPath: "id" }); st.createIndex("doc", "doc"); } };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error("사진 저장소를 열 수 없습니다.")); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction("photos", mode), st = t.objectStore("photos"), out = fn(st);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); }; t.onabort = function () { rej(t.error || new Error("저장 실패")); };
      });
    });
  }
  function listPhotos(doc) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var r = d.transaction("photos").objectStore("photos").index("doc").getAll(doc);
        r.onsuccess = function () { res((r.result || []).sort(function (a, b) { return a.ord - b.ord; })); }; r.onerror = function () { rej(r.error); };
      });
    });
  }
  function allPhotos() {
    return db().then(function (d) { return new Promise(function (res, rej) { var r = d.transaction("photos").objectStore("photos").getAll(); r.onsuccess = function () { res(r.result || []); }; r.onerror = function () { rej(r.error); }; }); });
  }
  function putPhoto(p) { return tx("readwrite", function (st) { st.put(p); }); }
  function delPhoto(id) { return tx("readwrite", function (st) { st.delete(id); }); }

  function shrink(file) {
    // 긴 변 1600px, JPEG 0.82 로 줄여 저장(원본 수 MB → 200~400KB)
    return new Promise(function (res, rej) {
      if (!/^image\//.test(file.type)) { rej(new Error(file.name + ": 이미지 파일이 아닙니다.")); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var M = 1600, w = img.naturalWidth, h = img.naturalHeight, s = Math.min(1, M / Math.max(w, h)), c = document.createElement("canvas");
        c.width = Math.round(w * s); c.height = Math.round(h * s);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error(file.name + ": 이미지를 읽을 수 없습니다(HEIC는 사진 앱에서 JPG로 공유해 주세요).")); };
      img.src = url;
    });
  }
  var listeners = {};
  function changed(doc) { (listeners[doc] || []).forEach(function (f) { try { f(); } catch (e) {} }); }
  function addFiles(doc, files, rel) {
    files = [].slice.call(files || []);
    if (!files.length) return Promise.resolve(0);
    toast("사진 " + files.length + "장을 줄여서 저장하는 중…");
    return listPhotos(doc).then(function (ex) {
      var ord = ex.reduce(function (m, p) { return Math.max(m, p.ord); }, 0), ok = 0, errs = [];
      return files.reduce(function (pr, f) {
        return pr.then(function () {
          return shrink(f).then(function (data) {
            ord++; ok++;
            var taken = f.lastModified ? ymd(new Date(f.lastModified)) : ymd();
            return putPhoto({ id: doc + ":" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), doc: doc, data: data, caption: "", rel: rel || "", taken: taken, ord: ord, added: ymd() });
          }).catch(function (e) { errs.push(e.message); });
        });
      }, Promise.resolve()).then(function () {
        changed(doc);
        toast(errs.length ? ok + "장 저장, " + errs.length + "장 실패 — " + errs[0] : "사진 " + ok + "장을 첨부했습니다.");
        return ok;
      });
    }).catch(function (e) { toast(e.message || "사진을 저장하지 못했습니다."); return 0; });
  }
  function pick(doc, rel, camera) {
    var i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.multiple = !camera;
    if (camera) i.setAttribute("capture", "environment");
    i.style.display = "none"; document.body.appendChild(i);
    i.addEventListener("change", function () { addFiles(doc, i.files, rel); i.remove(); });
    i.click();
  }

  function mountPhotos(el, doc, opts) {
    opts = opts || {};
    if (!el) return;
    var CK = P + "photos.cols." + doc;
    function draw() {
      listPhotos(doc).then(function (ps) {
        var cols = lget(CK, opts.cols || 2), items = typeof opts.items === "function" ? opts.items() : (opts.items || []);
        el.className = "ad-photos" + (ps.length ? "" : " ad-none");
        var h = '<div class="ad-ph-h"><h3>' + esc(opts.title || "사진 첨부") + (ps.length ? " (" + ps.length + "장)" : "") + '</h3><div class="ad-ph-acts">' +
          '<label class="ad-btn g"><input type="file" accept="image/*" multiple hidden data-f="1">사진 추가</label>' +
          '<label class="ad-btn g ad-mob"><input type="file" accept="image/*" capture="environment" hidden data-f="1">카메라</label>' +
          '<label style="white-space:nowrap">한 줄에 <select data-cols aria-label="한 줄에 들어갈 사진 수">' + [1, 2, 3].map(function (n) { return "<option" + (n === cols ? " selected" : "") + ">" + n + "</option>"; }).join("") + "</select> 장</label></div></div>";
        if (!ps.length) h += '<div class="ad-empty">현장 사진을 붙이면 사진마다 칸이 하나씩 생기고 설명·관련 항목·촬영일을 적을 수 있습니다. 인쇄하면 서식 뒤에 사진대지로 붙습니다.' + (opts.hint ? "<br>" + esc(opts.hint) : "") + "</div>";
        else {
          h += '<div class="ad-grid" style="--ad-cols:' + cols + ";--ad-h:" + (cols === 1 ? "360px" : cols === 3 ? "150px" : "230px") + '">';
          ps.forEach(function (p, i) {
            h += '<figure class="ad-fig" data-id="' + esc(p.id) + '"><div class="ad-img"><img src="' + (IMG_RE.test(p.data || "") ? esc(p.data) : "") + '" alt="' + esc(p.caption || "현장 사진 " + (i + 1)) + '" loading="lazy"></div>' +
              '<div class="ad-cap"><b>사진 ' + (i + 1) + "</b><div contenteditable=\"true\" role=\"textbox\" data-cap data-ph=\"사진 설명 (예: 개구부 덮개 미설치)\">" + esc(p.caption) + "</div>" +
              (items.length || p.rel ? '<b>관련</b><select data-rel aria-label="관련 항목"' + (p.rel ? "" : " data-empty") + '><option value="">— 관련 항목 없음 —</option>' +
                (items.indexOf(p.rel) < 0 && p.rel ? "<option selected>" + esc(p.rel) + "</option>" : "") +
                items.map(function (it) { return "<option" + (it === p.rel ? " selected" : "") + ">" + esc(it) + "</option>"; }).join("") + "</select>" : "") +
              '<b>촬영일</b><div contenteditable="true" role="textbox" data-taken>' + esc(p.taken) + "</div></div>" +
              '<div class="ad-fig-ctl"><button type="button" data-mv="-1"' + (i ? "" : " disabled") + '>↑ 앞으로</button><button type="button" data-mv="1"' + (i < ps.length - 1 ? "" : " disabled") + '>↓ 뒤로</button><button type="button" class="del" data-del>삭제</button></div></figure>';
          });
          h += "</div>";
        }
        el.innerHTML = h;
      }).catch(function (e) {
        el.className = "ad-photos ad-none";
        el.innerHTML = '<div class="ad-empty">' + esc(e.message || "사진 기능을 쓸 수 없는 환경입니다.") + "</div>";
      });
    }
    var tm;
    el.addEventListener("change", function (ev) {
      var t = ev.target;
      if (t.dataset.f) { addFiles(doc, t.files); t.value = ""; return; }
      if (t.dataset.cols != null) { lset(CK, +t.value); draw(); return; }
      if (t.dataset.rel != null) { t.toggleAttribute("data-empty", !t.value); upd(t, { rel: t.value }); }
    });
    el.addEventListener("input", function (ev) {
      var t = ev.target;
      if (t.dataset.cap != null) { clearTimeout(tm); tm = setTimeout(function () { upd(t, { caption: t.textContent.trim() }); }, 300); }
      if (t.dataset.taken != null) { clearTimeout(tm); tm = setTimeout(function () { upd(t, { taken: t.textContent.trim() }); }, 300); }
    });
    el.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && ev.target.isContentEditable) { ev.preventDefault(); ev.target.blur(); } });
    function upd(t, patch) {
      var id = t.closest("[data-id]").dataset.id;
      listPhotos(doc).then(function (ps) { var p = ps.filter(function (x) { return x.id === id; })[0]; if (!p) return; Object.keys(patch).forEach(function (k) { p[k] = patch[k]; }); return putPhoto(p); }).then(function () { (listeners[doc] || []).forEach(function (f) { if (f !== draw) try { f(); } catch (e) {} }); });
    }
    el.addEventListener("click", function (ev) {
      var fig = ev.target.closest("[data-id]"); if (!fig) return;
      var id = fig.dataset.id;
      if (ev.target.closest("[data-del]")) {
        if (!window.confirm("이 사진을 삭제할까요?")) return;
        delPhoto(id).then(function () { changed(doc); });
        return;
      }
      var mv = ev.target.closest("[data-mv]");
      if (mv) {
        listPhotos(doc).then(function (ps) {
          var i = ps.findIndex(function (p) { return p.id === id; }), j = i + (+mv.dataset.mv);
          if (i < 0 || j < 0 || j >= ps.length) return;
          var a = ps[i].ord; ps[i].ord = ps[j].ord; ps[j].ord = a;
          return Promise.all([putPhoto(ps[i]), putPhoto(ps[j])]);
        }).then(function () { changed(doc); });
      }
    });
    (listeners[doc] = listeners[doc] || []).push(draw);
    draw();
    return { redraw: draw };
  }
  function countPhotos(doc) { return listPhotos(doc).then(function (ps) { var m = {}; ps.forEach(function (p) { if (p.rel) m[p.rel] = (m[p.rel] || 0) + 1; }); return { total: ps.length, byRel: m }; }).catch(function () { return { total: 0, byRel: {} }; }); }
  function onPhotos(doc, fn) { (listeners[doc] = listeners[doc] || []).push(fn); }
  function clearPhotos(doc) { return listPhotos(doc).then(function (ps) { return Promise.all(ps.map(function (p) { return delPhoto(p.id); })); }).then(function () { changed(doc); }).catch(function () {}); }

  // =====================================================================
  // 내 데이터 백업 — localStorage("safetake.*") + 사진을 JSON 하나로
  // =====================================================================
  function localKeys() { var ks = []; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(P) === 0) ks.push(k); } } catch (e) {} return ks.sort(); }
  function summary() {
    var ks = localKeys().filter(function (k) { return k !== P + "migrated"; }), bytes = 0;   // 'migrated' 는 처음 열 때 저절로 생기는 표시라 세지 않는다
    ks.forEach(function (k) { try { bytes += (localStorage.getItem(k) || "").length * 2; } catch (e) {} });
    var forms = ks.filter(function (k) { return /^safetake\.form\./.test(k); }).length;
    return allPhotos().then(function (ps) { ps.forEach(function (p) { bytes += (p.data || "").length; }); return { keys: ks.length, forms: forms, photos: ps.length, bytes: bytes }; })
      .catch(function () { return { keys: ks.length, forms: forms, photos: 0, bytes: bytes }; });
  }
  // 2026-12-02 마지막 백업 시각 — 'safetake.' 밖의 키라 백업 파일에 들어가지 않고(다른 기기로 옮겨 가지 않음) 최근 작성 기록도 건드리지 않는다
  var BK_AT = "safeplum.backupAt";
  function backupInfo() {
    var at = 0; try { at = +localStorage.getItem(BK_AT) || 0; } catch (e) {}
    var changed = recent().filter(function (x) { return x.at > at; }).length;
    return { at: at, changed: changed };
  }
  function agoText(t) {
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var days = Math.ceil((d0.getTime() - t) / 864e5);
    return t >= d0.getTime() ? "오늘" : days <= 1 ? "어제" : days + "일 전";
  }
  function whenText(t) { var d = new Date(t); return ymd(d) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + " (" + agoText(t) + ")"; }
  function exportAll() {
    var data = {};
    localKeys().forEach(function (k) { try { data[k] = localStorage.getItem(k); } catch (e) {} });
    return allPhotos().catch(function () { return []; }).then(function (ps) {
      var out = { app: "SafePlum", format: "safetake-backup", version: 1, exported: new Date().toISOString(), origin: location.origin, localStorage: data, photos: ps };
      var blob = new Blob([JSON.stringify(out)], { type: "application/json" });
      var a = document.createElement("a"), d = new Date();
      a.href = URL.createObjectURL(blob);
      var name = "SafePlum_백업_" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "_" + pad(d.getHours()) + pad(d.getMinutes()) + ".json";
      a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      try { localStorage.setItem(BK_AT, String(Date.now())); } catch (e) {}   // 2026-12-02 마지막 백업 시각(내려받기 완료까지는 알 수 없어 '받기를 누른 때')
      return { keys: Object.keys(data).length, photos: ps.length, name: name };
    });
  }
  function importAll(file) {
    return new Promise(function (res, rej) {
      if (!file) { rej(new Error("파일을 고르세요.")); return; }
      if (file.size > 300 * 1024 * 1024) { rej(new Error("파일이 너무 큽니다(300MB 초과).")); return; }
      var r = new FileReader();
      r.onload = function () {
        var d;
        try { d = JSON.parse(r.result); } catch (e) { rej(new Error("백업 파일(JSON)을 읽을 수 없습니다.")); return; }
        if (!d || (d.format !== "safetake-backup" && d.format !== ["anjeon", "duck-backup"].join("")) || typeof d.localStorage !== "object") { rej(new Error("SafePlum 백업 파일이 아닙니다.")); return; }
        var n = 0, bad = 0;
        Object.keys(d.localStorage).forEach(function (k) {
          var ok0 = ["anjeon", "duck."].join(""), nk = k.indexOf(ok0) === 0 ? P + k.slice(ok0.length) : k;
          if (nk.indexOf(P) !== 0 || typeof d.localStorage[k] !== "string") { bad++; return; }
          if (BAD_RE.test(d.localStorage[k])) { bad++; return; }   // 2026-11-27 보안: 스크립트를 심은 값은 불러오지 않는다
          try { localStorage.setItem(nk, d.localStorage[k]); n++; } catch (e) { bad++; }
        });
        var ps = Array.isArray(d.photos) ? d.photos.filter(function (p) { return p && typeof p.id === "string" && typeof p.doc === "string" && IMG_RE.test(p.data || ""); }) : [];
        (ps.length ? tx("readwrite", function (st) { ps.forEach(function (p) { st.put({ id: p.id, doc: p.doc, data: p.data, caption: String(p.caption || ""), rel: String(p.rel || ""), taken: String(p.taken || ""), ord: +p.ord || 0, added: String(p.added || "") }); }); }) : Promise.resolve())
          .then(function () { res({ keys: n, photos: ps.length, skipped: bad }); }, function (e) { res({ keys: n, photos: 0, skipped: bad, photoError: e && e.message }); });
      };
      r.onerror = function () { rej(new Error("파일을 읽지 못했습니다.")); };
      r.readAsText(file);
    });
  }
  function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB"; }
  function openDataModal() {
    var m = document.createElement("div");
    m.className = "ad-modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-labelledby", "adDataT");
    m.innerHTML = '<div class="ad-box"><h2 id="adDataT">작성 내용 백업 · 옮기기</h2>' +
      '<p>SafePlum 작성 도구에 쓴 내용은 서버나 회원 계정이 아니라 <b>이 기기의 이 브라우저</b>에만 저장됩니다. 기기를 바꾸거나 브라우저 기록을 지우면 보이지 않으니, 백업 파일로 옮겨 두세요.</p>' +
      (INAPP ? '<p class="ad-caut">' + INAPP + ' 안 브라우저에서 쓴 내용은 ' + INAPP + ' 안에만 저장됩니다. 크롬·사파리로 옮기려면 여기서 백업 파일을 받아 그쪽에서 불러오세요.</p>' : '') +
      (IS_SAFARI ? '<p class="ad-caut">아이폰·맥 Safari는 이 사이트를 7일 넘게 열지 않으면 저장 내용을 지울 수 있습니다. 홈 화면에 추가해 쓰거나, 작성한 날 백업 파일을 받아 두세요.</p>' : '') +
      '<p class="ad-sum" data-sum>저장된 내용을 세는 중…</p>' +
      '<div class="ad-step"><h3>1. 백업 받기</h3>' +
      '<p>버튼을 누르면 <b>SafePlum_백업_날짜.json</b> 파일 하나가 다운로드 폴더(휴대폰은 \'다운로드\' 또는 \'파일\' 앱)에 저장됩니다. 서식 입력값, 보관함 일지, 결재란, 서명, 첨부 사진이 모두 들어 있습니다.</p>' +
      '<div class="ad-row"><button type="button" class="ad-btn" data-b="exp">백업 파일 받기</button></div>' +
      '<p class="ad-done" data-done role="status" hidden></p></div>' +
      '<div class="ad-step"><h3>2. 이럴 때 꺼내 씁니다</h3><ul>' +
      '<li>새 PC나 휴대폰으로 바꿀 때</li><li>크롬에서 엣지처럼 다른 브라우저로 옮길 때</li><li>브라우저 기록 삭제·PC 초기화 전에 받아 두고, 끝난 뒤 다시 넣을 때</li></ul></div>' +
      '<div class="ad-step"><h3>3. 되살리는 법</h3><ol>' +
      '<li>새 기기(또는 브라우저)에서 safeplum.com 을 엽니다.</li><li>화면 맨 아래 <b>\'작성 내용 백업\'</b>을 누릅니다(작성기 화면은 입력 칸 맨 아래).</li>' +
      '<li><b>\'백업 불러오기\'</b>를 눌러 받아 둔 파일을 고릅니다.</li><li>저절로 새로고침되면 보관함·결재란·사진이 그대로 돌아옵니다.</li></ol>' +
      '<p class="ad-caut">불러오기는 합치지 않고 같은 항목을 파일 내용으로 덮어씁니다. 새 기기에서는 아무것도 쓰기 전에 불러오세요.</p>' +
      '<div class="ad-row"><label class="ad-btn g"><input type="file" accept="application/json,.json" hidden data-imp>백업 불러오기</label></div></div>' +
      '<p style="margin-top:12px;font-size:13px">백업 파일은 더블클릭해서 보는 파일이 아닙니다(열면 알아볼 수 없는 글자가 나옵니다). 문서로 보관하거나 제출하려면 작성기에서 인쇄 → PDF로 저장하세요.</p>' +
      '<details class="ad-more"><summary>저장 위치 · 개인정보 · 삭제</summary><ul>' +
      '<li><b>저장 위치</b> — 서식·도구 입력값, 결재란 이름, 인쇄용 서명 이미지: localStorage / 첨부 사진: IndexedDB</li>' +
      '<li><b>백업 파일</b> — 위 항목이 전부 들어 있어 파일을 받은 사람은 내용을 모두 볼 수 있습니다. 다른 사람에게 보내지 말고, USB·내 메일·내 클라우드처럼 나만 여는 곳에 두세요. 서버로는 아무것도 보내지 않습니다.</li>' +
      '<li><b>건강정보</b> — 건강진단 결과·질병명 등은 꼭 필요한 만큼만 적고, 이름 대신 관리번호를 쓰세요.</li>' +
      '<li><b>공용 PC</b> — 다른 사람도 같은 브라우저에서 내용을 볼 수 있습니다. 쓰고 나면 아래에서 삭제하세요.</li></ul>' +
      '<button type="button" class="ad-btn r" data-b="wipe">이 브라우저의 SafePlum 데이터 모두 삭제</button></details>' +
      '<div class="ad-row"><button type="button" class="ad-btn g" data-b="close">닫기</button></div></div>';
    document.body.appendChild(m);
    var prev = document.activeElement;
    function sum() {
      summary().then(function (s) {
        var el = m.querySelector("[data-sum]"); if (!el) return;
        var bi = backupInfo(), t;
        if (!s.keys && !s.photos) { el.innerHTML = "이 브라우저에는 아직 저장된 내용이 없습니다. 다른 기기에서 받은 백업 파일이 있으면 아래 3번 '백업 불러오기'로 넣으세요."; return; }
        t = "이 브라우저에 <b>저장 항목 " + s.keys + "개</b>(서식 " + s.forms + "종 포함), <b>사진 " + s.photos + "장</b>, 약 " + kb(s.bytes) + "가 있습니다.<br>";
        if (!bi.at) t += '<span class="ad-warn">아직 이 브라우저에서 백업 파일을 받은 적이 없습니다.</span>';
        else t += "마지막 백업: <b>" + esc(whenText(bi.at)) + "</b>" + (bi.changed ? ' · <span class="ad-warn">그 뒤 고친 작성기 ' + bi.changed + "개</span>" : " · 그 뒤 고친 작성기 없음");
        el.innerHTML = t;
      });
    }
    sum();
    function close() { m.remove(); document.removeEventListener("keydown", key); if (prev && prev.focus) prev.focus(); }
    function key(ev) { if (ev.key === "Escape") close(); }
    document.addEventListener("keydown", key);
    m.addEventListener("click", function (ev) {
      if (ev.target === m) { close(); return; }
      var b = ev.target.closest("[data-b]"); if (!b) return;
      if (b.dataset.b === "close") close();
      if (b.dataset.b === "wipe") {
        if (!window.confirm("이 브라우저에 저장된 SafePlum 서식·도구 입력값, 서명 이미지, 사진을 모두 지웁니다. 되돌릴 수 없습니다. 계속할까요?")) return;
        var ks = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("safetake.") === 0) ks.push(k); }
        ks.forEach(function (k) { localStorage.removeItem(k); });
        try { localStorage.removeItem(BK_AT); } catch (e) {}
        var done = function () { toast("삭제했습니다 — 항목 " + ks.length + "개와 사진. 새로고침합니다."); setTimeout(function () { location.reload(); }, 900); };
        try { var rq = indexedDB.deleteDatabase("safetake"); rq.onsuccess = done; rq.onerror = done; rq.onblocked = done; } catch (e) { done(); }
      }
      if (b.dataset.b === "exp") {
        b.disabled = true;
        exportAll().then(function (r) {
          var dn = m.querySelector("[data-done]");
          dn.innerHTML = "<b>" + esc(r.name) + "</b> 파일을 받았습니다(항목 " + r.keys + "개, 사진 " + r.photos + "장). 다운로드 폴더를 확인하세요.<br>" +
            "이 파일은 열어 보는 파일이 아니라, 새 기기에서 아래 3번 <b>'백업 불러오기'</b>로 넣는 파일입니다. 지금 USB·내 메일·내 클라우드로 옮겨 두면 기기를 잃어버려도 되살릴 수 있습니다.";
          dn.hidden = false; sum();
        }).catch(function (e) { toast("백업 파일을 만들지 못했습니다: " + (e.message || e)); }).then(function () { b.disabled = false; });
      }
    });
    m.querySelector("[data-imp]").addEventListener("change", function (ev) {
      var f = ev.target.files[0]; ev.target.value = "";
      if (!f) return;
      if (!window.confirm("'" + f.name + "' 내용으로 이 브라우저의 같은 항목을 덮어씁니다. 계속할까요?\n\n덮어쓰기 전에 지금 내용을 백업 파일로 먼저 받습니다(실수로 옛 파일을 넣었을 때 되돌리는 용도).")) return;
      // 2026-12-16 레드팀 D-13: 옛 백업을 잘못 넣어도 되돌릴 수 있게 지금 내용을 먼저 받는다(저장된 것이 있을 때만)
      (localKeys().length ? exportAll().catch(function () {}) : Promise.resolve())
      .then(function () { return importAll(f); }).then(function (r) { toast("불러왔습니다 — 항목 " + r.keys + "개, 사진 " + r.photos + "장" + (r.skipped ? " (건너뜀 " + r.skipped + ")" : "") + ". 새로고침합니다."); sum(); setTimeout(function () { location.reload(); }, 1400); })
        .catch(function (e) { toast(e.message || "불러오지 못했습니다."); });
    });
    setTimeout(function () { var f = m.querySelector('[data-b="exp"]'); if (f) f.focus(); }, 30);
  }
  document.addEventListener("click", function (ev) { if (ev.target.closest && ev.target.closest("[data-mydata]")) { ev.preventDefault(); openDataModal(); } });

  // ---------- 최근 작성 문서(2026-11-23) — 작성기·도구 화면에서 문서 데이터가 저장될 때마다 '어느 작성기를 언제 썼는지'만 기록한다.
  // 홈의 '이어서 쓰기'가 읽는다. 문서 내용은 기록하지 않는다(제목은 화면 제목). 이 기기 브라우저에만 남는다.
  var RECENT = P + "recent", RECENT_SKIP = /^safetake\.(recent|company|profile|appr\.|draft\.|noteprint\.|foot\.|migrated|adm|aiin|risk\.(cfg|tpl)|tbm\.(opts|v1))/;
  function pageTitle() {
    var h = document.querySelector("main h1, #fTitle, .toolbar h1, header h1, h1");
    var t = (h && h.textContent || document.title || "").replace(/\s*[|·]\s*(무료 양식|SafePlum|세이프플럼).*$/, "").trim();
    return t.slice(0, 40);
  }
  var recentAt = 0;
  function noteRecent(key) {
    if (!/^\/(?:[^/]+\/)*tools\//.test(location.pathname) || RECENT_SKIP.test(key)) return;
    var now = Date.now(); if (now - recentAt < 4000) return; recentAt = now;
    try {
      var path = location.pathname.replace(/index\.html$/, ""), a = JSON.parse(_get.call(localStorage, RECENT) || "[]");
      if (!Array.isArray(a)) a = [];
      a = a.filter(function (x) { return x && x.p !== path; });
      a.unshift({ p: path, t: pageTitle(), at: now });
      _set.call(localStorage, RECENT, JSON.stringify(a.slice(0, 12)));
    } catch (e) {}
  }
  var _set = Storage.prototype.setItem, _get = Storage.prototype.getItem;
  try {
    Storage.prototype.setItem = function (k, v) { _set.call(this, k, v); if (this === window.localStorage && typeof k === "string" && k.indexOf(P) === 0) noteRecent(k); };
  } catch (e) {}
  function recent() { try { var a = JSON.parse(_get.call(localStorage, RECENT) || "[]"); return Array.isArray(a) ? a.filter(function (x) { return x && x.p && x.at; }) : []; } catch (e) { return []; } }

  // ---------- 작성 중 내용 자동 보관(2026-11-23) — '기록 추가'를 누르기 전에 새로 고침·앱 전환으로 적던 값이 사라지지 않게.
  // keepDraft(이름, [칸 id...]) → { clear() }. 기록을 추가·취소한 뒤 clear() 를 부른다. 24시간 지난 초안은 버린다.
  // 건강정보 등 민감정보를 다루는 화면에는 쓰지 않는다(그런 화면은 일부러 저장하지 않음).
  function keepDraft(name, ids, opts) {
    opts = opts || {};
    var key = P + "draft." + name, timer = 0, restoring = false;
    function els() { return ids.map(function (id) { return document.getElementById(id); }).filter(Boolean); }
    function val(el) { return el.type === "checkbox" ? (el.checked ? "1" : "") : el.value; }
    var base = {};   // 처음 열었을 때 값(오늘 날짜·지난 기록에서 미리 채운 값) — 이것과 달라진 칸이 있어야 '작성 중'으로 본다
    els().forEach(function (el) { base[el.id] = val(el); });
    function read() { var v = {}, any = false; els().forEach(function (el) { var x = val(el); v[el.id] = x; if (x !== base[el.id] && (opts.ignore || []).indexOf(el.id) < 0) any = true; }); return any ? v : null; }
    function store() { if (restoring || (opts.skip && opts.skip())) return; var v = read(); try { if (v) localStorage.setItem(key, JSON.stringify({ t: Date.now(), v: v })); else localStorage.removeItem(key); } catch (e) {} }
    var d = lget(key, null);
    if (d && d.v && Date.now() - (d.t || 0) < 864e5) {
      restoring = true;
      els().forEach(function (el) { if (!(el.id in d.v)) return; if (el.type === "checkbox") el.checked = !!d.v[el.id]; else el.value = d.v[el.id]; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
      restoring = false;
      toast("작성 중이던 내용을 다시 불러왔습니다.");
    } else if (d) { try { localStorage.removeItem(key); } catch (e) {} }
    els().forEach(function (el) { el.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(store, 300); }); el.addEventListener("change", store); });
    window.addEventListener("pagehide", store);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") store(); });
    return { clear: function () { clearTimeout(timer); try { localStorage.removeItem(key); } catch (e) {} setTimeout(function () { els().forEach(function (el) { base[el.id] = val(el); }); }, 0); }, save: store };
  }

  window.ADoc = { recent: recent, keepDraft: keepDraft, mountApproval: mountApproval, apprHTML: apprHTML, mountAll: mountAll, mountPhotos: mountPhotos, pickPhoto: pick, addFiles: addFiles, countPhotos: countPhotos, onPhotos: onPhotos, clearPhotos: clearPhotos,
    listPhotos: listPhotos, putPhoto: putPhoto, delPhoto: delPhoto, shrink: shrink, signPad: openPad,
    exportAll: exportAll, importAll: importAll, openDataModal: openDataModal, backupInfo: backupInfo, backupWhen: function (t) { return agoText(t); }, toast: toast, esc: esc, ymd: ymd };
})();
