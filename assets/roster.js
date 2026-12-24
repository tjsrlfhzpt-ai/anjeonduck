/* 공용 근로자 명단 (2026-12-24) — TBM 일지·교육 일지·작업허가서·교육/위험예지훈련 간단버전이 함께 쓴다.
   한 번 적어 두면 여러 서류에서 불러온다. 이 브라우저(localStorage)에만 저장하고 서버로 보내지 않는다. '작성 내용 백업'에 함께 들어간다.
   쓰는 법: SPRoster.bind({ get: 지금 문서 명단 → [{o:소속,p:직위,n:성명}], put: 받은 명단 넣기 → 넣은 수 }) + 아무 곳에나 <button data-roster> */
(function () {
  "use strict";
  var K = "safetake.roster", MAX = 500, API = null, dlg = null;
  function s(v, n) { return typeof v === "string" ? v.replace(/[\r\n\t]+/g, " ").trim().slice(0, n) : ""; }
  function one(x) { x = x || {}; return { o: s(x.o, 40), p: s(x.p, 30), n: s(x.n, 30) }; }
  function load() { try { var a = JSON.parse(localStorage.getItem(K) || "[]"); return (Array.isArray(a) ? a : []).map(one).filter(function (x) { return x.n; }).slice(0, MAX); } catch (e) { return []; } }
  function store(a) { try { localStorage.setItem(K, JSON.stringify(a)); return true; } catch (e) { return false; } }
  function parse(t) {   // 한 줄에 한 명: 성명 / 소속, 성명 / 소속, 직위, 성명 (쉼표·탭)
    var seen = {}, out = [];
    String(t || "").split(/\r?\n/).forEach(function (l) {
      var a = l.split(/[\t,，]/).map(function (x) { return x.trim(); }); while (a.length > 1 && !a[a.length - 1]) a.pop();
      var x = one(a.length === 1 ? { n: a[0] } : a.length === 2 ? { o: a[0], n: a[1] } : { o: a[0], p: a[1], n: a.slice(2).join(" ") }), k = x.o + "|" + x.n;
      if (x.n && !seen[k]) { seen[k] = 1; out.push(x); }
    });
    return out;
  }
  function text(a) { return a.map(function (x) { return x.p ? [x.o, x.p, x.n].join(", ") : x.o ? x.o + ", " + x.n : x.n; }).join("\n"); }
  function toast(m) { if (window.ADoc && ADoc.toast) ADoc.toast(m); }
  function css() {
    if (document.getElementById("sprCss")) return; var c = document.createElement("style"); c.id = "sprCss";
    c.textContent = ".spr{border:0;border-radius:14px;padding:0;width:min(520px,calc(100vw - 24px));max-height:calc(100dvh - 32px);color:#0f172a;background:#fff;font-family:inherit}.spr::backdrop{background:rgba(15,23,42,.5)}.spr form{display:flex;flex-direction:column;gap:12px;padding:18px}.spr h2{font-size:18px;font-weight:800;margin:0}.spr p{font-size:13px;line-height:1.6;color:#475569;margin:0}.spr label{font-size:14px;font-weight:700;display:flex;flex-direction:column;gap:6px}.spr textarea,.spr select{font:inherit;font-weight:400;font-size:16px;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;width:100%;background:#fff;color:#0f172a;box-sizing:border-box}.spr textarea{min-height:190px;resize:vertical;line-height:1.6}.spr select{height:44px;padding:0 12px}.spr button{font:inherit;font-size:15px;font-weight:700;min-height:46px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer;padding:0 12px}.spr button.main{background:#1d4ed8;border-color:#1d4ed8;color:#fff}.spr button:disabled{opacity:.5;cursor:default}.spr .r{display:grid;grid-template-columns:1fr 1fr;gap:8px}@media print{.spr{display:none!important}}";
    document.head.appendChild(c);
  }
  function build() {
    css(); dlg = document.createElement("dialog"); dlg.className = "spr no-print"; dlg.setAttribute("aria-labelledby", "sprH");
    dlg.innerHTML = '<form method="dialog"><h2 id="sprH">공용 근로자 명단</h2><p>한 번 적어 두면 TBM·교육·작업허가서에서 불러올 수 있습니다. 이 기기에만 저장됩니다.</p>' +
      '<label>명단 (한 줄에 한 명)<textarea id="sprT" placeholder="홍길동&#10;생산1팀, 김철수&#10;생산1팀, 반장, 이영희"></textarea></label><p id="sprC" role="status"></p>' +
      '<label id="sprOL">넣을 소속<select id="sprO"></select></label><button type="button" class="main" id="sprPut">이 문서에 넣기</button>' +
      '<div class="r"><button type="button" id="sprGet">이 문서 명단 더하기</button><button type="button" id="sprSave">저장하고 닫기</button></div><button type="button" id="sprX">취소</button></form>';
    document.body.appendChild(dlg); var $ = function (i) { return dlg.querySelector("#" + i); };
    function draw() {
      var a = parse($("sprT").value), g = [], v = $("sprO").value; a.forEach(function (x) { if (x.o && g.indexOf(x.o) < 0) g.push(x.o); });
      $("sprO").textContent = ""; [["", "전체 (" + a.length + "명)"]].concat(g.map(function (o) { return [o, o + " (" + a.filter(function (x) { return x.o === o; }).length + "명)"]; })).forEach(function (x) { $("sprO").add(new Option(x[1], x[0])); });
      $("sprO").value = g.indexOf(v) >= 0 ? v : ""; $("sprOL").hidden = !g.length; $("sprOL").style.display = g.length ? "" : "none";
      $("sprPut").disabled = !a.length; $("sprC").textContent = a.length ? a.length + "명" + (a.length > MAX ? " — " + MAX + "명까지만 저장됩니다" : "") : "아직 명단이 없습니다.";
    }
    function save() { var a = parse($("sprT").value).slice(0, MAX); if (!store(a)) { toast("이 브라우저에 저장하지 못했습니다."); return null; } return a; }
    $("sprT").addEventListener("input", draw);
    $("sprGet").addEventListener("click", function () { var a = (API.get() || []).map(one).filter(function (x) { return x.n; }), b = parse($("sprT").value), n = parse(text(b.concat(a))); if (!a.length) { toast("이 문서에 적힌 이름이 없습니다."); return; } $("sprT").value = text(n); draw(); toast(n.length - b.length + "명을 더했습니다."); });
    $("sprSave").addEventListener("click", function () { var a = save(); if (a) { dlg.close(); toast("공용 명단 " + a.length + "명을 저장했습니다."); } });
    $("sprPut").addEventListener("click", function () { var a = save(), o = $("sprO").value; if (!a) return; a = a.filter(function (x) { return !o || x.o === o; }); dlg.close(); var n = API.put(a); toast(n ? n + "명을 넣었습니다." + (n < a.length ? " 이미 있거나 칸이 모자라 " + (a.length - n) + "명은 넣지 않았습니다." : "") : "새로 넣을 사람이 없습니다."); });
    $("sprX").addEventListener("click", function () { dlg.close(); });
    dlg._open = function () { $("sprT").value = text(load()); $("sprO").value = ""; draw(); dlg.showModal(); };
  }
  document.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest("[data-roster]"); if (!b || !API) return; ev.preventDefault(); if (!dlg) build(); dlg._open(); });
  window.SPRoster = { bind: function (o) { API = o; }, load: load, parse: parse };
})();
