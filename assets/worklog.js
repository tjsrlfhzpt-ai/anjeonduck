/* SafePlum 업무일지(안전·보건관리자, 일일·주간·월간) 연결 기능 — 2026-12-01
   - 일일: 이어서 새 일지 쓰기(어제 '내일 계획' → 오늘 '금일 작업', 미조치 지적 이월, 점검 대상 기계 유지), 오늘 TBM 일지 가져오기,
     오늘 순회점검 지적·위험성평가 실시 가져오기(2026-12-06), 이번 달 작성일 표시
   - 주간·월간: 이 브라우저에 보관된 일일 일지로 표를 채운다(요일별 업무, 지적·조치, 교육, 재해, 월간 실적 집계,
     회의·위원회·협의체 참석 → 월간 실적·법정 주기업무(2026-12-06))
   데이터는 모두 이 브라우저(localStorage)에서만 읽고 쓴다. 서식 저장·보관 규칙은 form.body.html 의 window.SPForm 을 거친다. */
(function () {
  "use strict";
  var P = "safetake.";

  function boot() {
    var api = window.SPForm, box = document.getElementById("fLink");
    if (!api || !box || !api.F || !api.F.family || api.F.family.name !== "worklog") return;
    var F = api.F, role = F.family.role, period = F.family.period, SRC = role === "health" ? "log-health" : "log-safety";

    // ---------- 공통 도구
    function S(v) { return v == null ? "" : String(v); }
    function esc(s) { return S(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function pad(n) { return ("0" + n).slice(-2); }
    function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    function pd(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(S(v)); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
    var WD = ["일", "월", "화", "수", "목", "금", "토"];
    function md(v) { var d = pd(v); return d ? (d.getMonth() + 1) + "/" + d.getDate() + "(" + WD[d.getDay()] + ")" : S(v); }
    function lget(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
    function num(v) { var m = S(v).replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? +m[0] : 0; }
    function norm(t) { return S(t).replace(/^\s*\(이월[^)]*\)\s*/, "").replace(/\s+/g, " ").trim(); }
    // 상태 객체에서 표 줄을 꺼낸다(키: t.표.줄.칸). 칸 번호는 서식의 열 순서 그대로 — 자동 번호 열도 번호를 차지한다
    function rowsOf(st, k) {
      var mx = -1, out = [];
      Object.keys(st || {}).forEach(function (key) { var m = /^t\.([^.]+)\.(\d+)\.(\d+)$/.exec(key); if (m && m[1] === k) mx = Math.max(mx, +m[2]); });
      for (var r = 0; r <= mx; r++) {
        var row = [], any = false;
        for (var c = 0; c < 12; c++) { var v = S(st["t." + k + "." + r + "." + c]).trim(); row.push(v); if (v) any = true; }
        if (any) out.push(row);
      }
      return out;
    }
    function hasRows(st, k) { return rowsOf(st, k).length > 0; }
    function docDate(st, fallback) { return S(st && st["f.date"]) || S(fallback); }

    // 일일 일지 묶음: 보관함 + 지금 쓰는 문서. 같은 날짜가 여럿이면 지금 문서 → 최근 보관 순으로 하나만
    function dailyDocs() {
      var out = [], seen = {};
      var cur = lget(P + "form." + SRC, {}) || {};
      var curDate = docDate(cur, "");
      if (!curDate && Object.keys(cur).some(function (k) { return /^(t|f|x)\./.test(k) && S(cur[k]).trim(); })) curDate = ymd(new Date());
      if (curDate) { out.push({ date: curDate, st: cur, cur: true }); seen[curDate] = 1; }
      var h = lget(P + "formhist." + SRC, []); if (!Array.isArray(h)) h = [];
      h.forEach(function (x) { if (!x || !x.state) return; var d = docDate(x.state, x.date); if (!d || seen[d]) return; seen[d] = 1; out.push({ date: d, st: x.state, id: x.id }); });
      return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    }

    // ================= 일일 일지 =================
    if (period === "day") {
      // 어제 '내일 작업 계획'(작업, 예상 위험요인, 대책, 담당) → 오늘 '금일 작업'(구분, 인원, 금일 작업 내용, 유의사항)
      function carryState(prev) {
        var st = {}, today = ymd(new Date()), keep = ["f.site", "f.writer"], moved = [];
        keep.forEach(function (k) { if (S(prev[k]).trim()) st[k] = prev[k]; });
        st["f.date"] = today;
        Object.keys(prev).forEach(function (k) { if (/^(cx|ci)\./.test(k)) st[k] = prev[k]; });   // 바꿔 둔 점검 항목 목록은 그대로
        var rows = [];
        var tmr = rowsOf(prev, "tmr");
        if (tmr.length) {
          rows = tmr.map(function (r) { return [r[3], "", r[0], [r[1] && "위험: " + r[1], r[2] && "대책: " + r[2]].filter(Boolean).join(" / ")]; });
          moved.push("내일 계획 " + tmr.length + "줄 → 금일 작업");
        } else {
          rows = rowsOf(prev, "work").map(function (r) { return [r[0], r[1], "", ""]; });   // 계획이 없으면 작업반·인원만 이어 받는다
          if (rows.length) moved.push("작업반·인원 " + rows.length + "줄");
        }
        if (rows.length) setRows(st, "work", rows);
        var pdt = docDate(prev, ""), tag = "(이월 " + (pdt ? (pd(pdt).getMonth() + 1) + "/" + pd(pdt).getDate() : "") + ") ";
        if (F.sections.some(function (s) { return s.k === "fix"; })) {
          var open = rowsOf(prev, "fix").filter(function (r) { return r[1] && r[4] !== "완료"; });
          if (open.length) { setRows(st, "fix", open.map(function (r) { return [r[0], /^\s*\(이월/.test(r[1]) ? r[1] : tag + r[1], r[2], r[3], r[4] || "진행중"]; })); moved.push("미조치 지적 " + open.length + "건"); }
        }
        if (role === "health") {   // 보건일지: 기한이 남은 지적사항, 앞으로의 건강진단·측정 일정
          var rk = rowsOf(prev, "risk").filter(function (r) { var d = pd(r[7]); return r[2] && d && ymd(d) >= today; });
          if (rk.length) { setRows(st, "risk", rk.map(function (r) { return [r[1], /^\s*\(이월/.test(r[2]) ? r[2] : tag + r[2], r[3], r[4], r[5], r[6], r[7], r[8]]; }), true); moved.push("기한 남은 지적 " + rk.length + "건"); }
          var sc = rowsOf(prev, "sched").filter(function (r) { var d = pd(r[2]); return r[0] && (!d || ymd(d) >= today); });
          if (sc.length) { setRows(st, "sched", sc); moved.push("건강진단·측정 일정 " + sc.length + "건"); }
        }
        var pre = rowsOf(prev, "pre").filter(function (r) { return r[0] || r[1]; });
        if (pre.length) { setRows(st, "pre", pre.map(function (r) { return [r[0], r[1]]; })); moved.push("작업시작 전 점검 대상 " + pre.length + "대"); }
        return { st: st, moved: moved };
      }
      // 새 상태 객체에 표를 넣는다. auto(자동 번호) 열이 있는 표는 그 열을 비워 두고 다음 칸부터
      function setRows(st, k, rows) {
        var s = F.sections.filter(function (x) { return x.k === k && x.type === "table"; })[0]; if (!s) return;
        var real = []; s.cols.forEach(function (c, ci) { if (!c.auto && !c.sign) real.push(ci); });
        rows.forEach(function (row, r) { row.forEach(function (v, j) { if (j < real.length && S(v)) st["t." + k + "." + r + "." + real[j]] = S(v); }); });
        st["n." + k] = Math.max(rows.length, s.rows || 1); st["nx." + k] = 1;
      }
      function carry() {
        var cur = api.get(), prev = null, fromHist = false, today = ymd(new Date());
        if (api.hasContent()) {
          if (docDate(cur, "") === today && !window.confirm("지금 문서가 오늘(" + md(today) + ") 일지입니다. 이 문서를 보관하고 이어서 새 일지를 만들까요?")) return;
          prev = cur;
        } else {
          var h = api.hist(); if (h.length) { prev = h[0].state; fromHist = true; }
        }
        if (!prev) { api.say("이어 쓸 지난 일지가 없습니다 — 오늘 일지를 쓰고 '보관하고 새로 작성'을 누르면 다음부터 이어 쓸 수 있습니다"); return; }
        var r = carryState(prev), pdt = docDate(prev, "");
        var msg = (pdt ? md(pdt) + " 일지" : "지난 일지") + (fromHist ? "에서" : "를 보관하고") + " 이어 썼습니다" + (r.moved.length ? " — " + r.moved.join(", ") : "") + ". 오늘 한 일로 고쳐 쓰세요";
        if (!api.archiveAndLoad(r.st, msg)) return;   // 지금 문서가 비어 있으면 보관 없이 새 문서만 연다
        // 옮긴 내용이 든 구역이 꺼져 있으면 켜서 보이게(이상 발견·조치, 일정 등은 처음에 꺼져 있다)
        api.show(["work", "fix", "risk", "sched", "pre"].filter(function (k) { return hasRows(r.st, k); }));
        api.say(msg);
        draw();
      }
      // 오늘(문서 날짜) TBM 일지 → 안전교육·TBM 표(시간, 대상(인원), 내용, 방법, 실시자)
      function tbmRows(date) {
        var days = lget(P + "tbm.days.v1", []); if (!Array.isArray(days)) return [];
        var out = [];
        days.filter(function (d) { return d && S(d.date) === date && Array.isArray(d.pages); }).forEach(function (d) {
          d.pages.forEach(function (p) {
            if (!p) return;
            var n = (p.workers || []).filter(function (w) { return w && S(w.name).trim(); }).length;
            var risks = (p.rows || []).map(function (r) { return S(r && (r.risk || r.hazard)).trim(); }).filter(Boolean).slice(0, 2);
            var label = S(p.label || p.group).trim() || "작업반";
            out.push(["작업 전", label + (n ? " " + n + "명" : ""), "TBM" + (risks.length ? " — " + risks.join(" / ") : ""), "TBM", ""]);
          });
        });
        // 2026-12-02 안전 원스톱(구 위험성평가→TBM 원스톱 작성기): 지금 문서와 저장 목록에서 같은 날짜 TBM
        var seen = {}, docs = [lget(P + "onestop.v1", null)].concat(lget(P + "onestop.list.v1", []) || []);
        docs.forEach(function (s) {
          if (!s || typeof s !== "object" || s.ex || seen[s.id] || !s.info || !s.tbm || !Array.isArray(s.rows)) return;   // s.ex: 예시로 채운 문서는 가져오지 않음
          seen[s.id] = 1;
          if (S(s.tbm.date || s.info.date) !== date) return;
          var picked = s.rows.filter(function (r) { return r && r.tbm && S(r.hazard).trim(); });
          if (!picked.length) return;
          var n = (s.tbm.workers || []).filter(function (w) { return w && S(w.n).trim(); }).length;
          var label = S(s.info.work).trim() || "작업반";
          out.push(["작업 전", label + (n ? " " + n + "명" : ""), "TBM — " + picked.slice(0, 2).map(function (r) { return S(r.hazard).trim(); }).join(" / "), "TBM", S(s.tbm.leader || s.info.assessor).trim()]);
        });
        return out;
      }
      function importTbm() {
        var st = api.get(), date = docDate(st, "") || ymd(new Date()), add = tbmRows(date);
        if (!add.length) { api.say(md(date) + "에 저장된 TBM 일지가 없습니다 — TBM 일지 작성기나 안전 원스톱에서 같은 날짜로 쓰면 가져올 수 있습니다"); return; }
        var have = rowsOf(st, "edu").map(function (r) { return [r[0], r[1], r[2], r[3], r[4]]; });
        var seen = {}; have.forEach(function (r) { seen[norm(r[2])] = 1; });
        var fresh = add.filter(function (r) { return !seen[norm(r[2])]; });
        if (!fresh.length) { api.say("오늘 TBM은 이미 들어가 있습니다"); return; }
        api.setTable("edu", have.concat(fresh)); api.commit("TBM " + fresh.length + "건을 안전교육·TBM 표에 넣었습니다");
      }
      // 2026-12-06 같은 날짜 순회점검 지적사항 → '이상 발견·조치' 표, 위험성평가 실시 → '의견·건의·특기사항'에 한 줄
      function dayKey(v) { var m = /(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/.exec(S(v)); return m ? m[1] + "-" + pad(+m[2]) + "-" + pad(+m[3]) : ""; }
      function patrolRows(date) {
        var s = lget(P + "patrol.v1", null); if (!s || typeof s !== "object") return [];
        var snaps = [{ formData: s.formData, findings: s.findings }].concat((Array.isArray(s.history) ? s.history : []).map(function (h) { return h && h.snap; }));
        var out = [], seen = {};
        snaps.forEach(function (sn) {
          if (!sn || !sn.formData || dayKey(sn.formData.date) !== date || !Array.isArray(sn.findings)) return;
          sn.findings.forEach(function (f) {
            if (!f || !S(f.hazard).trim()) return;
            var k = S(f.fid) || S(f.hazard); if (seen[k]) return; seen[k] = 1;
            out.push([S(f.zone).trim() || "순회점검", S(f.hazard).trim(), S(f.fixNote).trim() || S(f.demand).trim(), S(f.owner).trim(), f.status === "조치 완료" ? "완료" : "진행중"]);
          });
        });
        return out;
      }
      function riskLines(date) {
        var out = [], a = lget(P + "risk.docs.v1", []); if (!Array.isArray(a)) a = [];
        a.forEach(function (x) {
          var d = x && x.data; if (!d || !Array.isArray(d.rows) || dayKey(d.date) !== date) return;
          var n = d.rows.filter(function (r) { return r && S(r.hazard || r.risk).trim(); }).length; if (!n) return;
          var kind = Array.isArray(d.types) && d.types[d.type] ? S(d.types[d.type]) : "";
          out.push("· 위험성평가" + (kind ? "(" + kind + ")" : "") + " 실시 — " + (S(d.dept).trim() || S(d.group).trim() || "작업") + ", 위험요인 " + n + "건");
        });
        var seen = {};
        [lget(P + "onestop.v1", null)].concat(lget(P + "onestop.list.v1", []) || []).forEach(function (s) {
          if (!s || typeof s !== "object" || s.ex || seen[s.id] || !s.info || !Array.isArray(s.rows)) return;
          seen[s.id] = 1;
          if (dayKey(s.info.date) !== date) return;
          var n = s.rows.filter(function (r) { return r && S(r.hazard).trim(); }).length; if (!n) return;
          out.push("· 위험성평가(안전 원스톱) 실시 — " + (S(s.info.work).trim() || "작업") + ", 위험요인 " + n + "건");
        });
        return out;
      }
      function importInsp() {
        var st = api.get(), date = docDate(st, "") || ymd(new Date()), pr = patrolRows(date), rl = riskLines(date), done = [];
        if (!pr.length && !rl.length) { api.say(md(date) + "에 저장된 순회점검 지적사항·위험성평가가 없습니다 — 순회점검일지·위험성평가 작성기·안전 원스톱에서 같은 날짜로 쓰면 가져올 수 있습니다"); return; }
        if (pr.length) {
          var have = rowsOf(st, "fix").map(function (r) { return [r[0], r[1], r[2], r[3], r[4]]; }), seen = {};
          have.forEach(function (r) { seen[norm(r[1])] = 1; });
          var fresh = pr.filter(function (r) { return !seen[norm(r[1])]; });
          if (fresh.length) { api.setTable("fix", have.concat(fresh)); done.push("순회점검 지적 " + fresh.length + "건 → 이상 발견·조치"); }
        }
        if (rl.length) {
          var memo = S(st["x.memo"]), add = rl.filter(function (l) { return memo.indexOf(l) < 0; });
          if (add.length) { api.setText("memo", (memo.trim() ? memo.replace(/\s+$/, "") + "\n" : "") + add.join("\n")); done.push("위험성평가 " + add.length + "건 → 의견·건의·특기사항"); }
        }
        if (!done.length) { api.say("오늘 순회점검·위험성평가는 이미 들어가 있습니다"); return; }
        api.commit(done.join(", ") + "을 넣었습니다");
      }
      // 2026-12-07 같은 날짜 산업안전보건위원회 회의록(committee 작성기)·안전보건협의체 회의록(council 작성기) → '회의·위원회·협의체 참석' 표
      function snapsOf(key) {
        var s = lget(P + key, null); if (!s || typeof s !== "object") return [];
        return [s].concat((Array.isArray(s.history) ? s.history : []).map(function (h) { return h && h.snap; })).filter(function (x) { return x && x.formData && typeof x.formData === "object"; });
      }
      function clip(t, n) { t = S(t).replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; }
      function agendaOf(list, tk) {
        var a = (Array.isArray(list) ? list : []).filter(function (x) { return x && (S(x.content).trim() || S(x.result).trim()); })
          .map(function (x) { return clip(x[tk], 30) + " — " + clip(S(x.result).trim() || S(x.content), 60); });
        return a.length ? a.slice(0, 4).join(" / ") + (a.length > 4 ? " 외 " + (a.length - 4) + "건" : "") : "";
      }
      function meetRows(date) {
        var out = [], seen = {};
        function add(mid, row) { if (seen[mid]) return; seen[mid] = 1; out.push(row); }
        snapsOf("committee.v1").forEach(function (sn) {
          var f = sn.formData; if (dayKey(f.datetime) !== date) return;
          var body = S(f.bodyName).trim(); if (!/위원회/.test(body)) body = "산업안전보건위원회";
          add("c" + (S(f.mid) || S(f.datetime)), [body + " " + (f.year ? f.year + "년 " : "") + (f.quarter ? f.quarter + "분기 " : "") + (S(f.type).trim() || "정기") + "회의",
            S(f.datetime).slice(11, 16), "참석", agendaOf(sn.items, "title") || "회의록 참고(안건 " + ((sn.items || []).length || 0) + "건)"]);
        });
        snapsOf("council.v1").forEach(function (sn) {
          var f = sn.formData; if (dayKey(f.datetime) !== date) return;
          add("h" + (S(f.mid) || S(f.datetime)), ["안전보건협의체 " + (f.month ? f.month + "월 " : "") + (S(f.type).trim() || "정기") + "회의" + (S(f.siteName).trim() ? " (" + clip(f.siteName, 20) + ")" : ""),
            S(f.datetime).slice(11, 16), "참석", agendaOf(sn.topics, "label") || "회의록 참고(협의 사항 " + ((sn.topics || []).length || 0) + "건)"]);
        });
        return out;
      }
      function importMeet() {
        var st = api.get(), date = docDate(st, "") || ymd(new Date()), mr = meetRows(date);
        if (!mr.length) { api.say(md(date) + "에 저장된 위원회·협의체 회의록이 없습니다 — 산업안전보건위원회 회의록·협의체 회의록 작성기에서 같은 날짜로 쓰면 가져올 수 있습니다"); return; }
        var have = rowsOf(st, "meet").map(function (r) { return [r[0], r[1], r[2], r[3]]; }).filter(function (r) { return r.some(function (c) { return S(c).trim(); }); }), seen = {};
        have.forEach(function (r) { seen[norm(r[0])] = 1; });
        var fresh = mr.filter(function (r) { return !seen[norm(r[0])]; });
        if (!fresh.length) { api.say("오늘 회의는 이미 들어가 있습니다"); return; }
        api.setTable("meet", have.concat(fresh)); api.commit("회의 " + fresh.length + "건을 '회의·위원회·협의체 참석' 표에 넣었습니다");
      }
      var view = null;   // 달력에 보이는 달(처음에는 문서 날짜의 달)
      function draw() {
        var st = api.get(), d = view || pd(docDate(st, "")) || new Date(), y = d.getFullYear(), m = d.getMonth();
        var docs = dailyDocs(), have = {};
        docs.forEach(function (x) { have[x.date] = x; });
        var last = new Date(y, m + 1, 0).getDate(), todayS = ymd(new Date()), cells = "", n = 0, work = 0;
        for (var i = 1; i <= last; i++) {
          var ds = y + "-" + pad(m + 1) + "-" + pad(i), dw = new Date(y, m, i).getDay(), x = have[ds];
          if (dw !== 0 && dw !== 6 && ds <= todayS) work++;
          if (x) n++;
          cells += '<button type="button" class="wl-d' + (x ? " on" : "") + (x && x.cur ? " cur" : "") + (dw === 0 ? " sun" : dw === 6 ? " sat" : "") + (ds === todayS ? " today" : "") + '"' +
            (x && x.id ? ' data-open="' + x.id + '" title="' + esc(md(ds)) + ' 일지 열기"' : x ? ' disabled title="지금 쓰는 문서"' : " disabled") + ">" + i + "</button>";
        }
        var tbmN = role === "safety" ? tbmRows(docDate(st, "") || todayS).length : 0;
        var inspN = role === "safety" ? patrolRows(docDate(st, "") || todayS).length + riskLines(docDate(st, "") || todayS).length : 0;
        var meetN = meetRows(docDate(st, "") || todayS).length;
        box.innerHTML = '<div class="wl-h"><b>업무일지 이어 쓰기</b><span>매일 같은 내용을 다시 적지 않게 지난 일지와 TBM 일지에서 가져옵니다(이 브라우저에 저장된 것만)</span></div>' +
          '<div class="wl-btns"><button type="button" class="btn btn-sm" data-wl="carry" title="지금 문서(또는 가장 최근 보관 일지)를 보관하고, 내일 계획·미조치 지적을 옮긴 새 일지를 만듭니다">이어서 새 일지 쓰기</button>' +
          (role === "safety" ? '<button type="button" class="btn btn-sm btn-ghost" data-wl="tbm">오늘 TBM 가져오기' + (tbmN ? " <b>" + tbmN + "</b>" : "") + "</button>" +
            '<button type="button" class="btn btn-sm btn-ghost" data-wl="insp" title="같은 날짜 순회점검일지의 지적사항과 위험성평가 실시 기록을 가져옵니다">오늘 점검·평가 가져오기' + (inspN ? " <b>" + inspN + "</b>" : "") + "</button>" : "") +
          '<button type="button" class="btn btn-sm btn-ghost" data-wl="mtg" title="같은 날짜로 저장된 산업안전보건위원회·안전보건협의체 회의록을 회의 참석 표에 넣습니다">오늘 회의록 가져오기' + (meetN ? " <b>" + meetN + "</b>" : "") + "</button></div>" +
          (api.isOn("tmr") ? "" : '<p class="wl-note muted">\'내일 작업 계획\' 칸을 켜 두면 다음 날 이어 쓸 때 금일 작업으로 옮겨집니다. <button type="button" class="linkbtn" data-wl="tmr">내일 작업 계획 칸 켜기</button></p>') +
          (api.isOn("meet") ? "" : '<p class="wl-note muted">위원회·협의체 회의에 참석한 날은 \'회의·위원회·협의체 참석\' 칸에 적어 두면 월간 일지의 실적·법정 주기업무에 모아집니다. <button type="button" class="linkbtn" data-wl="meet">회의 칸 켜기</button></p>') +
          '<div class="wl-cal"><p class="wl-ct"><button type="button" class="linkbtn" data-mv="-1" aria-label="이전 달">◀</button> <b>' + y + "년 " + (m + 1) + '월</b> <button type="button" class="linkbtn" data-mv="1" aria-label="다음 달">▶</button> 작성 ' + n + "일" + (work ? " · 지난 평일 " + work + "일 중" : "") + ' <span class="muted">— 파란 칸을 누르면 그날 일지를 엽니다</span></p><div class="wl-g">' + cells + "</div></div>";
        box.hidden = false;
      }
      box.addEventListener("click", function (ev) {
        var b = ev.target.closest("[data-wl],[data-open],[data-mv]"); if (!b) return;
        if (b.dataset.mv) { var cd = view || pd(docDate(api.get(), "")) || new Date(); view = new Date(cd.getFullYear(), cd.getMonth() + +b.dataset.mv, 1); draw(); return; }
        if (b.dataset.open) { if (api.openHist(+b.dataset.open)) { view = null; draw(); } return; }
        if (b.dataset.wl === "carry") carry(); else if (b.dataset.wl === "tbm") importTbm(); else if (b.dataset.wl === "insp") { importInsp(); draw(); } else if (b.dataset.wl === "mtg") { importMeet(); draw(); }
        else if (b.dataset.wl === "tmr") { api.show(["tmr"]); api.say("'내일 작업 계획' 칸을 켰습니다 — 문서 아래쪽에 있습니다"); draw(); }
        else if (b.dataset.wl === "meet") { api.show(["meet"]); api.say("'회의·위원회·협의체 참석' 칸을 켰습니다 — 문서 아래쪽에 있습니다"); draw(); }
      });
      document.addEventListener("click", function (ev) { if (ev.target.closest("#fArchive,#fHist,#fClear")) setTimeout(draw, 50); });
      document.addEventListener("change", function (ev) { if (ev.target.closest && ev.target.closest('[data-k="f.date"]')) { view = null; setTimeout(draw, 50); } });   // 일자를 바꾸면 가져올 건수·달력 다시
      draw();
      return;
    }

    // ================= 주간·월간 =================
    function weekOf(d) { var s = new Date(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); var e = new Date(s); e.setDate(s.getDate() + 6); return [ymd(s), ymd(e)]; }
    // 기간 칸: "2026-11-24 ~ 2026-11-30", "2026.11.24~11.30", "11/24~11/30" 등. 못 읽으면 문서 날짜(없으면 오늘)가 든 주
    function weekRange(st) {
      var t = S(st["f.period"]), base = pd(st["f.date"]) || new Date(), y = base.getFullYear();
      var ds = [], re = /(?:(\d{4})\s*[.\-\/년]\s*)?(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/g, m;
      while ((m = re.exec(t)) && ds.length < 2) ds.push(new Date(m[1] ? +m[1] : (ds[0] ? ds[0].getFullYear() : y), +m[2] - 1, +m[3]));
      if (ds.length === 2 && ds[0] <= ds[1]) return [ymd(ds[0]), ymd(ds[1]), true];
      var w = weekOf(base); return [w[0], w[1], false];
    }
    function monthRange(st) {
      var t = S(st["f.month"]), base = pd(st["f.date"]) || new Date(), m = /(\d{4})\s*[.\-\/년]\s*(\d{1,2})/.exec(t);
      var y = m ? +m[1] : base.getFullYear(), mo = m ? +m[2] - 1 : base.getMonth();
      return [ymd(new Date(y, mo, 1)), ymd(new Date(y, mo + 1, 0)), !!m];
    }
    function range(st) { return period === "week" ? weekRange(st) : monthRange(st); }
    function inRange(st) { var r = range(st); return dailyDocs().filter(function (x) { return x.date >= r[0] && x.date <= r[1]; }); }

    // 지적·조치: 일일 일지의 '이상 발견·조치'(안전)와 '지적사항 위험성'(안전·보건)을 합치고, 이월로 반복된 같은 지적은 하나로(처음 발견일, 마지막 상태)
    function issues(docs) {
      var map = {}, list = [];
      docs.forEach(function (x) {
        rowsOf(x.st, "fix").forEach(function (r) {   // 장소·설비, 발견 내용, 조치 내용, 조치자, 상태
          var key = norm(r[1]); if (!key) return;
          var it = map[key]; if (!it) { it = map[key] = { first: x.date, place: r[0], text: key, act: "", who: "", st: "", due: "" }; list.push(it); }
          if (r[2]) it.act = r[2]; if (r[3]) it.who = r[3]; it.st = r[4] || it.st || "진행중"; it.last = x.date;
        });
        rowsOf(x.st, "risk").forEach(function (r) {   // 번호, 공정·장소, 요인, 빈도, 강도, 위험성, 대책, 기한, 담당
          var key = norm(r[2]); if (!key) return;
          var it = map[key]; if (!it) { it = map[key] = { first: x.date, place: r[1], text: key, act: "", who: "", st: "", due: "" }; list.push(it); }
          if (r[6]) it.act = r[6]; if (r[8]) it.who = r[8]; if (r[7]) it.due = r[7]; it.st = it.st || "건의"; it.last = x.date;
        });
      });
      return list;
    }
    function concatRows(docs, k, w, dated) {
      var seen = {}, out = [];
      docs.forEach(function (x) { rowsOf(x.st, k).forEach(function (r) { var row = r.slice(0, w); if (dated) row = [md(x.date)].concat(r.slice(0, w - 1)); var key = row.join("|"); if (seen[key]) return; seen[key] = 1; out.push(row); }); });
      return out;
    }
    function sumCol(docs, k, c) { var n = 0; docs.forEach(function (x) { rowsOf(x.st, k).forEach(function (r) { n += num(r[c]); }); }); return n; }
    function cntRows(docs, k, test) { var n = 0; docs.forEach(function (x) { rowsOf(x.st, k).forEach(function (r) { if (!test || test(r)) n++; }); }); return n; }
    function patrolDays(docs) { return docs.filter(function (x) { return Object.keys(x.st).some(function (k) { return /^c\.chk\.\d+$/.test(k) && S(x.st[k]); }) || hasRows(x.st, "risk") || hasRows(x.st, "fix"); }).length; }
    function accRows(docs) { var a = []; docs.forEach(function (x) { rowsOf(x.st, "acc").forEach(function (r) { a.push({ d: x.date, r: r, near: /아차/.test(r.join(" ")) }); }); }); return a; }
    function care(docs) {   // 구분별 인원 합계
      var m = {}, order = [];
      docs.forEach(function (x) { rowsOf(x.st, "care").forEach(function (r) { var k = r[0] || "기타"; if (!m[k]) { m[k] = { n: 0, t: [], f: [] }; order.push(k); } m[k].n += num(r[1]); if (r[2] && m[k].t.indexOf(r[2]) < 0) m[k].t.push(r[2]); if (r[3] && m[k].f.indexOf(r[3]) < 0) m[k].f.push(r[3]); }); });
      return order.map(function (k) { return [k, m[k].n ? m[k].n + "명" : "", m[k].t.slice(0, 3).join(" / "), m[k].f.slice(0, 2).join(" / ")]; });
    }
    function cut(t, n) { t = S(t); return t.length > n ? t.slice(0, n - 1) + "…" : t; }
    // 2026-12-06 회의·위원회·협의체 참석(일일 일지 'meet' 표: 회의, 시간, 참석·역할, 주요 안건·결정) → 주간 요일별 비고, 월간 실적·법정 주기업무
    var MEET_KIND = [
      [/노사\s*협의체/, "노사협의체 정기회의", "법 제75조·시행령 제65조(2개월마다)"],
      [/위원회/, "산업안전보건위원회 정기회의", "법 제24조·시행령 제37조(분기마다)"],
      [/협의체/, "안전보건협의체 회의(도급)", "법 제64조·시행규칙 제79조(매월)"]
    ];
    function meets(docs) { var a = []; docs.forEach(function (x) { rowsOf(x.st, "meet").forEach(function (r) { if (S(r[0]).trim()) a.push({ d: x.date, name: S(r[0]).trim(), memo: S(r[3]).trim() }); }); }); return a; }
    function meetKind(name) { for (var i = 0; i < MEET_KIND.length; i++) if (MEET_KIND[i][0].test(name)) return MEET_KIND[i]; return null; }
    function has(k) { return F.sections.some(function (s) { return s.k === k && s.type === "table"; }); }

    function fill() {
      var st = api.get(), r = range(st), docs = inRange(st);
      if (!docs.length) { api.say(md(r[0]) + " ~ " + md(r[1]) + " 일일 " + (role === "health" ? "보건" : "안전") + "일지가 이 브라우저에 없습니다 — 일일 일지를 쓰고 '보관하고 새로 작성'으로 날마다 보관해 두면 여기서 모아 채웁니다"); draw(); return; }
      if (!window.confirm(md(r[0]) + " ~ " + md(r[1]) + " 일일 일지 " + docs.length + "건으로 아래 표를 채웁니다.\n요일별 업무·지적·교육·재해 등 해당 표에 이미 적은 내용은 바뀝니다. 계속할까요?")) return;
      var done = [];
      if (period === "week") { if (!S(st["f.period"]).trim()) api.setField("period", r[0] + " ~ " + r[1]); }
      else if (!S(st["f.month"]).trim()) api.setField("month", r[0].slice(0, 7));
      var iss = issues(docs);
      if (period === "week") {
        if (has("days")) {
          api.setTable("days", docs.map(function (x) {
            var w = rowsOf(x.st, "work"), people = 0; w.forEach(function (r) { people += num(r[1]); });
            var jobs = w.map(function (r) { return r[2] || r[0]; }).filter(Boolean);
            var fx = issues([x]), ok = fx.filter(function (i) { return i.st === "완료"; }).length, ac = rowsOf(x.st, "acc").length, mt = meets([x]);
            return [md(x.date), people ? people + "명" : "", cut(jobs.join(" · "), 120), fx.length ? "지적 " + fx.length + "건" + (ok ? "(완료 " + ok + ")" : "") : "",
              [ac ? "재해·아차 " + ac + "건" : "", mt.length ? "회의: " + cut(mt.map(function (m) { return m.name; }).join(", "), 40) : ""].filter(Boolean).join(" / ")];
          })); done.push("요일별 업무 " + docs.length + "일");
        }
        if (has("fix") && iss.length) { api.setTable("fix", iss.map(function (i) { return [md(i.first), i.place, i.text, i.act, i.st, i.who]; })); done.push("지적·조치 " + iss.length + "건"); }
        if (has("edu")) { var ed = concatRows(docs, "edu", 6, true).map(function (r) { return [r[0], r[2], r[3], r[4], r[5] || ""]; }); if (ed.length) { api.setTable("edu", ed); done.push("교육 " + ed.length + "건"); } }
        if (has("care")) { var ca = care(docs); if (ca.length) { api.setTable("care", ca); done.push("건강상담·처치 " + ca.length + "구분"); } }
        if (has("chk")) { var ck = concatRows(docs, "vent", 5).concat(concatRows(docs, "msds", 5)); if (ck.length) { api.setTable("chk", ck); done.push("환기·MSDS·보호구 확인 " + ck.length + "건"); } }
        if (has("acc")) { var ac = accRows(docs); if (ac.length) { api.setTable("acc", ac.map(function (a) { return [a.r[0] || md(a.d), a.r[1], a.r[2], a.r[3], a.r[4]]; })); done.push("재해·아차 " + ac.length + "건"); } }
      } else {
        if (has("sum")) {
          var people = sumCol(docs, "work", 1), eduN = sumCol(docs, "edu", 1), eduC = cntRows(docs, "edu"), ok = iss.filter(function (i) { return i.st === "완료"; }).length, ac = accRows(docs);
          var near = ac.filter(function (a) { return a.near; }).length;
          var careSum = function (re) { var n = 0; docs.forEach(function (x) { rowsOf(x.st, "care").forEach(function (rr) { if (re.test(rr[0] + " " + rr[2])) n += num(rr[1]); }); }); return n; };
          var schedCnt = function (re) { var seen = {}; docs.forEach(function (x) { rowsOf(x.st, "sched").forEach(function (rr) { if (re.test(rr.join(" "))) seen[rr[0] + rr[1] + rr[2]] = 1; }); }); return Object.keys(seen).length; };
          var mt = meets(docs);
          var RULES = [
            [/위원회|협의체/, mt.length ? [mt.length + "회", cut(mt.map(function (m) { return md(m.d) + " " + m.name; }).join(", "), 80)] : ""],
            [/출력/, people ? [people + "명", "일 평균 " + Math.round(people / docs.length) + "명(일지 " + docs.length + "일)"] : ""],
            [/순회/, patrolDays(docs) + "일"],
            [/지적/, iss.length + "건 / " + ok + "건"],
            [/위험성평가/, cntRows(docs, "risk") ? [cntRows(docs, "risk") + "건", "일지 지적사항 위험성 추정(수시)"] : ""],
            [/TBM/, cntRows(docs, "edu", function (rr) { return /TBM/i.test(rr[3] + rr[2]); }) + "회"],
            [/교육/, eduC ? [eduN ? eduN + "명" : eduC + "회", eduN ? eduC + "회" : ""] : ""],
            [/허가/, cntRows(docs, "permit") ? cntRows(docs, "permit") + "건" : ""],
            [/안전검사|자체 점검/, cntRows(docs, "pre") ? [cntRows(docs, "pre") + "건", "작업시작 전 점검 기록"] : ""],
            [/재해|아차/, (ac.length - near) + "건 / " + near + "건"],
            [/상담/, careSum(/상담/) ? careSum(/상담/) + "명" : ""],
            [/응급|부상/, careSum(/처치|치료|응급|부상/) ? careSum(/처치|치료|응급|부상/) + "명" : ""],
            [/건강진단/, schedCnt(/건강진단|검진/) ? [schedCnt(/건강진단|검진/) + "건", "일정 기록 기준"] : ""],
            [/작업환경측정/, schedCnt(/측정/) ? [schedCnt(/측정/) + "건", "일정 기록 기준"] : ""],
            [/물질안전보건자료/, cntRows(docs, "msds") ? cntRows(docs, "msds") + "건" : ""],
            [/환기|배기/, cntRows(docs, "vent") ? cntRows(docs, "vent") + "건" : ""],
            [/보호구/, cntRows(docs, "msds", function (rr) { return /보호구|마스크|귀마개|장갑/.test(rr.join(" ")); }) ? cntRows(docs, "msds", function (rr) { return /보호구|마스크|귀마개|장갑/.test(rr.join(" ")); }) + "건" : ""]
          ];
          var sec = F.sections.filter(function (s) { return s.k === "sum"; })[0], cur = rowsOf(st, "sum"), labels = [];
          var nrow = Math.max(cur.length, (sec.defaults || []).length);
          for (var i = 0; i < nrow; i++) labels.push([S(st["t.sum." + i + ".0"]) || ((sec.defaults || [])[i] || [""])[0], S(st["t.sum." + i + ".1"]), S(st["t.sum." + i + ".2"]), S(st["t.sum." + i + ".3"])]);
          var filled = 0;
          labels.forEach(function (row) { for (var j = 0; j < RULES.length; j++) { if (RULES[j][0].test(row[0])) { var v = RULES[j][1]; if (v) { if (Array.isArray(v)) { row[2] = v[0]; if (v[1] && !S(row[3]).trim()) row[3] = v[1]; } else row[2] = v; filled++; } break; } } });
          api.setTable("sum", labels); done.push("월간 실적 " + filled + "항목");
        }
        if (has("legal")) {   // 회의 기록을 법정 주기업무 표에: 같은 업무 줄이 있으면 빈 칸만 채우고, 없으면 줄을 더한다
          var ms = meets(docs), lg = rowsOf(st, "legal").map(function (r) { return [r[0], r[1], r[2], r[3]]; }), lgN = 0;
          var byKind = {}; ms.forEach(function (m) { var k = meetKind(m.name); if (!k) return; (byKind[k[1]] = byKind[k[1]] || { k: k, d: [], memo: [] }).d.push(md(m.d)); if (m.memo) byKind[k[1]].memo.push(m.memo); });
          Object.keys(byKind).forEach(function (nm) {
            var g = byKind[nm], row = lg.filter(function (r) { return g.k[0].test(S(r[0])); })[0];
            if (!row) { row = [nm, g.k[2], "", ""]; lg.push(row); }
            if (!S(row[1]).trim()) row[1] = g.k[2];
            if (!S(row[2]).trim()) row[2] = g.d.join(", ");
            if (!S(row[3]).trim() && g.memo.length) row[3] = cut(g.memo.join(" / "), 80);
            lgN++;
          });
          if (lgN) { api.setTable("legal", lg); done.push("법정 회의 " + lgN + "종"); }
        }
        if (has("fix")) { var open = iss.filter(function (i) { return i.st !== "완료"; }); if (open.length) { api.setTable("fix", open.map(function (i) { return [md(i.first), i.place, i.text, i.act, i.due, i.who]; })); done.push("미조치 이월 " + open.length + "건"); } }
        if (has("acc")) { var a2 = accRows(docs), nr = a2.filter(function (a) { return a.near; }), rl = a2.filter(function (a) { return !a.near; });
          api.setTable("acc", [["산업재해", rl.length + "건", rl.map(function (a) { return md(a.d) + " " + (a.r[2] || a.r[1]); }).slice(0, 3).join(" / "), rl.map(function (a) { return a.r[4]; }).filter(Boolean).slice(0, 2).join(" / ")],
            ["아차사고", nr.length + "건", nr.map(function (a) { return md(a.d) + " " + (a.r[2] || a.r[1]); }).slice(0, 3).join(" / "), nr.map(function (a) { return a.r[4]; }).filter(Boolean).slice(0, 2).join(" / ")]]); done.push("재해·아차 집계"); }
        if (has("care")) { var c2 = care(docs); if (c2.length) { api.setTable("care", c2); done.push("건강상담·처치 " + c2.length + "구분"); } }
      }
      // 공통: 일일 일지와 같은 모양의 표는 모아서(같은 줄은 한 번)
      ["permit", "visit", "ppe", "sched"].forEach(function (k) { if (!has(k)) return; var w = F.sections.filter(function (s) { return s.k === k; })[0].cols.length, rr = concatRows(docs, k, w); if (rr.length) { api.setTable(k, rr); done.push({ permit: "작업허가", visit: "외부 점검·방문", ppe: "보호구", sched: "건강진단·측정 일정" }[k] + " " + rr.length + "건"); } });
      api.commit("일일 일지 " + docs.length + "건으로 채웠습니다" + (done.length ? " — " + done.join(", ") : "") + ". 내용을 확인하고 고쳐 쓰세요");
      draw();
    }
    function draw() {
      var st = api.get(), r = range(st), docs = inRange(st), all = dailyDocs();
      var name = role === "health" ? "일일 보건일지" : "일일 안전일지", srcUrl = "../" + SRC + "/";
      box.innerHTML = '<div class="wl-h"><b>' + name + "에서 채우기</b><span>이 브라우저에 보관된 일일 일지를 모아 " + (period === "week" ? "요일별 업무·지적·교육·재해" : "월간 실적·미조치 이월·재해") + " 표를 채웁니다</span></div>" +
        '<p class="wl-ct">' + (period === "week" ? "대상 기간 " : "대상 월 ") + md(r[0]) + " ~ " + md(r[1]) + (r[2] ? "" : ' <span class="muted">(' + (period === "week" ? "'대상 기간'" : "'대상 월'") + " 칸이 비어 있어 이번 " + (period === "week" ? "주" : "달") + "로 봅니다)</span>") +
        " · 일일 일지 <b>" + docs.length + "건</b>" + (docs.length ? ' <span class="muted">(' + docs.map(function (x) { return md(x.date); }).join(", ") + ")</span>" : "") + "</p>" +
        '<div class="wl-btns"><button type="button" class="btn btn-sm" data-wl="fill"' + (docs.length ? "" : " disabled") + ">일일 일지 " + docs.length + "건으로 채우기</button>" +
        '<a class="btn btn-sm btn-ghost" href="' + srcUrl + '">' + name + " 쓰러 가기</a></div>" +
        (docs.length ? "" : '<p class="muted wl-note">' + (all.length ? "이 기간에 해당하는 일일 일지가 없습니다(보관된 일일 일지 " + all.length + "건: " + md(all[0].date) + " ~ " + md(all[all.length - 1].date) + ")." : "아직 보관된 일일 일지가 없습니다. 일일 일지를 쓰고 날마다 '보관하고 새로 작성'(또는 '이어서 새 일지 쓰기')을 누르면 여기서 모아 채울 수 있습니다.") + "</p>");
      box.hidden = false;
    }
    box.addEventListener("click", function (ev) { var b = ev.target.closest("[data-wl]"); if (b && b.dataset.wl === "fill") fill(); });
    document.getElementById("paper").addEventListener("change", function (ev) { if (ev.target && /^f\.(period|month|date)$/.test(ev.target.dataset.k || "")) setTimeout(draw, 50); });
    document.getElementById("paper").addEventListener("input", function (ev) { if (ev.target && /^f\.(period|month)$/.test(ev.target.dataset.k || "")) { clearTimeout(boot.t); boot.t = setTimeout(draw, 400); } });
    draw();
  }
  if (window.SPForm) boot(); else document.addEventListener("spform:ready", boot);
})();
