/* 하루 방문자 수 집계 */
// 2026-12-27: 검색 로봇(네이버 Yeti·Meta·Bing 등)이 방문자의 대부분으로 잡히던 것 — 로봇 이름이 있으면 세지 않고,
//             사람은 화면을 만지거나(누르기·스크롤·키) 8초 넘게 보고 있을 때 센다.
var SPBOT = /bot|crawl|spider|slurp|yeti|indexer|externalhit|bird-user|headless|lighthouse|preview|python|curl/i.test(navigator.userAgent || "");
function SPHUMAN(fn) {
  var done = false, ev = ["pointerdown", "touchstart", "wheel", "keydown", "scroll"], t = 0;
  function go() { if (done) return; done = true; clearInterval(iv); ev.forEach(function (k) { window.removeEventListener(k, go, true); }); fn(); }
  ev.forEach(function (k) { window.addEventListener(k, go, { capture: true, passive: true }); });
  var iv = setInterval(function () { if (document.visibilityState === "visible" && ++t >= 8) go(); }, 1000);
}
// 0-1) 하루 방문자 수: 이 브라우저가 오늘 처음 온 것이면 '오늘만 쓰는 임의 번호'를 한 번 보낸다.
  //      번호는 날마다 새로 만들고 계정·기기 정보와 묶지 않는다. 실패해도 화면에는 영향이 없다.
  (function () {
    var cfg = document.currentScript || document.getElementById("stPing"); if (!cfg || !cfg.getAttribute("data-url") || !window.fetch || !window.crypto || navigator.webdriver || SPBOT) return;
    try {
      var d = new Date(new Date().getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10), K = "safetake.visit";
      var cur = JSON.parse(localStorage.getItem(K) || "null");
      if (cur && cur.d === d) return;
      SPHUMAN(function () { try {
      var b = new Uint8Array(12); crypto.getRandomValues(b);
      var id = Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
      localStorage.setItem(K, JSON.stringify({ d: d }));   // 번호는 저장하지 않는다(보내고 버린다)
      fetch(cfg.getAttribute("data-url") + "/rest/v1/rpc/visit_ping", { method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", apikey: cfg.getAttribute("data-key"), Authorization: "Bearer " + cfg.getAttribute("data-key") },
        body: JSON.stringify({ p_vid: id }) }).catch(function () {});
      } catch (e) {} });
    } catch (e) {}
  })();

// 0-2) SNS·블로그 유입: 주소에 utm_source 가 붙어 들어온 방문을 채널·분야·게시물별로 '횟수만' 센다(방문자를 구분하는 값은 보내지 않는다).
//      같은 탭에서 같은 게시물 주소는 한 번만 센다. supabase/utm.sql 을 실행하기 전에는 요청이 조용히 실패하고 화면에는 영향이 없다.
  (function () {
    var cfg = document.currentScript || document.getElementById("stPing"); if (!cfg || !cfg.getAttribute("data-url") || !window.fetch || navigator.webdriver || SPBOT) return;
    try {
      var q = new URLSearchParams(location.search), ok = /^[0-9A-Za-z_.-]{1,40}$/, src = q.get("utm_source") || "";
      if (!ok.test(src)) return;
      var f = function (k) { var v = q.get(k) || ""; return ok.test(v) ? v : ""; };
      var b = { p_source: src, p_medium: f("utm_medium"), p_campaign: f("utm_campaign"), p_content: f("utm_content") };
      var K = "safeplum.utm." + b.p_source + "." + b.p_content;
      try { if (sessionStorage.getItem(K)) return; sessionStorage.setItem(K, "1"); } catch (e) {}
      fetch(cfg.getAttribute("data-url") + "/rest/v1/rpc/utm_ping", { method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", apikey: cfg.getAttribute("data-key"), Authorization: "Bearer " + cfg.getAttribute("data-key") },
        body: JSON.stringify(b) }).catch(function () {});
    } catch (e) {}
  })();

// 0-3) 화면별 이용(2026-11-30): '어느 화면이 몇 번 열렸고, 어디서 들어왔고(유입 사이트 이름만), 몇 번 인쇄됐는지' 횟수만 센다.
//      방문자를 구분하는 값은 보내지 않는다. 브라우저가 추적 거부(Do Not Track·GPC)를 켜 두었으면 세지 않는다.
//      supabase/pagestats.sql 을 실행하기 전에는 요청이 조용히 실패하고 화면에는 영향이 없다.
  (function () {
    var cfg = document.currentScript || document.getElementById("stPing"); if (!cfg || !cfg.getAttribute("data-url") || !window.fetch || navigator.webdriver || SPBOT) return;
    if (navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true) return;
    try {
      var path = location.pathname.replace(/^\/+/, "").replace(/index\.html$/, "");
      if (!/^[0-9A-Za-z_.\/-]{0,160}$/.test(path)) return;
      var ref = "";
      try { var r = document.referrer ? new URL(document.referrer) : null; if (r && r.hostname && r.hostname !== location.hostname) ref = r.hostname.toLowerCase().replace(/^www\./, ""); } catch (e) {}
      if (!/^[0-9a-z.-]{3,80}$/.test(ref)) ref = "";
      var send = function (kind) {
        fetch(cfg.getAttribute("data-url") + "/rest/v1/rpc/page_ping", { method: "POST", keepalive: true,
          headers: { "Content-Type": "application/json", apikey: cfg.getAttribute("data-key"), Authorization: "Bearer " + cfg.getAttribute("data-key") },
          body: JSON.stringify({ p_kind: kind, p_path: path, p_ref: kind === "view" ? ref : "" }) }).catch(function () {});
      };
      // 새로 고침을 거듭해도 같은 탭의 같은 화면은 한 번만 센다
      var K = "safeplum.pv." + path;
      SPHUMAN(function () {
        var seen = false; try { seen = !!sessionStorage.getItem(K); sessionStorage.setItem(K, "1"); } catch (e) {}
        if (!seen) send("view");
      });
      var printed = false;
      window.addEventListener("afterprint", function () { if (!printed) { printed = true; send("print"); } });
      // 양식·파일 내려받기(2026-11-30): 사이트 안 파일(assets/files/) 링크를 누르면 파일 경로로 한 번 센다(같은 탭·같은 파일은 한 번). 자료실 '인기순'용
      document.addEventListener("click", function (ev) {
        var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null; if (!a) return;
        try {
          var u = new URL(a.getAttribute("href"), location.href); if (u.origin !== location.origin) return;
          var fp = u.pathname.replace(/^\/+/, ""); if (!/^assets\/files\/[0-9A-Za-z_.\/-]{1,150}\.(xlsx|xlsm|xls|hwp|hwpx|pptx|ppt|pdf|docx|doc|zip)$/i.test(fp) || fp.indexOf("..") >= 0) return;
          var DK = "safeplum.dl." + fp, done = false; try { done = !!sessionStorage.getItem(DK); sessionStorage.setItem(DK, "1"); } catch (e) {}
          if (!done) fetch(cfg.getAttribute("data-url") + "/rest/v1/rpc/page_ping", { method: "POST", keepalive: true,
            headers: { "Content-Type": "application/json", apikey: cfg.getAttribute("data-key"), Authorization: "Bearer " + cfg.getAttribute("data-key") },
            body: JSON.stringify({ p_kind: "dl", p_path: fp, p_ref: "" }) }).catch(function () {});
        } catch (e) {}
      }, true);
    } catch (e) {}
  })();
