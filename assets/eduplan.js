/* SafePlum 연간 안전보건교육 계획서 — 계획 만들기 · 법정 시간·교육내용 확인 · 엑셀 저장 (2026-12-31)
   - 업종·횟수를 고르면 data/edu_plan.json 의 주제로 월별 계획을 채운다. 시간은 별표 4 기준 ÷ 횟수(30분 단위 올림)
   - 법정 시간 판정·연간 일정표·별표 5 반영표는 문서에 적힌 월별 계획을 그때그때 계산한 것이라 따로 저장하지 않는다
   - 이 브라우저의 교육 일지 기록·직무교육 관리대장을 읽어 실시 확인·이수 기한을 채운다. 서버로 보내지 않는다
   저장·다시 그리기 규칙은 form.body.html 의 window.SPForm 을 거친다. */
(function () {
  "use strict";
  var D = window.SP_EDUPLAN, NEED = { office: 6, field: 12, sup: 16 };   // 별표 4 — 빌드 때 data/edu_hours.json 과 대조(build.py edu_plan_data)

  function boot() {
    var api = window.SPForm, box = document.getElementById("fLink");
    if (!api || !box || !D || !api.F || api.F.id !== "edu-plan") return;
    function S(v) { return v == null ? "" : String(v); }
    function esc(s) { return S(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function lget(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
    function r1(n) { return Math.round(n * 100) / 100; }
    function H(n) { return r1(n) + "시간"; }
    function sec(k) { return api.F.sections.filter(function (s) { return s.k === k; })[0]; }
    // 표에 적힌 줄(기본 문구 포함)
    function rows(k) {
      var s = sec(k), st = api.get(), n = Math.max(+st["n." + k] || s.rows || 1, st["nx." + k] ? 1 : (s.defaults || []).length), out = [];
      for (var r = 0; r < n; r++) out.push(s.cols.map(function (c, ci) { var v = st["t." + k + "." + r + "." + ci]; return S(v !== undefined ? v : (!st["nx." + k] && s.defaults && s.defaults[r] ? s.defaults[r][ci] : "")).trim(); }));
      return out;
    }
    // "2시간", "1시간 30분", "90분", "2h", "2" → 시간
    function hours(t) {
      t = S(t).replace(/\s/g, ""); var h = /(\d+(?:\.\d+)?)(?:시간|[hH])/.exec(t), m = /(\d+)분/.exec(t);
      if (h || m) return (h ? +h[1] : 0) + (m ? +m[1] / 60 : 0);
      return /^\d+(\.\d+)?$/.test(t) ? +t : 0;
    }
    function monthOf(t) { var m = /(\d{1,2})/.exec(S(t)); return m && +m[1] >= 1 && +m[1] <= 12 ? +m[1] : 0; }
    // 대상 칸의 말로 어느 시간 기준에 더할지 정한다
    function groups(course, who) {
      if (course === "관리감독자 정기교육") return ["sup"];
      if (course !== "근로자 정기교육") return [];
      if (/전\s*(근로자|직원|사원|종업원)|전체|전원|모든/.test(who)) return ["office", "field"];
      var o = /사무|판매/.test(who), f = /생산|현장|물류|시설|그 밖|작업|공정|건설/.test(who);
      return o ? (f ? ["office", "field"] : ["office"]) : ["field"];
    }
    function count(k) { var m = /\d[\d,]*/.exec(S(api.val("f." + k))); return m ? +m[0].replace(/,/g, "") : null; }
    function need() {
      var half = /^해당(?!\s*없음)/.test(api.val("f.half")), ex = /^적용(?!\s*안)/.test(api.val("f.exempt")), k = half ? 0.5 : 1;
      return { half: half, ex: ex, office: NEED.office * k * (ex ? 0.5 : 1), field: NEED.field * k * (ex ? 0.5 : 1), sup: NEED.sup * k };
    }
    var NAME = { office: "사무직·판매 직접 종사", field: "그 밖의 근로자", sup: "관리감독자" };

    // ---------- 문서에 적힌 계획을 계산
    function calc() {
      var q = need(), a = { q: q, g: {}, cal: [], warn: [] };
      ["office", "field", "sup"].forEach(function (g) { a.g[g] = { plan: [0, 0], done: [0, 0], item: {}, n: 0, noItem: 0 }; });
      var cal = {}, order = [];
      rows("monthly").forEach(function (r) {
        var m = monthOf(r[0]), h = hours(r[4]); if (!r[1]) return;
        var gs = groups(r[1], r[3]), key = r[1] + (r[1] === "근로자 정기교육" ? "|" + (gs.length > 1 ? "전 근로자" : NAME[gs[0]]) : "|");
        if (!cal[key]) { cal[key] = { c: r[1], w: key.split("|")[1], m: {}, any: false, sum: 0 }; order.push(key); }
        if (m) { cal[key].m[m] = (cal[key].m[m] || 0) + h; cal[key].sum += h; } else cal[key].any = true;
        gs.forEach(function (g) {
          var x = a.g[g]; x.n++;
          if (!m) return;
          var hf = m <= 6 ? 0 : 1; x.plan[hf] += h; if (r[7] === "완료") x.done[hf] += h;
          var it = (r[8].match(/\d+/g) || []).map(Number).filter(function (i) { return i >= 1 && i <= (g === "sup" ? D.si : D.wi).length; });
          if (!it.length) x.noItem++;
          it.forEach(function (i) { (x.item[i] = x.item[i] || []).indexOf(m) < 0 && x.item[i].push(m); });
        });
      });
      a.cal = order.map(function (k) { return cal[k]; });
      ["office", "field", "sup"].forEach(function (g) {
        var x = a.g[g], c = count({ office: "n_office", field: "n_other", sup: "n_sup" }[g]);
        x.need = q[g]; x.on = x.n > 0 || c > 0; x.none = c === 0 && !x.n;
        if (g === "sup") { var t = x.plan[0] + x.plan[1]; x.ok = t >= x.need - 1e-6; x.txt = x.ok ? "충족" : H(x.need - t) + " 부족"; }
        else {
          var s = [0, 1].map(function (i) { return Math.max(0, x.need - x.plan[i]); });
          x.ok = s[0] < 1e-6 && s[1] < 1e-6;
          x.txt = x.ok ? "충족" : [s[0] > 1e-6 ? "상반기 " + H(s[0]) + " 부족" : "", s[1] > 1e-6 ? "하반기 " + H(s[1]) + " 부족" : ""].filter(Boolean).join(", ");
        }
        x.miss = (g === "sup" ? D.si : D.wi).map(function (_, i) { return i + 1; }).filter(function (i) { return !x.item[i]; });
      });
      return a;
    }
    function tbl(head, body, cls) {
      return '<div class="tsc"' + (head.length > 4 ? ' style="--mw:' + (head.length > 8 ? 660 : 560) + 'px"' : "") + '><table class="gtab ep-t ' + (cls || "") + '"><thead><tr>' + head.map(function (h) { return "<th" + (h[1] ? ' style="width:' + h[1] + '%"' : "") + ">" + esc(h[0]) + "</th>"; }).join("") + "</tr></thead><tbody>" + body + "</tbody></table></div>";
    }
    function liveData(a) {
      var gs = ["field", "office", "sup"].filter(function (g) { return a.g[g].on; });
      return {
        judge: gs.map(function (g) {
          var x = a.g[g], s = g === "sup";
          return [(s ? "" : "근로자 정기교육 · ") + NAME[g] + (s ? " 정기교육" : ""), (s ? "연간 " : "매반기 ") + H(x.need) + " 이상", H(x.plan[0]), H(x.plan[1]), H(x.plan[0] + x.plan[1]), H(x.done[0] + x.done[1]), x.txt];
        }),
        cal: a.cal.map(function (c) { var r = [c.c + (c.w ? " (" + c.w + ")" : "")]; for (var m = 1; m <= 12; m++) r.push(c.m[m] != null ? S(r1(c.m[m]) || "●") : ""); return r.concat([c.any ? "○" : "", c.sum ? S(r1(c.sum)) : ""]); }),
        cover: gs
      };
    }
    function mons(l) { return l && l.length ? l.slice().sort(function (p, q) { return p - q; }).join("·") + "월" : "계획 없음"; }
    function live() {
      var a = calc(), d = liveData(a), el;
      if ((el = document.getElementById("live-judge"))) {
        el.innerHTML = d.judge.length ? tbl([["구분", 25], ["법정 기준(1인)", 17], ["상반기", 10], ["하반기", 10], ["연간 계획", 11], ["완료", 10], ["확인", 17]],
          d.judge.map(function (r, i) { return "<tr>" + r.map(function (v, j) { return "<td" + (j ? ' class="c' + (j === 6 ? (a.g[d.cover[i]].ok ? " ok" : " no") : "") + '"' : "") + ">" + esc(v) + "</td>"; }).join("") + "</tr>"; }).join("")) +
          (a.q.half || a.q.ex ? '<p class="ep-n">' + [a.q.half ? "교육시간 2분의 1 적용(별표 4 제1호 비고 3)" : "", a.q.ex ? "근로자 정기교육 100분의 50 면제(시행규칙 제27조제1항)" : ""].filter(Boolean).join(" · ") + "을 반영한 기준입니다." + (a.q.half && a.q.ex ? " 두 가지를 함께 적용할 수 있는지는 관할 지방고용노동관서에 확인하세요." : "") + "</p>" : "")
          : '<p class="ep-n no-print">월별 계획을 적으면 법정 시간을 채웠는지 여기에 나옵니다.</p>';
      }
      if ((el = document.getElementById("live-cal"))) {
        var hd = [["교육 종류", 24]]; for (var m = 1; m <= 12; m++) hd.push([m + "월", 0]);
        el.innerHTML = d.cal.length ? tbl(hd.concat([["수시", 6], ["계", 6]]), d.cal.map(function (r) { return "<tr>" + r.map(function (v, j) { return "<td" + (j ? ' class="c' + (v && j < 13 ? " on" : "") + '"' : "") + ">" + esc(v) + "</td>"; }).join("") + "</tr>"; }).join(""), "ep-cal") + '<p class="ep-n">숫자는 교육시간(1인 기준), ○는 채용·배치 등 사유가 생길 때 실시</p>' : "";
      }
      if ((el = document.getElementById("live-cover"))) {
        var wk = d.cover.filter(function (g) { return g !== "sup"; }), h = "";
        function half(l, f) { return mons((l || []).filter(function (m) { return f ? m <= 6 : m > 6; })); }
        function cl(v) { return "<td class=\"c" + (v === "계획 없음" ? " no" : "") + "\">" + v + "</td>"; }
        if (wk.length) h += tbl([["근로자 정기교육 내용", 0]].concat(wk.reduce(function (o, g) { var n = wk.length > 1 ? (g === "field" ? "그 밖 " : "사무·판매 ") : ""; return o.concat([[n + "상반기", 15], [n + "하반기", 15]]); }, [])),
          D.wi.map(function (t, i) { return "<tr><td>" + (i + 1) + ". " + esc(t) + "</td>" + wk.map(function (g) { var l = a.g[g].item[i + 1]; return cl(half(l, 1)) + cl(half(l, 0)); }).join("") + "</tr>"; }).join(""));
        if (a.g.sup.on) h += '<div style="height:8px"></div>' + tbl([["관리감독자 정기교육 내용", 0], ["교육 월", 24]], D.si.map(function (t, i) { return "<tr><td>" + (i + 1) + ". " + esc(t) + "</td>" + cl(mons(a.g.sup.item[i + 1])) + "</tr>"; }).join(""));
        el.innerHTML = h;
      }
      drawCheck(a);
    }

    // ---------- 계획 만들기
    var OPT = { field: [["12", "매월"], ["6", "두 달에 한 번"], ["4", "분기 1회"], ["0", "넣지 않음"]], office: [["6", "두 달에 한 번"], ["2", "반기 1회"], ["0", "넣지 않음"]], sup: [["4", "분기 1회"], ["2", "반기 1회"], ["1", "연 1회 위탁교육"], ["0", "넣지 않음"]] };
    var UI = "safetake.eduplan.ui", ui = lget(UI) || {};
    function up(h) { return Math.ceil(h * 2 - 1e-6) / 2; }
    function who(items) { return items.indexOf(1) < 0 && items.some(function (i) { return i === 2 || i === 4; }) ? "보건관리자" : "안전관리자"; }
    function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }).sort(function (p, q) { return p - q; }); }
    function join(ts) { return ts.length === 1 ? ts[0].t + "\n" + ts[0].d : ts.map(function (t) { return t.t; }).join("\n"); }
    function items(ts) { return uniq(ts.reduce(function (o, t) { return o.concat(t.i); }, [])); }
    function make(u) {
      var g = D.ind[+u.ind] || D.ind[0], q = need(), out = [];
      var nf = +u.field, no = +u.office, ns = +u.sup;
      if (nf) {
        var span = 12 / nf, h = up(q.field / (nf / 2));
        for (var i = 0; i < nf; i++) {
          var ts = g.m.slice(i * span, (i + 1) * span), it = items(ts), m = i * span + (span === 3 ? 2 : 1);
          out.push([m, "근로자 정기교육", join(ts), g.who, H(h), who(it), it.indexOf(3) >= 0 || /끼임|떨어짐|부딪힘|맞음/.test(ts[0].t) ? "현장교육" : "집체교육", "예정", it.join(", ")]);
        }
      }
      if (no) {
        var per = D.office.length / no, ho = up(q.office / (no / 2));
        for (var j = 0; j < no; j++) { var t2 = D.office.slice(j * per, (j + 1) * per), i2 = items(t2); out.push([no === 2 ? (j ? 10 : 4) : t2[0].m, "근로자 정기교육", join(t2), "사무직·판매직", H(ho), who(i2), "인터넷 원격교육", "예정", i2.join(", ")]); }
      }
      if (ns) {
        var p3 = D.sup.length / ns, hs = up(q.sup / ns), ms = { 4: [2, 5, 8, 11], 2: [5, 11], 1: [5] }[ns];
        for (var k = 0; k < ns; k++) { var t3 = D.sup.slice(k * p3, (k + 1) * p3); out.push([ms[k], "관리감독자 정기교육", join(t3), "관리감독자", H(hs), ns === 1 ? "위탁기관" : "안전관리자", ns === 1 ? "위탁교육" : "집체교육", "예정", items(t3).join(", ")]); }
      }
      out.sort(function (x, y) { return x[0] - y[0]; });
      out = out.map(function (r) { r[0] = r[0] + "월"; return r; });
      if (u.any) {
        var k2 = q.half ? 0.5 : 1;
        out.push(["수시", "근로자 채용 시 교육", "별표 5 채용 시 교육내용 — 기계·기구 위험성, 작업 순서·동선, 작업 개시 전 점검, 긴급조치, MSDS 등", "신규 입사자", H(8 * k2), "안전관리자", "혼합", "예정", ""]);
        out.push(["수시", "근로자 작업내용 변경 시 교육", "바뀐 작업의 위험과 안전작업방법 — 배치 전에 실시", "작업이 바뀐 근로자", H(2 * k2), "관리감독자", "현장교육", "예정", ""]);
        if (g.name === "건설업") out.push(["수시", "건설업 기초안전보건교육", "채용 전 이수증 확인(등록 교육기관)", "건설 일용근로자", "4시간", "위탁기관", "위탁교육", "예정", ""]);
      }
      return { rows: out, g: g, q: q };
    }
    function run() {
      var u = read(), has = rows("monthly").some(function (r) { return r[1] || r[2]; });
      if (!+u.field && !+u.office && !+u.sup) { api.say("넣을 교육을 하나 이상 고르세요"); return; }
      if (has && !window.confirm("지금 적힌 월별 계획을 새 계획으로 바꿀까요? '완료'로 표시한 줄도 함께 바뀝니다.\n(남겨 두려면 취소하고 '보관하고 새로 작성'을 먼저 누르세요)")) return;
      var p = make(u), k2 = p.q.half ? 0.5 : 1;
      api.setTable("monthly", p.rows);
      api.setField("year", u.year);
      if (!S(api.val("f.ind")).trim() || D.ind.some(function (g) { return g.name === api.val("f.ind"); })) api.setField("ind", p.g.name);
      [["n_other", "nf"], ["n_office", "no"], ["n_sup", "ns"]].forEach(function (x) { if (u[x[1]] !== "") api.setField(x[0], u[x[1]] + "명"); });
      var f = S(api.val("x.focus")).trim();
      if (!f || f === S(ui.focus)) {
        var L = ["위험성평가에서 위험성이 높게 나온 " + p.g.risk + " 작업을 중심으로 교육한다."];
        if (+u.field) L.push("현장 근로자 정기교육은 매반기 " + H(p.q.field) + " 이상 실시한다.");
        if (+u.office) L.push("사무직·판매직 정기교육은 매반기 " + H(p.q.office) + " 이상 실시한다.");
        if (+u.sup) L.push("관리감독자 정기교육은 연간 " + H(p.q.sup) + " 이상 이수한다.");
        L.push("신규 입사자와 작업이 바뀐 근로자는 배치 전에 교육하고, 미이수자는 같은 반기 안에 보충교육을 한다.");
        ui.focus = L.map(function (t, i) { return (i + 1) + ". " + t; }).join("\n"); api.setText("focus", ui.focus);
      }
      // 교육 종류별 표: 대상 인원·계획 시간·시기
      var st = api.get(), nm = function (v) { return v !== "" ? v + "명" : ""; }, row = function (r, n, h, t, w) { st["t.legal." + r + ".3"] = n; st["t.legal." + r + ".4"] = h; if (t) st["t.legal." + r + ".5"] = t; if (w) st["t.legal." + r + ".6"] = w; };
      var lab = function (k, v) { return (OPT[k].filter(function (o) { return o[0] === v; })[0] || ["", ""])[1].replace(" 위탁교육", ""); };
      if (+u.office) row(0, nm(u.no), "반기 " + H(up(p.q.office / (+u.office / 2)) * (+u.office / 2)), lab("office", u.office), "인터넷 원격교육");
      if (+u.field) row(1, nm(u.nf), "반기 " + H(up(p.q.field / (+u.field / 2)) * (+u.field / 2)), lab("field", u.field), "혼합");
      if (+u.sup) row(2, nm(u.ns), "연 " + H(up(p.q.sup / +u.sup) * +u.sup), lab("sup", u.sup), u.sup === "1" ? "위탁교육" : "집체교육");
      if (u.any) { row(3, "해당 인원", H(8 * k2)); row(4, "해당 인원", H(2 * k2)); }
      var full = sec("legal").defaults.map(function (d, r) { return d.map(function (v, c) { var x = st["t.legal." + r + "." + c]; return x !== undefined ? x : v; }); });
      api.setTable("legal", full);
      delete ui.draft; try { localStorage.setItem(UI, JSON.stringify(ui)); } catch (e) {}
      api.commit(p.g.name + " " + u.year + "년 계획 " + p.rows.length + "건을 넣었습니다 — 강사·일정·주제를 사업장에 맞게 고치세요");
      var t = document.getElementById("paper"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    // ---------- 특별교육
    function addSpecial() {
      var picked = [].map.call(box.querySelectorAll("[data-sp]:checked"), function (c) { return +c.dataset.sp; });
      if (!picked.length) { api.say("특별교육 대상 작업을 고르세요"); return; }
      var cur = rows("special").filter(function (r) { return r.some(Boolean); }), k = need().half ? 0.5 : 1, n = 0;
      picked.forEach(function (no) {
        var tag = "제" + no + "호 "; if (cur.some(function (r) { return r[0].indexOf(tag) === 0; })) return;
        cur.push([tag + D.sp.filter(function (x) { return x[0] === no; })[0][1], "", "작업 배치 전", H(16 * k), "안전관리자", "최초 작업 전 " + H(4 * k) + " 이상, 나머지는 3개월 이내 나누어 실시 가능. 단기간·간헐적 작업 " + H(2 * k) + " 이상"]); n++;
      });
      if (!n) { api.say("고른 작업은 이미 표에 있습니다"); return; }
      api.setTable("special", cur); api.commit("특별교육 대상 작업 " + n + "건을 넣었습니다 — 대상자를 적으세요");
      [].forEach.call(box.querySelectorAll("[data-sp]:checked"), function (c) { c.checked = false; }); spCount();
    }
    function spCount() { var b = box.querySelector("#epSpGo"), n = box.querySelectorAll("[data-sp]:checked").length; b.disabled = !n; b.textContent = n ? "고른 " + n + "개 작업 넣기" : "작업을 고르세요"; }

    // ---------- 교육 일지 → 실시 확인
    function logs() {
      var s = lget("safetake.edulog.v1"), out = []; if (!s) return out;
      var today = api.today(), add = function (x) { var f = x && x.formData; if (f && /^\d{4}-\d\d-\d\d$/.test(f.date || "") && f.date <= today && S(f.title).trim()) out.push({ id: f.mid || f.date + f.title, d: f.date, g: f.group, c: f.course, t: +f.target }); };
      add(s); (Array.isArray(s.history) ? s.history : []).forEach(function (h) { add(h && h.snap); });
      var seen = {}; return out.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = 1; return true; });
    }
    function fromLog() {
      var y = (/\d{4}/.exec(api.val("f.year")) || [""])[0], L = logs().filter(function (x) { return x.c === "regular" && x.d.slice(0, 4) === y; });
      if (!L.length) { api.say((y || "계획") + "년 정기교육 일지가 이 브라우저에 없습니다"); return; }
      var rs = rows("monthly"), n = 0, left = 0;
      L.forEach(function (x) {
        var m = +x.d.slice(5, 7), g = x.g === "supervisor" ? "sup" : x.t < 2 ? "office" : "field", hit = null, already = false;
        rs.forEach(function (r) { if (hit || monthOf(r[0]) !== m || groups(r[1], r[3]).indexOf(g) < 0) return; if (r[7] === "완료") already = true; else hit = r; });
        if (hit) { hit[7] = "완료"; n++; } else if (!already) left++;
      });
      if (n) api.setTable("monthly", rs);
      api.commit("교육 일지 " + L.length + "건 확인 — " + n + "건을 완료로 바꿨습니다" + (left ? ". 같은 달 계획이 없는 일지 " + left + "건은 직접 확인하세요" : ""));
    }
    // ---------- 직무교육 관리대장 → 이수 기한
    var DH = { "안전보건관리책임자": "신규 6 · 보수 6시간", "안전관리자": "신규 34 · 보수 24시간", "보건관리자": "신규 34 · 보수 24시간", "안전보건관리담당자": "보수 8시간" };
    function ledger() {
      var s = lget("safetake.form.edu-ledger") || {}, by = {};
      Object.keys(s).forEach(function (k) { var m = /^t\.list\.(\d+)\.(\d+)$/.exec(k); if (m) (by[m[1]] = by[m[1]] || [])[+m[2]] = S(s[k]).trim(); });
      return Object.keys(by).sort(function (a, b) { return a - b; }).map(function (k) { return by[k]; }).filter(function (r) { return r[1] || r[2]; });
    }
    function fromLedger() {
      var L = ledger(), has = rows("duty").some(function (r) { return r[1] || r[3] || r[4]; });
      if (has && !window.confirm("지금 적힌 직무교육 표를 관리대장 내용으로 바꿀까요?")) return;
      api.setTable("duty", L.map(function (r) { return [r[1], r[2], r[3], r[4], r[5], "", DH[r[2]] || "", r[7] || ""]; }));
      api.commit("직무교육 관리대장에서 " + L.length + "명을 가져왔습니다");
    }

    // ---------- 엑셀 저장
    function excel() {
      if (!window.XlsxLite) { api.say("엑셀 저장 기능을 불러오지 못했습니다. 새로고침해 주세요"); return; }
      var X = window.XlsxLite, a = calc(), d = liveData(a), st = api.get(), y = (/\d{4}/.exec(api.val("f.year")) || [""])[0];
      var co = S((lget("safetake.profile") || {}).company || (function () { try { return localStorage.getItem("safetake.company"); } catch (e) { return ""; } })());
      function C(v, s) { return { v: v, s: s || "left" }; }
      function ht(cells, cols, min) { return Math.max(min || 21, 15 * cells.reduce(function (n, c, i) { return Math.max(n, X.lines(c && c.v, cols[i])); }, 1) + 6); }
      function add(sh, cells, min) { sh.rows.push({ h: ht(cells, sh.cols, min), cells: cells }); }
      function full(sh, v, s, h) { var n = sh.cols.length, c = [C(v, s)]; if (s === "left") for (var i = 1; i < n; i++) c.push(C("", s)); sh.rows.push({ h: h || 22, cells: c }); sh.merges.push("A" + sh.rows.length + ":" + X.col(n - 1) + sh.rows.length); }
      function sheet(n, cols) { return { name: n, cols: cols, rows: [], merges: [], landscape: true, fitWidth: true }; }
      function table(sh, t, body, left) { var k = sec(t).cols; add(sh, k.map(function (c) { return C(c.label, "head"); })); body.forEach(function (r) { add(sh, r.map(function (v, i) { return C(v, (left || []).indexOf(i) >= 0 ? "left" : "center"); })); }); }
      var title = (y ? y + "년 " : "") + "연간 안전보건교육 계획서";

      var s1 = sheet("계획 개요", [20, 26, 30, 12, 16, 14, 14, 22]);
      full(s1, title, "title", 34); full(s1, [co, api.val("f.site") !== co ? api.val("f.site") : "", api.val("f.date") ? "작성일 " + api.val("f.date") : ""].filter(Boolean).join(" · "), "sub");
      var F1 = sec("legal") && api.F.sections[0].fields, buf = [];
      F1.forEach(function (f) { buf.push([f.label, S(api.val("f." + f.k))]); });
      for (var i = 0; i < buf.length; i += 2) {
        var b = buf[i + 1] || ["", ""], ln = [C(buf[i][0], "label"), C(buf[i][1]), C("", "left"), C("", "left"), C(b[0], "label"), C(b[1]), C("", "left"), C("", "left")], n = s1.rows.length + 1;
        s1.rows.push({ h: Math.max(22, 15 * Math.max(X.lines(buf[i][0], 17), X.lines(b[0], 13), X.lines(buf[i][1], 66), X.lines(b[1], 48)) + 6), cells: ln }); s1.merges.push("B" + n + ":D" + n, "F" + n + ":H" + n);
      }
      full(s1, "교육 목표와 중점 사항", "head"); full(s1, S(api.val("x.focus")), "left", 15 * X.lines(api.val("x.focus"), 150) + 10);
      full(s1, "교육 종류별 대상·법정 시간 (시행규칙 별표 4)", "head"); table(s1, "legal", rows("legal"), [0, 1, 2, 7]);
      full(s1, "법정 교육시간 충족 확인", "head");
      add(s1, ["구분", "법정 기준(1인)", "확인", "상반기", "하반기", "연간 계획", "완료", ""].map(function (v) { return C(v, "head"); }));
      d.judge.forEach(function (r) { add(s1, [C(r[0]), C(r[1], "center"), C(r[6], "center"), C(r[2], "center"), C(r[3], "center"), C(r[4], "center"), C(r[5], "center"), C("")]); });

      var s2 = sheet("월별 계획", [8, 20, 52, 18, 10, 14, 15, 10, 12]);
      full(s2, title + " — 월별 실시 계획", "title", 32); table(s2, "monthly", rows("monthly").filter(function (r) { return r[1] || r[2]; }), [2]); s2.titleRows = [2, 2]; s2.freeze = 2;

      var s3 = sheet("연간 일정표", [38, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 8]), hd = ["교육 종류"]; for (var m = 1; m <= 12; m++) hd.push(m + "월");
      full(s3, "연간 교육 일정표 (시간)", "title", 32); add(s3, hd.concat(["수시", "계"]).map(function (v) { return C(v, "head"); }));
      d.cal.forEach(function (r) { add(s3, r.map(function (v, j) { return C(j && v !== "" && !isNaN(+v) ? +v : v, j ? "center" : "left"); })); });

      var s4 = sheet("교육내용 확인", [70, 22, 22]);
      full(s4, "법정 교육내용 반영 확인 (시행규칙 별표 5)", "title", 32);
      d.cover.forEach(function (g) {
        var it = a.g[g].item, l = g === "sup" ? D.si : D.wi; add(s4, [C((g === "sup" ? "" : "근로자 정기교육 · ") + NAME[g] + (g === "sup" ? " 정기교육" : ""), "head"), C("상반기", "head"), C("하반기", "head")]);
        l.forEach(function (t, i) { add(s4, [C((i + 1) + ". " + t), C((it[i + 1] || []).filter(function (m) { return m <= 6; }).join("·") || "-", "center"), C((it[i + 1] || []).filter(function (m) { return m > 6; }).join("·") || "-", "center")]); });
      });

      var s5 = sheet("특별·직무교육", [40, 18, 16, 16, 16, 28, 22, 24]);
      full(s5, "특별교육 대상 작업과 직무교육 기한", "title", 32);
      add(s5, sec("special").cols.map(function (c) { return C(c.label, "head"); }).concat([C("", "head"), C("", "head")])); s5.merges.push("F2:H2");
      rows("special").filter(function (r) { return r.some(Boolean); }).forEach(function (r) { add(s5, r.map(function (v, i) { return C(v, i === 0 || i === 5 ? "left" : "center"); }).concat([C(""), C("")]), 36); s5.rows[s5.rows.length - 1].h = 36; s5.merges.push("F" + s5.rows.length + ":H" + s5.rows.length); });
      s5.rows.push({ h: 12, cells: [] });
      var dk = [2, 1, 3, 4, 5, 6, 7, 8]; add(s5, dk.map(function (i) { return C(sec("duty").cols[i].label, "head"); }));
      rows("duty").filter(function (r) { return r[1] || r[2]; }).forEach(function (r) { add(s5, dk.map(function (i) { return C(r[i], i === 8 ? "left" : "center"); })); });

      X.download(X.build({ sheets: [s1, s2, s3, s4, s5] }), [y, co, "연간 안전보건교육 계획서"].filter(Boolean).join("_").replace(/[\\/:*?"<>|]/g, "") + ".xlsx");
      api.say("엑셀 파일로 저장했습니다");
    }

    // ---------- 화면
    function num0(k) { var n = count(k), d = (ui.draft || {})[k]; return d != null ? S(d) : n == null ? "" : S(n); }   // 계획을 만들기 전에 적던 인원은 draft 에
    var now = new Date(), y0 = (/\d{4}/.exec(api.val("f.year")) || [String(now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0))])[0];
    var gi = D.ind.map(function (g) { return g.name; }).indexOf(api.val("f.ind")); if (gi < 0) gi = ui.ind != null && D.ind[+ui.ind] ? +ui.ind : 0;
    function sel(id, l, opts, v) { return '<label class="field"><span class="label">' + l + '</span><select class="sort" id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (S(v) === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>"; }
    function nin(id, l, v) { return '<label class="field"><span class="label">' + l + '</span><input type="text" inputmode="numeric" maxlength="6" id="' + id + '" value="' + esc(v) + '" placeholder="명"></label>'; }
    function read() {
      function v(id) { return document.getElementById(id).value; }
      function n(id) { return v(id).replace(/[^\d]/g, ""); }
      var u = { ind: v("epInd"), year: n("epY").slice(0, 4) || y0, field: v("epF"), office: v("epO"), sup: v("epS"), any: document.getElementById("epAny").checked, nf: n("epNf"), no: n("epNo"), ns: n("epNs") };
      ["ind", "field", "office", "sup", "any"].forEach(function (k) { ui[k] = u[k]; });
      return u;
    }
    box.className = "no-print ep";
    box.innerHTML = '<h2 class="h-sm">1년 계획 만들기</h2><div class="ep-g">' +
      sel("epInd", "업종", D.ind.map(function (g, i) { return [S(i), g.name]; }), gi) +
      '<label class="field"><span class="label">계획 연도</span><input type="text" inputmode="numeric" maxlength="4" id="epY" value="' + esc(y0) + '"></label></div><div class="ep-g3">' +
      sel("epF", "현장 근로자 정기교육", OPT.field, ui.field || "12") + sel("epO", "사무직·판매직 정기교육", OPT.office, ui.office || "6") + sel("epS", "관리감독자 정기교육", OPT.sup, ui.sup || "4") +
      nin("epNf", "현장 근로자 수", num0("n_other")) + nin("epNo", "사무직·판매직 수", num0("n_office")) + nin("epNs", "관리감독자 수", num0("n_sup")) + "</div>" +
      '<label class="ep-ck"><input type="checkbox" id="epAny"' + (ui.any === false ? "" : " checked") + "> 채용 시·작업내용 변경 시 교육도 넣기</label>" +
      '<div class="btns"><button type="button" class="btn" id="epGo">계획 만들기</button><button type="button" class="btn btn-ghost" id="epX">엑셀로 저장</button></div>' +
      '<div id="epChk" aria-live="polite"></div>' +
      '<details class="ep-d"><summary>특별교육 대상 작업 고르기 (39종)</summary><p class="hint">위쪽은 고른 업종에서 자주 해당하는 작업입니다. 보유 대수·높이 같은 기준은 시행규칙 별표 5 제1호라목에서 확인하세요.</p><div class="ep-sp" id="epSp"></div><button type="button" class="btn btn-sm" id="epSpGo" disabled>작업을 고르세요</button></details>' +
      '<div class="btns ep-im"><button type="button" class="btn btn-sm btn-ghost" id="epLog">교육 일지에서 실시 확인 가져오기</button><button type="button" class="btn btn-sm btn-ghost" id="epLed">직무교육 관리대장 가져오기</button></div>' +
      '<p class="hint">이어서 쓰기: <a href="../../edu-monthly/">월별 정기교육 자료</a> · <a href="../../edu-special/">특별교육 자료 39종</a> · <a href="../../edu-log/">교육 일지·서명부</a></p>';
    var css = document.createElement("style");
    css.textContent = ".ep{margin:0 0 14px}#fLink.ep{padding:16px}.ep>h2{margin:0 0 12px}.ep .field{margin:0}.ep-g,.ep-g3{display:grid;gap:10px;margin-bottom:10px}.ep-g{grid-template-columns:2fr 1fr}.ep-g3{grid-template-columns:repeat(3,minmax(0,1fr))}.ep select,.ep input[type=text]{width:100%;min-width:0}.ep input[type=text]{height:44px;border:1px solid var(--line);border-radius:10px;padding:0 12px;font:inherit;font-size:16px;background:var(--surface);color:var(--text)}" +
      ".ep-ck{display:flex;align-items:center;gap:8px;min-height:40px;font-size:15px}.ep-ck input,.ep-sp input{width:18px;height:18px;flex:none}.ep-l{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:6px;font-size:14.5px;line-height:1.55}.ep-l li{border-left:3px solid var(--green,#079455);padding-left:10px}.ep-l li.no{border-color:var(--red,#D92D20)}.ep-l li.ck{border-color:#C98A00}" +
      ".ep-d{margin:12px 0 0;border-top:1px solid var(--line);padding-top:4px}.ep-d>summary{min-height:44px;display:flex;align-items:center;font-weight:700;cursor:pointer}.ep-sp{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 14px;max-height:320px;overflow:auto;margin:6px 0 10px}.ep-sp label{display:flex;gap:8px;align-items:center;min-height:38px;font-size:14.5px;line-height:1.35}.ep-im{margin-top:10px}" +
      ".paper .ep-t td.c{text-align:center}.paper .ep-t td.no{font-weight:700;text-decoration:underline}.paper .ep-t td.ok{font-weight:700}.paper .ep-cal th,.paper .ep-cal td{padding-left:2px;padding-right:2px}.paper .ep-cal td:first-child{padding-left:6px}.paper .ep-cal td.on{background:#EEF2F7;font-weight:700}.paper .ep-n{font-size:11.5px;margin:4px 0 0;color:#333}" +
      "@media (max-width:640px){.ep-g3{grid-template-columns:1fr}.ep-g3 .field:nth-child(1){order:1}.ep-g3 .field:nth-child(4){order:2}.ep-g3 .field:nth-child(2){order:3}.ep-g3 .field:nth-child(5){order:4}.ep-g3 .field:nth-child(3){order:5}.ep-g3 .field:nth-child(6){order:6}.ep-sp{grid-template-columns:1fr}}@media print{.paper .ep-cal td.on{-webkit-print-color-adjust:exact;print-color-adjust:exact}}";
    document.head.appendChild(css);
    function drawSp() {
      var rec = (D.ind[+document.getElementById("epInd").value] || D.ind[0]).sp;
      document.getElementById("epSp").innerHTML = D.sp.slice().sort(function (a, b) { var p = rec.indexOf(a[0]) < 0, q = rec.indexOf(b[0]) < 0; return p === q ? a[0] - b[0] : p ? 1 : -1; })
        .map(function (x) { return '<label><input type="checkbox" data-sp="' + x[0] + '"><span>' + x[0] + "호 " + esc(x[1]) + "</span></label>"; }).join("");
      spCount();
    }
    function drawCheck(a) {
      var el = document.getElementById("epChk"), L = []; if (!el) return;
      ["field", "office", "sup"].forEach(function (g) {
        var x = a.g[g]; if (!x.on) return; var nm = NAME[g] + " 정기교육";
        L.push([x.ok ? "" : "no", "<b>" + nm + "</b> " + (g === "sup" ? "연간 " + H(x.plan[0] + x.plan[1]) : "상반기 " + H(x.plan[0]) + ", 하반기 " + H(x.plan[1])) + " / 기준 " + H(x.need) + " — " + x.txt]);
        if (x.n && x.miss.length) L.push(["ck", x.noItem === x.n ? nm + ": '별표 5 항목' 칸에 번호를 적으면 빠진 교육내용을 찾아 드립니다" : nm + " 계획에 없는 교육내용: " + x.miss.map(function (i) { return i + ". " + esc((g === "sup" ? D.si : D.wi)[i - 1]); }).join(", ")]);
      });
      el.innerHTML = L.length ? '<ul class="ep-l">' + L.map(function (x) { return "<li" + (x[0] ? ' class="' + x[0] + '"' : "") + ">" + x[1] + "</li>"; }).join("") + "</ul>" : "";
      document.getElementById("epLog").hidden = !logs().length; document.getElementById("epLed").hidden = !ledger().length;
    }
    document.getElementById("epGo").addEventListener("click", run);
    document.getElementById("epX").addEventListener("click", excel);
    document.getElementById("epLog").addEventListener("click", fromLog);
    document.getElementById("epLed").addEventListener("click", fromLedger);
    document.getElementById("epSpGo").addEventListener("click", addSpecial);
    document.getElementById("epInd").addEventListener("change", drawSp);
    document.getElementById("epSp").addEventListener("change", spCount);
    // 적던 값은 새로 고쳐도 남는다. 계획을 만들면 인원은 문서의 기본 정보 칸으로 옮겨 간다
    box.addEventListener("input", function (ev) {
      var k = { epNf: "n_other", epNo: "n_office", epNs: "n_sup" }[ev.target.id]; if (!ev.target.id || ev.target.dataset.sp) return;
      read(); if (k) { ui.draft = ui.draft || {}; ui.draft[k] = ev.target.value.slice(0, 6); }
      try { localStorage.setItem(UI, JSON.stringify(ui)); } catch (e) {}
    });
    box.hidden = false; drawSp();
    window.SPFormLive = live; live();
  }
  if (window.SPForm) boot(); else document.addEventListener("spform:ready", boot);
})();
