/* 간단버전 작성기 공용 모듈 (2026-12-23) — tools/tbm-lite · risk-lite · edu-lite · drill-lite · kyt-lite · place-lite · hazard-lite
   문서 모델 하나를 배치(mm)해서 미리보기·이미지·PDF·워드가 같은 모양으로 나온다. 외부 라이브러리·서버 전송 없음.
   모델 여러 개를 배열로 주면 구역이 이어진다(가로 평가표 + 세로 사진 첨부처럼).
   모델: { land, title, fs:[큰, 작은], one, min(사진 최소 높이), wsp(워드에서 글자가 더 길어질 때를 위해 사진 높이에서 뺄 값), spare(한 장으로 볼 때 남길 높이 — 워드는 조금 더 길어짐), py, lf, multiFs, hb(keep 표가 다음 쪽으로 넘어간 자리를 워드에서도 쪽 나눔으로), blocks:[ {cols:[mm], head:줄 수, rows:[[칸]], rh:[줄 최소 높이], keep(쪽에서 나누지 않음), tight(rh 를 글자 한 줄보다 낮게 둘 수 있음)} | {photos:"제목", caps:[..]} ] }
   칸: { t:글, th, c(가운데), b(굵게), s(가로 합침), rs(세로 합침 — 머리줄이나 keep 표에서만), e(고치기 키), img(사진 또는 null), fill(사진을 칸에 꽉 채움 — 넘치는 쪽을 자름), pos(자를 때 보이는 위치 0~1), fs(글자 크기), bd(그릴 테두리 LTRB — 없으면 네 변 모두), x(칸에 사선 / — 결재란 공석), t2·fs2(글 아래 작은 줄), sig(서명 그림 PNG — 칸 안에 맞춰 넣음), sk(서명 키 — 미리보기에서 누르면 서명 창) }
   title 을 비우면 제목 줄 없이 첫 블록부터 시작한다(결재란이 있는 교육일지). */
(function () {
  "use strict";
  var A = window.ADoc, IMG_OK = /^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/;
  var M_TOP = 20, S = 8, PX = 2, GAP = 3, FONT = '"Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function p2(n) { return ("0" + n).slice(-2); }
  function ymd(d) { d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function str(v, n) { return typeof v === "string" ? v.slice(0, n) : ""; }
  function toast(m) { if (A) A.toast(m); }
  // 공정 이름 바꾸기: { 업종: { 원래 이름: 고친 이름 } } — 두 간단버전이 함께 쓴다
  var NK = "safetake.lite.names";
  function names() { try { var o = JSON.parse(localStorage.getItem(NK) || "null"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  function nameOf(ind, g) { var n = names()[ind]; return (n && typeof n === "object" && Object.prototype.hasOwnProperty.call(n, g) && str(n[g], 60)) || g; }
  function rename(ind, g, v) { var o = names(), n = o[ind] && typeof o[ind] === "object" ? o[ind] : (o[ind] = {}); v = String(v || "").trim(); if (!v || v === g) delete n[g]; else n[g] = v.slice(0, 60); try { localStorage.setItem(NK, JSON.stringify(o)); } catch (e) {} }
  function mm(pt) { return pt * 0.352778; }

  // ---------- 배치 ----------
  var mc = document.createElement("canvas").getContext("2d");
  function font(g, fs, b) { g.font = (b ? 700 : 400) + " " + mm(fs) * S + "px " + FONT; }
  function wrap(txt, w, fs, b, px) {
    font(mc, fs, b); var out = [], lim = (w - 2 * px - 0.3) * S;
    String(txt == null ? "" : txt).split("\n").forEach(function (par) {
      var line = "";
      par.split(/(\s+)/).forEach(function (tok) {
        if (mc.measureText(line + tok).width <= lim) { line += tok; return; }
        if (line.trim()) { out.push(line.trimEnd()); line = ""; tok = tok.trimStart(); }
        while (tok && mc.measureText(tok).width > lim) { var n = 1; while (n < tok.length && mc.measureText(tok.slice(0, n + 1)).width <= lim) n++; out.push(tok.slice(0, n)); tok = tok.slice(n); }
        line = tok;
      });
      out.push(line.trimEnd());
    });
    return out;
  }
  function place(m, fs, photos) {
    var W = m.land ? 297 : 210, H = m.land ? 210 : 297, M = m.m || 14, CW = W - 2 * M, lh = mm(fs) * (m.lf || 1.45), py = m.py || 1.5, px = m.px || PX;
    var R = { W: W, H: H, M: M, CW: CW, fs: fs, lh: lh, py: py, px: px, title: m.title, tl: m.tl, tfs: m.tfs || M_TOP, th: m.th || (m.land ? 10 : 12), pages: [[]], ph: 0, over: false, phBreak: false, brk: {} }, y = M + (m.title ? m.th || (m.land ? 13 : 16) : 0), pg = R.pages[0];
    function feed() { pg = []; R.pages.push(pg); y = M; }
    m.blocks.forEach(function (b, bi) {
      if (b.photos) {
        var hh = lh + 2 * py, cap = b.caps ? hh : 0, cw = CW / 2, need = photos.reduce(function (n, p) { return p ? Math.max(n, (cw - 4) * p.h / p.w + 4) : n; }, 0) || (m.land ? 62 : 70), rest = H - M - y - hh - cap - 3;
        if (!m.one && rest < Math.min(need, m.min)) { feed(); rest = H - M - y - hh - cap - 3; R.phBreak = true; }
        var ph = Math.min(need, rest, 130); R.rest = rest; if (rest < 30) R.over = true; ph = Math.max(ph, 20); R.ph = ph;
        pg.push({ x: M, y: y, w: CW, h: hh, l: [b.photos], c: { th: 1 } }); y += hh;
        [0, 1].forEach(function (i) { pg.push({ x: M + cw * i, y: y, w: cw, h: ph, p: i }); }); y += ph;
        if (b.caps) { [0, 1].forEach(function (i) { pg.push({ x: M + cw * i, y: y, w: cw, h: cap, l: wrap(b.caps[i], cw, fs, 0, px).slice(0, 1), c: { t: b.caps[i], c: 1 } }); }); y += cap; }
        return;
      }
      var hd = b.head || 0, down = [];   // 머리줄의 세로 합침 때문에 비는 열
      var L = b.rows.map(function (row, ri) {
        var ci = 0, h = 0, out = [];
        row.forEach(function (c) {
          while (down[ci] > 0) { down[ci]--; ci++; }
          var w = 0, x = 0, k; for (k = 0; k < ci; k++) x += b.cols[k]; for (k = 0; k < (c.s || 1); k++) w += b.cols[ci + k];
          if (c.rs > 1) for (k = 0; k < (c.s || 1); k++) down[ci + k] = c.rs - 1;
          var l = wrap(c.t, w, c.fs || fs, c.th || c.b, px); if (!(c.rs > 1)) h = Math.max(h, l.length * (c.fs ? mm(c.fs) * (m.lf || 1.45) : lh) + 2 * py);
          out.push({ x: M + x, w: w, l: l, c: c }); ci += c.s || 1;
        });
        while (ci < b.cols.length) { if (down[ci] > 0) down[ci]--; ci++; }
        return { h: Math.max(h, b.tight ? 0 : lh + 2 * py, (b.rh && b.rh[ri]) || 0), cells: out };
      });
      function put(i) { L[i].cells.forEach(function (c) { var h = L[i].h; for (var k = 1; k < (c.c.rs || 1); k++) h += L[i + k].h; pg.push({ x: c.x, y: y, w: c.w, h: h, l: c.l, c: c.c }); }); y += L[i].h; }
      if (b.keep && pg.length && y + L.reduce(function (n, q) { return n + q.h; }, 0) > H - M) { feed(); if (m.hb) R.brk[bi] = true; }
      var hh2 = 0; for (var i = 0; i < hd; i++) hh2 += L[i].h;
      if (!m.one && !b.keep && pg.length && y + hh2 + (L[hd] ? L[hd].h : 0) > H - M) feed();
      for (i = 0; i < L.length; i++) {
        if (!m.one && !b.keep && i >= hd && y + L[i].h > H - M) { feed(); for (var q = 0; q < hd; q++) put(q); }
        put(i);
      }
      y += GAP;
    });
    if (m.one && y > H - M + 1) R.over = true;
    R.y = y; return R;
  }
  function layout(m, photos) {
    var r, fs;
    for (fs = m.fs[0]; fs >= m.fs[1]; fs -= 0.5) { r = place(m, fs, photos); if (m.one ? r.rest >= m.min : r.pages.length === 1 && r.y + (m.spare || 0) <= r.H - r.M + GAP) return r; }
    return m.one ? r : place(m, m.multiFs || m.fs[1], photos);   // 한 장에 안 들어가면 읽기 좋은 크기로 여러 장
  }
  function fonts(m) {
    if (!document.fonts) return Promise.resolve();
    var t = m.title + "0123456789~:/()." + m.blocks.map(function (b) { return b.photos ? b.photos + (b.caps || []).join("") : b.rows.map(function (r) { return r.map(function (c) { return c.t; }).join(""); }).join(""); }).join("");
    return Promise.all([400, 700, 800].map(function (w) { return document.fonts.load(w + ' 30px "Pretendard Variable"', t); })).catch(function () {});
  }

  // ---------- 화면(미리보기·브라우저 인쇄) ----------
  function arr(x) { return Array.isArray(x) ? x : [x]; }
  function paper(el, Ls, photos, edit) {
    Ls = arr(Ls); el.style.setProperty("--lw", Math.max.apply(null, Ls.map(function (L) { return L.W; })) + "mm");
    el.innerHTML = Ls.map(function (L) { return paperOf(L, photos, edit); }).join("");
  }
  function paperOf(L, photos, edit) {
    return L.pages.map(function (pg, n) {
      return '<div class="ld-page ' + (L.W > L.H ? "ld-land" : "ld-port") + '" style="width:' + L.W + "mm;height:" + L.H + 'mm">' + (n || !L.title ? "" : '<h3 style="' + (L.tl ? "text-align:left;padding-left:" + L.M + "mm;" : "") + 'top:' + L.M + "mm;font-size:" + L.tfs + 'pt;height:' + L.th * 0.8 + "mm;line-height:" + L.th * 0.8 + 'mm">' + esc(L.title) + "</h3>") + pg.map(function (c) {
        var st = "left:" + c.x.toFixed(2) + "mm;top:" + c.y.toFixed(2) + "mm;width:" + c.w.toFixed(2) + "mm;height:" + c.h.toFixed(2) + "mm;";
        if (c.p != null) { var p = photos[c.p]; return '<div class="ld-c ld-p" style="' + st + '">' + (p ? '<img src="' + p.data + '" alt="사진 ' + (c.p + 1) + '">' : "") + "</div>"; }
        if (c.c.img !== undefined) return '<div class="ld-c ld-p" style="' + st + '">' + (c.c.img ? '<img src="' + c.c.img.data + '" alt="사진"' + (c.c.fill ? ' style="width:100%;height:100%;max-width:none;max-height:none;object-fit:cover;object-position:' + c.c.pos * 100 + "% " + c.c.pos * 100 + '%"' : "") + ">" : "") + "</div>";
        var o = c.c, ed = edit && o.e ? ' contenteditable="plaintext-only" spellcheck="false" data-e="' + o.e + '"' : "";
        if (o.bd != null) st += "outline:0;border:0 solid #333;border-width:" + "TRBL".split("").map(function (k) { return o.bd.indexOf(k) < 0 ? "0" : ".25mm"; }).join(" ") + ";"; var fz = o.fs || L.fs;
        return '<div class="ld-c' + (o.th ? " ld-h" : "") + (o.c ? " ld-m" : "") + (o.b ? " ld-b" : "") + (o.sk ? ' ld-sk" role="button" tabindex="0" data-sk="' + esc(o.sk) + '" aria-label="' + esc(o.sl) + (o.sig ? " 서명 다시 하기" : " 서명하기") : "") + '" style="' + st + "padding:0 " + L.px + "mm;font-size:" + fz + "pt;line-height:" + (L.lh * fz / L.fs).toFixed(3) + 'mm"><span' + ed + ">" + esc(ed ? o.t : c.l.join("\n")) + (o.t2 ? '<em style="display:block;font-style:normal;font-weight:400;margin-top:2mm;font-size:' + o.fs2 + 'pt">' + esc(o.t2) + "</em>" : "") + "</span>" + (o.x ? '<svg class="ld-x" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="공석"><path d="M0 100L100 0" vector-effect="non-scaling-stroke"/></svg>' : "") + (o.sig ? '<img class="ld-sg" src="' + o.sig.data + '" alt="서명">' : "") + "</div>";
      }).join("") + "</div>";
    }).join("");
  }

  // ---------- 이미지·PDF ----------
  function pagesOf(Ls) { var o = []; arr(Ls).forEach(function (L) { L.pages.forEach(function (pg, n) { o.push({ L: L, n: n }); }); }); return o; }
  function crop(p, w, h, pos) { var k = Math.max(w / p.w, h / p.h), cw = w / k, ch = h / k; return { x: (p.w - cw) * pos, y: (p.h - ch) * pos, w: cw, h: ch }; }   // 칸 비율에 맞춰 남길 부분(원본 픽셀)
  function sigSize(p, w, h) { var k = Math.min((w - 2) / p.w, (h - 0.8) / p.h); return { w: p.w * k, h: p.h * k }; }   // 서명은 칸 안에 맞춘다
  function draw(q, photos) {
      var L = q.L, n = q.n, pg = L.pages[n];
      var cv = document.createElement("canvas"), g = cv.getContext("2d"); cv.width = L.W * S; cv.height = L.H * S;
      g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.textBaseline = "middle"; g.textAlign = "center";
      if (!n) { g.fillStyle = "#111"; g.font = "800 " + mm(L.tfs) * S + "px " + FONT; g.textAlign = L.tl ? "left" : "center"; g.fillText(L.title, (L.tl ? L.M : L.W / 2) * S, (L.M + L.th * 0.4) * S); }
      pg.forEach(function (c) {
        var o = c.c || {};
        if (o.th) { g.fillStyle = "#f0f0f0"; g.fillRect(c.x * S, c.y * S, c.w * S, c.h * S); }
        g.strokeStyle = "#333"; g.lineWidth = 0.25 * S;
        if (o.bd == null) g.strokeRect(c.x * S, c.y * S, c.w * S, c.h * S);
        else [["T", 0, 0, 1, 0], ["R", 1, 0, 1, 1], ["B", 0, 1, 1, 1], ["L", 0, 0, 0, 1]].forEach(function (k) { if (o.bd.indexOf(k[0]) < 0) return; g.beginPath(); g.moveTo((c.x + c.w * k[1]) * S, (c.y + c.h * k[2]) * S); g.lineTo((c.x + c.w * k[3]) * S, (c.y + c.h * k[4]) * S); g.stroke(); });
        if (c.p != null || o.img !== undefined) { var p = c.p != null ? photos[c.p] : o.img; if (p && o.fill) { var q = crop(p, c.w, c.h, o.pos); g.imageSmoothingQuality = "high"; g.drawImage(p.im, q.x, q.y, q.w, q.h, c.x * S, c.y * S, c.w * S, c.h * S); g.strokeRect(c.x * S, c.y * S, c.w * S, c.h * S); } else if (p) { var k = Math.min((c.w - 4) / p.w, (c.h - 4) / p.h), w = p.w * k, h = p.h * k; g.imageSmoothingQuality = "high"; g.drawImage(p.im, (c.x + (c.w - w) / 2) * S, (c.y + (c.h - h) / 2) * S, w * S, h * S); } return; }
        g.fillStyle = "#111"; font(g, o.fs || L.fs, o.th || o.b); var lh = L.lh * (o.fs || L.fs) / L.fs; var mid = o.th || o.c; g.textAlign = mid ? "center" : "left";
        if (o.x) { g.beginPath(); g.moveTo(c.x * S, (c.y + c.h) * S); g.lineTo((c.x + c.w) * S, c.y * S); g.stroke(); }
        if (o.sig) { var sz = sigSize(o.sig, c.w, c.h); g.imageSmoothingQuality = "high"; g.drawImage(o.sig.im, (c.x + (c.w - sz.w) / 2) * S, (c.y + (c.h - sz.h) / 2) * S, sz.w * S, sz.h * S); }
        var h2 = o.t2 ? 2 + mm(o.fs2) * 1.35 : 0, y0 = c.y + (c.h - c.l.length * lh - h2) / 2 + lh / 2;
        c.l.forEach(function (t, i) { g.fillText(t, (mid ? c.x + c.w / 2 : c.x + L.px) * S, (y0 + i * lh) * S); });
        if (o.t2) { font(g, o.fs2, 0); g.fillText(o.t2, (mid ? c.x + c.w / 2 : c.x + L.px) * S, (y0 + (c.l.length - 0.5) * lh + 2 + (h2 - 2) / 2) * S); }
      });
      return cv;
  }
  function blob(cv) { return new Promise(function (ok, no) { cv.toBlob(function (b) { b ? ok(b) : no(new Error("이미지를 만들지 못했습니다.")); }, "image/jpeg", 0.93); }); }
  function jpg(Ls, photos) {   // 여러 장이면 세로로 이어 붙인 한 장. 휴대폰(iOS) 캔버스 면적 한도 안으로 줄인다
    var ps = pagesOf(Ls); if (ps.length === 1) return blob(draw(ps[0], photos));
    var W = 0, H = 0; ps.forEach(function (q) { W = Math.max(W, q.L.W * S); H += q.L.H * S; });
    var o = document.createElement("canvas"), g = o.getContext("2d"), k = Math.min(1, 16000 / H, Math.sqrt(16e6 / (W * H))), y = 0; o.width = Math.round(W * k); o.height = Math.round(H * k);
    g.fillStyle = "#fff"; g.fillRect(0, 0, o.width, o.height); g.imageSmoothingQuality = "high";
    ps.forEach(function (q) { var x = draw(q, photos), w = x.width * k, h = x.height * k; g.drawImage(x, (o.width - w) / 2, y, w, h); y += h; x.width = x.height = 0; }); return blob(o);
  }
  var enc = new TextEncoder();
  function pdf(Ls, photos) {
    var ps = pagesOf(Ls);   // 한 쪽씩 그리고 비워 휴대폰 메모리를 아낀다
    return ps.reduce(function (pr, q) { return pr.then(function (a) { var cv = draw(q, photos); return blob(cv).then(function (b) { cv.width = cv.height = 0; return b.arrayBuffer(); }).then(function (x) { a.push(new Uint8Array(x)); return a; }); }); }, Promise.resolve([])).then(function (ims) {
      var parts = [], len = 0, off = [], n = ims.length, last = 2 + 3 * n;
      function w(x) { if (typeof x === "string") x = enc.encode(x); parts.push(x); len += x.length; }
      function obj(i, x) { off[i] = len; w(i + " 0 obj\n" + x + "\nendobj\n"); }
      w("%PDF-1.4\n"); obj(1, "<</Type/Catalog/Pages 2 0 R>>"); obj(2, "<</Type/Pages/Kids[" + ims.map(function (x, i) { return 3 + 3 * i + " 0 R"; }).join(" ") + "]/Count " + n + ">>");
      ims.forEach(function (im, i) {
        var L = ps[i].L, pw = (L.W * 72 / 25.4).toFixed(2), ph = (L.H * 72 / 25.4).toFixed(2), a = 3 + 3 * i, ct = "q " + pw + " 0 0 " + ph + " 0 0 cm /I Do Q";
        obj(a, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 " + pw + " " + ph + "]/Resources<</XObject<</I " + (a + 2) + " 0 R>>>>/Contents " + (a + 1) + " 0 R>>");
        obj(a + 1, "<</Length " + ct.length + ">>stream\n" + ct + "\nendstream");
        off[a + 2] = len; w(a + 2 + " 0 obj\n<</Type/XObject/Subtype/Image/Width " + L.W * S + "/Height " + L.H * S + "/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length " + im.length + ">>stream\n"); w(im); w("\nendstream\nendobj\n");
      });
      var x = len, t = "xref\n0 " + (last + 1) + "\n0000000000 65535 f \n"; for (var i = 1; i <= last; i++) t += ("000000000" + off[i]).slice(-10) + " 00000 n \n";
      w(t + "trailer\n<</Size " + (last + 1) + "/Root 1 0 R>>\nstartxref\n" + x + "\n%%EOF");
      return new Blob(parts, { type: "application/pdf" });
    });
  }

  // ---------- 워드(.docx) — 표·글자를 그대로 고칠 수 있다 ----------
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    var out = [], cen = [], pos = 0, cl = 0;
    function rec(sig, f, x) { var u = new Uint8Array(x ? 46 : 30), d = new DataView(u.buffer), o = x ? 6 : 4; d.setUint32(0, sig, true); if (x) d.setUint16(4, 20, true); d.setUint16(o, 20, true); d.setUint16(o + 2, 0x800, true); d.setUint16(o + 8, 0x21, true); d.setUint32(o + 10, f.crc, true); d.setUint32(o + 14, f.d.length, true); d.setUint32(o + 18, f.d.length, true); d.setUint16(o + 22, f.n.length, true); if (x) d.setUint32(42, f.pos, true); return u; }
    files.forEach(function (x) { var f = { n: enc.encode(x[0]), d: typeof x[1] === "string" ? enc.encode(x[1]) : x[1], pos: pos }; f.crc = crc(f.d); out.push(rec(0x04034B50, f), f.n, f.d); pos += 30 + f.n.length + f.d.length; cen.push(rec(0x02014B50, f, 1), f.n); cl += 46 + f.n.length; });
    var e = new Uint8Array(22), d = new DataView(e.buffer); d.setUint32(0, 0x06054B50, true); d.setUint16(8, files.length, true); d.setUint16(10, files.length, true); d.setUint32(12, cl, true); d.setUint32(16, pos, true);
    return new Blob(out.concat(cen, [e]), { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  }
  function xml(v) { return esc(String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")); }
  function docx(ms, Ls, photos) {
    ms = arr(ms); Ls = arr(Ls); var files = [], F2 = { files: files, rels: "", n: 0 };
    var body = ms.map(function (m, i) { return section(m, Ls[i], photos, F2, i === ms.length - 1); }).join("");
    return pack(body, F2);
  }
  function section(m, L, photos, F2, lastSec) {
    var tw = function (x) { return Math.round(x * 56.6929); }, emu = function (x) { return Math.round(x * 36000); }, ln = tw(L.lh);
    function para(t, o) { o = o || {}; return '<w:p><w:pPr>' + (o.kn ? "<w:keepNext/>" : "") + (o.brk ? "<w:pageBreakBefore/>" : "") + '<w:spacing w:before="0" w:after="0" w:line="' + (o.ln || (o.fs ? tw(L.lh * o.fs / L.fs) : ln)) + '" w:lineRule="exact"/><w:jc w:val="' + (o.c || o.th ? "center" : "left") + '"/></w:pPr>' + (t ? '<w:r><w:rPr>' + (o.th || o.b ? "<w:b/>" : "") + '<w:sz w:val="' + Math.round((o.fs || L.fs) * 2) + '"/></w:rPr><w:t xml:space="preserve">' + xml(t) + "</w:t></w:r>" : "") + "</w:p>"; }
    function cell(w, o, raw, vm) { return '<w:tc><w:tcPr><w:tcW w:w="' + tw(w) + '" w:type="dxa"/>' + (o.s > 1 ? '<w:gridSpan w:val="' + o.s + '"/>' : "") + (vm || "") + (o.bd != null ? "<w:tcBorders>" + [["T", "top"], ["L", "left"], ["B", "bottom"], ["R", "right"]].map(function (k) { return "<w:" + k[1] + (o.bd.indexOf(k[0]) < 0 ? ' w:val="nil"/>' : ' w:val="single" w:sz="6" w:space="0" w:color="333333"/>'); }).join("") + "</w:tcBorders>" : o.x ? '<w:tcBorders><w:tr2bl w:val="single" w:sz="6" w:space="0" w:color="333333"/></w:tcBorders>' : "") + (o.th ? '<w:shd w:val="clear" w:color="auto" w:fill="F0F0F0"/>' : "") + (o.fill ? "<w:tcMar>" + ["top", "left", "bottom", "right"].map(function (k) { return "<w:" + k + ' w:w="0" w:type="dxa"/>'; }).join("") + "</w:tcMar>" : "") + '<w:vAlign w:val="center"/></w:tcPr>' + (raw || String(o.t == null ? "" : o.t).split("\n").map(function (t) { return para(t, o); }).join("") + (o.t2 ? para("", { ln: tw(2) }) + para(o.t2, { fs: o.fs2, c: o.c, kn: o.kn }) : "")) + "</w:tc>"; }
    function table(ws, rows) { return '<w:tbl><w:tblPr><w:tblW w:w="' + tw(L.CW) + '" w:type="dxa"/><w:tblInd w:w="0" w:type="dxa"/><w:tblBorders>' + ["top", "left", "bottom", "right", "insideH", "insideV"].map(function (k) { return "<w:" + k + ' w:val="single" w:sz="6" w:space="0" w:color="333333"/>'; }).join("") + '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="' + tw(L.py) + '" w:type="dxa"/><w:left w:w="' + tw(L.px) + '" w:type="dxa"/><w:bottom w:w="' + tw(L.py) + '" w:type="dxa"/><w:right w:w="' + tw(L.px) + '" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + ws.map(function (w) { return '<w:gridCol w:w="' + tw(w) + '"/>'; }).join("") + "</w:tblGrid>" + rows.join("") + "</w:tbl>"; }
    function tr(cs, h, head, least) { return "<w:tr><w:trPr><w:cantSplit/>" + (h ? '<w:trHeight w:val="' + tw(h) + '" w:hRule="' + (least ? "atLeast" : "exact") + '"/>' : "") + (head ? "<w:tblHeader/>" : "") + "</w:trPr>" + cs.join("") + "</w:tr>"; }
    function laid(c) { for (var i = 0; i < L.pages.length; i++) for (var j = 0; j < L.pages[i].length; j++) if (L.pages[i][j].c === c) return L.pages[i][j].h; return 40; }   // 배치에서 정해진 칸 높이
    function pic(p, cw, h, o) {
      if (!p) return para("");
      var k = Math.min((cw - 5) / p.w, (h - 2 * L.py - 1) / p.h), cx = emu(p.w * k), cy = emu(p.h * k), src = "", n = ++F2.n, bin = atob(p.data.split(",")[1]), u = new Uint8Array(bin.length); for (var q = 0; q < bin.length; q++) u[q] = bin.charCodeAt(q);
      if (o && o.fill) { var z = crop(p, cw, h, o.pos), pc = function (v, all) { return Math.max(0, Math.round(v / all * 100000)); }; cx = emu(cw); cy = emu(h); src = '<a:srcRect l="' + pc(z.x, p.w) + '" t="' + pc(z.y, p.h) + '" r="' + pc(p.w - z.x - z.w, p.w) + '" b="' + pc(p.h - z.y - z.h, p.h) + '"/>'; }
      var png = o && o.png, ext = png ? ".png" : ".jpg"; if (png) { var gs = sigSize(p, cw, h); cx = emu(gs.w); cy = emu(gs.h); }
      F2.files.push(["word/media/p" + n + ext, u]); F2.rels += '<Relationship Id="rId' + (n + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p' + n + ext + '"/>';
      return '<w:p><w:pPr>' + (o && o.kn ? "<w:keepNext/>" : "") + '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>' + (png ? '<w:rPr><w:sz w:val="2"/></w:rPr>' : "") + '</w:pPr><w:r>' + (png ? '<w:rPr><w:sz w:val="2"/></w:rPr>' : "") + '<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + n + '" name="' + (png ? "서명 " : "사진 ") + n + '"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + n + '" name="p' + n + ext + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId' + (n + 1) + '"/>' + src + '<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    }
    var body = !L.title ? "" : para(L.title, { fs: L.tfs, b: 1, c: !m.tl, ln: tw(L.th * (m.th ? 0.8 : 1)) });
    m.blocks.forEach(function (b, bi) {
      if (bi || L.title) body += para("", { ln: tw(bi || !m.th ? GAP : 0.5), brk: (b.photos && L.phBreak) || L.brk[bi] });
      if (b.photos) {
        var cw = L.CW / 2, nr = m.blocks.reduce(function (n, q) { return n + (q.rows ? q.rows.length : 0); }, 0), h = m.one || L.phBreak ? Math.max(30, L.ph - 2 - (m.wsp || 0)) : Math.max(30, L.ph - 2 - nr * 0.4), rows = [tr([cell(L.CW, { t: b.photos, th: 1, s: 2, kn: 1 })]), tr([cell(cw, {}, pic(photos[0], cw, h)), cell(cw, {}, pic(photos[1], cw, h))], h)];
        if (b.caps) rows.push(tr([cell(cw, { t: b.caps[0], c: 1 }), cell(cw, { t: b.caps[1], c: 1 })]));
        body += table([cw, cw], rows); return;
      }
      var down = [];
      body += table(b.cols, b.rows.map(function (row, ri) {
        var ci = 0, out = [];
        function gapCells() { while (down[ci] && down[ci].n > 0) { down[ci].n--; var dn = down[ci]; out.push(cell(dn.w, { th: dn.th, s: dn.s, bd: dn.bd }, null, "<w:vMerge/>")); ci += dn.s; } }
        row.forEach(function (c) {
          var c0 = c; if (b.keep && ri < b.rows.length - 1) c = Object.assign({ kn: 1 }, c);
          gapCells(); var w = 0; for (var k = 0; k < (c.s || 1); k++) w += b.cols[ci + k];
          if (c.rs > 1) down[ci] = { n: c.rs - 1, w: w, s: c.s || 1, th: c.th, bd: c.bd };
          var ih = 0; if (c.img !== undefined) for (k = 0; k < (c.rs || 1); k++) ih += b.rh[ri + k];
          out.push(cell(w, c, c.img !== undefined ? pic(c.img, w, c.fill ? laid(c0) - 0.6 : ih - 1, c) : c.sig ? pic(c.sig, w - 2 * L.px + 1.5, laid(c0) - 2 * L.py - 0.4, { png: 1, kn: c.kn }) : null, c.rs > 1 ? '<w:vMerge w:val="restart"/>' : "")); ci += c.s || 1;
        });
        gapCells();
        return tr(out, b.rh ? b.rh[ri] - 0.35 : 0, ri < (b.head || 0), 1);
      }));
    });
    var sec = '<w:sectPr><w:pgSz w:w="' + tw(L.W) + '" w:h="' + tw(L.H) + '"' + (m.land ? ' w:orient="landscape"' : "") + '/><w:pgMar w:top="' + tw(L.M) + '" w:right="' + tw(L.M) + '" w:bottom="' + tw(L.M - 4) + '" w:left="' + tw(L.M) + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
    return body + (lastSec ? para("", { ln: 20 }) + sec : '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>' + sec + "</w:pPr></w:p>");
  }
  function pack(body, F2) {
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', F = '<w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕" w:cs="맑은 고딕"/>', R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    return zip([
      ["[Content_Types].xml", X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
      ["_rels/.rels", X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="word/document.xml"/></Relationships>'],
      ["word/document.xml", X + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="' + R + '" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>' + body + '</w:body></w:document>'],
      ["word/styles.xml", X + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' + F + '<w:sz w:val="22"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style></w:styles>'],
      ["word/_rels/document.xml.rels", X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + R + '/styles" Target="styles.xml"/>' + F2.rels + "</Relationships>"]
    ].concat(F2.files));
  }

  // ---------- 사진 2칸(줄여서 이 기기 IndexedDB 에 보관) ----------
  // o: { el, pid(i) → 저장 키, has() / has(값) → 사진 있음 표시, changed(), saved() }
  function Photos(o) {
    var P = { list: [null, null] }, no = 0, N = o.n == null ? 2 : o.n, nm = o.names || ["사진 1", "사진 2"];
    function open(data) { return new Promise(function (ok, bad) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { bad(new Error("이미지를 읽을 수 없습니다.")); }; im.src = data; }).then(function (im) { return { data: data, im: im, w: im.naturalWidth, h: im.naturalHeight }; }); }
    function setPic(i, data, to) { return open(data).then(function (p) { (to || P.list)[i] = p; }); }
    function small(d) {   // 사진이 많이 들어가는 문서는 더 줄인다
      return !o.max ? Promise.resolve(d) : open(d).then(function (p) { var k = Math.min(1, o.max / Math.max(p.w, p.h)); if (k === 1) return d; var c = document.createElement("canvas"); c.width = Math.round(p.w * k); c.height = Math.round(p.h * k); var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(p.im, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.85); });
    }
    P.draw = function () {
      var t = window.matchMedia("(hover:none) and (pointer:coarse)").matches;
      o.el.innerHTML = P.list.slice(0, N).map(function (p, i) {
        return '<div data-i="' + i + '"><div class="ld-pic">' + (p ? '<img src="' + p.data + '" alt="' + nm[i] + '">' : nm[i]) + '</div><div class="ld-pt">' + (t ? '<label class="f">촬영<input type="file" accept="image/*" capture="environment" aria-label="' + nm[i] + ' 촬영"></label>' : "") +
          '<label class="f">' + (t ? "앨범" : "사진 선택") + '<input type="file" accept="image/*"' + (N > 1 ? " multiple" : "") + ' aria-label="' + nm[i] + ' 선택"></label>' + (p ? '<button type="button" data-rm>삭제</button>' : "") + "</div></div>";
      }).join("");
    };
    P.read = function (pidOf) { var out = [null, null]; if (!A) return Promise.resolve(out); return Promise.all([0, 1].map(function (i) { return A.listPhotos(pidOf(i)).then(function (a) { if (a[0] && IMG_OK.test(a[0].data || "")) return setPic(i, a[0].data, out); }).catch(function () {}); })).then(function () { return out; }); };
    P.load = function () {
      var my = ++no; P.list = [null, null]; if (!A || !o.has()) return Promise.resolve();
      return Promise.all([0, 1].map(function (i) { return A.listPhotos(o.pid(i)).then(function (a) { if (my === no && a[0] && IMG_OK.test(a[0].data || "")) return setPic(i, a[0].data); }).catch(function () {}); }));
    };
    function add(i, files) {
      files = [].slice.call(files || []).slice(0, N); if (!files.length) return;
      if (!A) { toast("사진 기능을 불러오지 못했습니다. 새로고침해 주세요."); return; }
      var ids = [o.pid(0), o.pid(1)], slots = [i, 1 - i], left = 0; toast("사진을 줄이는 중…");
      files.reduce(function (pr, f, n) {
        return pr.then(function () { return A.shrink(f); }).then(small).then(function (d) {
          if (o.pid(0) !== ids[0]) return;   // 그사이 다른 문서로 바뀜
          return setPic(slots[n], d).then(function () { o.has(true); return A.putPhoto({ id: ids[slots[n]], doc: ids[slots[n]], data: d, caption: "", rel: "", taken: "", ord: 1, added: ymd() }).catch(function () { left++; }); });
        });
      }, Promise.resolve()).then(function () { toast(left ? "사진을 기기에 보관하지 못했습니다. 화면을 닫기 전에 파일로 저장하세요." : "사진을 넣었습니다."); }, function (e) { toast((e && e.message) || "사진을 넣지 못했습니다."); }).then(function () { P.draw(); o.changed(); });
    }
    o.el.addEventListener("change", function (ev) { var t = ev.target; if (t.type === "file") add(+t.closest("[data-i]").dataset.i, t.files); });
    o.el.addEventListener("click", function (ev) { if (!ev.target.closest("[data-rm]")) return; var i = +ev.target.closest("[data-i]").dataset.i; P.list[i] = null; if (A) A.delPhoto(o.pid(i)).catch(function () {}); o.has(!!(P.list[0] || P.list[1])); P.draw(); o.changed(); });
    return P;
  }

  // ---------- 서명(2026-12-30) — 문서 id 별로 이 기기에만. 키는 사람 이름·직책이라 줄이 바뀌어도 남의 칸에 들어가지 않는다 ----------
  // o: { pre, id() → 지금 문서 id, changed() }
  function Signs(o) {
    var G = { map: {} }, no = 0, OK = /^data:image\/png;base64,[A-Za-z0-9+\/]+=*$/;
    function open(data) { return new Promise(function (ok, bad) { var im = new Image(); im.onload = function () { ok({ data: data, im: im, w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = bad; im.src = data; }); }
    function doc(id) { return o.pre + ":" + id + ":sig"; }
    G.count = function () { return Object.keys(G.map).length; };
    G.load = function () {
      var my = ++no, id = o.id(), m = {}; G.map = {}; if (!A) return Promise.resolve();
      return A.listPhotos(doc(id)).then(function (a) { return Promise.all(a.map(function (p) { return p.rel && OK.test(p.data || "") ? open(p.data).then(function (x) { m[p.rel] = x; }, function () {}) : null; })); }).then(function () { if (my === no) { G.map = m; o.changed(); } }).catch(function () {});
    };
    G.drop = function (id) { if (A) A.listPhotos(doc(id)).then(function (a) { return Promise.all(a.map(function (p) { return A.delPhoto(p.id); })); }).catch(function () {}); };
    G.clear = function () { G.map = {}; G.drop(o.id()); o.changed(); };
    // 서명 창. 저장하면 then(true), 지우면 then(false), 취소하면 부르지 않는다
    G.ask = function (key, title, then) {
      if (!A || !A.signPad) { toast("서명 기능을 불러오지 못했습니다. 새로고침해 주세요."); return; }
      var id = o.id();
      A.signPad({ title: title, has: !!G.map[key], name: "", lw: 5 }, function (v) {
        if (o.id() !== id) return;
        var pid = doc(id) + ":" + key;
        if (v === null) { delete G.map[key]; A.delPhoto(pid).catch(function () {}); o.changed(); if (then) then(false); return; }
        if (!OK.test(v || "")) return;
        open(v).then(function (x) {
          G.map[key] = x; A.putPhoto({ id: pid, doc: doc(id), data: v, caption: "서명", rel: key, taken: "", ord: 1, added: ymd() }).catch(function () { toast("서명을 기기에 보관하지 못했습니다. 화면을 닫기 전에 파일로 저장하세요."); });
          o.changed(); if (then) then(true);
        });
      });
    };
    return G;
  }

  // 줄마다 칸 너비(w)가 다른 표를 한 표로 묶는다 — 모든 세로선을 모아 열을 만들고 가로 합침(s)을 계산. rs 로 내려오는 칸은 다음 줄에서 {skip:너비}로 비워 둔다
  function grid(rows) {
    var ed = [0], r1 = function (x) { return Math.round(x * 100) / 100; };
    rows.forEach(function (r) { var x = 0; r.forEach(function (c) { x = r1(x + (c.skip || c.w)); if (ed.indexOf(x) < 0) ed.push(x); }); });
    ed.sort(function (a, b) { return a - b; });
    return { cols: ed.slice(1).map(function (x, i) { return r1(x - ed[i]); }), rows: rows.map(function (r) { var x = 0; return r.map(function (c) { var a = ed.indexOf(x); x = r1(x + (c.skip || c.w)); return Object.assign({}, c, { s: ed.indexOf(x) - a }); }).filter(function (c) { return !c.skip; }); }) };
  }

  // 결재란: 직책 이름 목록(ap). 고치기·삭제·추가는 page() 의 #tAp 에서, 종이에는 제목·날짜와 한 표로
  var AP_MAX = 5;
  function apClean(v, d) { return (Array.isArray(v) ? v : d).slice(0, AP_MAX).map(function (x) { return str(x, 12); }); }
  function apvClean(v, ap) { return ap.map(function (x, i) { return !!(Array.isArray(v) && v[i]); }); }   // 공석 표시(ap 와 같은 순서)
  function apForm(ap, apv) {
    return ap.map(function (x, i) { return '<div class="tl-ap"><input type="text" data-k="ap.' + i + '" maxlength="12" aria-label="결재란 ' + (i + 1) + '번째 직책"><button type="button" class="v" data-apv="' + i + '" aria-pressed="' + !!apv[i] + '" aria-label="결재란 ' + (i + 1) + '번째 칸 공석(사선 표시)">공석</button><button type="button" data-apdel="' + i + '" aria-label="결재란 ' + (i + 1) + '번째 칸 삭제">삭제</button></div>'; }).join("") +
      '<div class="tl-2">' + (ap.length < AP_MAX ? '<button type="button" class="btn btn-ghost" data-apadd>' + (ap.length ? "칸 추가" : "결재란 넣기") + "</button>" : "") + (ap.length ? '<button type="button" class="btn btn-ghost" data-apoff>결재란 모두 삭제</button>' : "") + "</div>";
  }
  function headBlock(title, sub, ap, apv, sg) {   // sg(순서) → {sig, sk, sl} 결재란 서명(쓰는 작성기만)   // 왼쪽 제목·날짜(테두리 없음), 오른쪽 결재란 — 직책 줄은 낮게, 서명칸은 높게. 공석은 서명칸에 사선
    var n = ap.length, w = n ? Math.min(24, 82 / n) : 0, lw = 182 - (n ? 8 + w * n : 0);
    if (!n) return Object.assign(grid([[{ t: title, w: lw, bd: "", fs: 18, b: 1, c: 1 }], [{ t: sub, w: lw, bd: "", fs: 11, c: 1 }]]), { keep: 1, rh: [9, 7] });
    return Object.assign(grid([
      [{ t: title, w: lw, bd: "", fs: 18, b: 1, rs: 2, t2: sub, fs2: 11 }, { t: "결\n재", w: 8, th: 1, rs: 2 }].concat(ap.map(function (x, k) { return { t: x, w: w, c: 1, e: "ap." + k, fs: 8 }; })),
      [{ skip: lw }, { skip: 8 }].concat(ap.map(function (x, k) { return Object.assign({ t: "", w: w, x: !!(apv && apv[k]) }, sg && !(apv && apv[k]) ? sg(k) : null); }))]), { keep: 1, tight: 1, rh: [5, 18] });
  }

  // ---------- 화면 공통 틀(교육·훈련 간단버전) ----------
  // o: { key, pre(사진 키 앞말), fresh(root, 지난 문서) → 새 문서, clean(저장값) → 문서|null, form(문서, root), on(키, 값, 문서, root) → 참이면 입력칸 다시 그림, model(문서, 사진), hint(문서), name(문서), names, photos(사진 수 0|1|2), stay(참이면 날짜가 바뀌어도 같은 문서를 이어 씀), load(문서) → 줄별 사진 읽기 약속, drop(문서) 줄별 사진 지우기 }
  // 입력칸은 data-k="경로", 다음 문서에도 이어 쓸 값은 data-def, 종이 위 칸은 data-e="경로"
  function page(o) {
    var $ = function (id) { return document.getElementById(id); }, box = document.querySelector(".tl"), root = null, bad = false, tm, L, wide = window.matchMedia("(min-width:901px)");
    try { root = JSON.parse(localStorage.getItem(o.key) || "null"); } catch (e) {}
    if (!root || typeof root !== "object") root = {};
    function cl(c) { if (!c || typeof c !== "object" || !/^[a-z0-9]{4,40}$/.test(c.id || "")) return null; var d = o.clean(c); return d && Object.assign(d, { ap: apClean(c.ap, []), apv: apvClean(c.apv, apClean(c.ap, [])), id: c.id, day: str(c.day, 10), edited: !!c.edited, pics: !!c.pics }); }
    root = { v: 1, def: root.def && typeof root.def === "object" ? root.def : {}, cur: cl(root.cur), prev: cl(root.prev) };
    function save() { clearTimeout(tm); try { localStorage.setItem(o.key, JSON.stringify(root)); bad = false; } catch (e) { if (!bad) toast("이 브라우저에 저장하지 못했습니다. 지금 파일로 저장해 두세요."); bad = true; } }
    function soon() { clearTimeout(tm); tm = setTimeout(save, 250); }
    function pid(id, i) { return o.pre + ":" + id + ":" + i; }
    function kept(c) { return !!c && (c.edited || c.pics); }
    function fresh() { return Object.assign(o.fresh(root, root.cur), { ap: apClean(root.def.ap, o.ap), apv: apvClean(root.def.apv, apClean(root.def.ap, o.ap)), id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), day: ymd(), edited: false, pics: false }); }
    function retire() { var c = root.cur; if (kept(c)) { if (root.prev && A) { [0, 1].forEach(function (i) { A.delPhoto(pid(root.prev.id, i)).catch(function () {}); }); if (o.drop) o.drop(root.prev); } root.prev = c; } root.cur = fresh(); save(); }   // 손댄 문서는 '지난 문서'로
    if (!root.cur || (root.cur.day !== ymd() && !o.stay) || !kept(root.cur)) retire();
    function load() { return Promise.all([pics.load(), o.load ? o.load(root.cur) : null]); }
    function at(c, k, v) { var a = k.split("."), n = a.pop(), q = a.reduce(function (x, i) { return x && x[i]; }, c); if (!q) return ""; if (v !== undefined) q[n] = v; return q[n]; }
    var pics = Photos({ el: $("tPh"), n: o.photos, names: o.names, pid: function (i) { return pid(root.cur.id, i); }, has: function (v) { if (v != null) { root.cur.pics = v; save(); } return root.cur.pics; }, changed: paperNow });
    function form() {
      var c = root.cur, ak = c.ap.length + ":" + c.apv.join(); if ($("tAp").dataset.n !== ak) { $("tAp").innerHTML = apForm(c.ap, c.apv); $("tAp").dataset.n = ak; } o.form(c, root);
      box.querySelectorAll("[data-k]").forEach(function (q) { var v = at(c, q.dataset.k); if (q.type === "checkbox") q.checked = !!v; else if (q !== document.activeElement || q.tagName === "SELECT") q.value = v == null ? "" : v; });
      $("tPrev").hidden = !root.prev; if (root.prev) $("tPrevT").textContent = "지난 문서: " + root.prev.day.slice(5).replace("-", "/") + " " + o.name(root.prev).replace(/_/g, " ");
    }
    function paperNow() {
      L = layouts(o.model(root.cur, pics.list), pics.list); paper($("tPaper"), L, pics.list, wide.matches);
      var ov = arr(L).some(function (x) { return x.over; }) || (o.onePage && arr(L)[0].pages.length > 1); $("tWarn").hidden = !ov; if (ov) $("tWarn").textContent = "내용이 많아 A4 한 장을 넘습니다. 글이나 줄 수를 줄여 주세요.";
      var h = o.hint(root.cur); $("tMiss").hidden = !h; $("tMiss").textContent = h; refit();
    }
    function refit() { fit($("tStage"), $("tPaper")); }
    function all() { form(); pics.draw(); paperNow(); }
    function change(k, v, q) { root.cur.edited = true; at(root.cur, k, v); if (q && q.hasAttribute("data-def")) root.def[k] = v; if (/^ap\./.test(k)) root.def.ap = root.cur.ap.slice(); if (o.on && o.on(k, v, root.cur, root)) form(); soon(); paperNow(); }
    box.addEventListener("input", function (ev) { var q = ev.target; if (q.dataset.k) change(q.dataset.k, q.type === "checkbox" ? q.checked : q.value, q); });
    var DEF_AP = apClean(o.ap, []);
    function setAp(a, v) { root.cur.ap = a; root.cur.apv = apvClean(v, a); root.def.ap = a.slice(); root.def.apv = root.cur.apv.slice(); root.cur.edited = true; save(); form(); paperNow(); }
    $("tAp").addEventListener("click", function (ev) {
      var b = ev.target.closest("button"), a = root.cur.ap.slice(), v = root.cur.apv.slice(), i; if (!b) return;
      if (b.hasAttribute("data-apoff")) setAp([]); else if (b.hasAttribute("data-apdel")) { a.splice(+b.dataset.apdel, 1); v.splice(+b.dataset.apdel, 1); setAp(a, v); }
      else if (b.hasAttribute("data-apv")) { i = +b.dataset.apv; v[i] = !v[i]; setAp(a, v); var f = this.querySelector('[data-apv="' + i + '"]'); if (f) f.focus(); }
      else { setAp(a.length ? a.concat([""]) : DEF_AP.slice(), v); var q = this.querySelectorAll("input"); if (a.length && q.length) q[q.length - 1].focus(); }
    });
    $("tPaper").addEventListener("input", function (ev) { var q = ev.target.closest("[data-e]"); if (!q) return; root.cur.edited = true; at(root.cur, q.dataset.e, q.textContent.replace(/\n$/, "")); if (/^ap\./.test(q.dataset.e)) root.def.ap = root.cur.ap.slice(); soon(); form(); });
    $("tPaper").addEventListener("focusout", function (ev) { if (!(ev.relatedTarget && this.contains(ev.relatedTarget))) setTimeout(paperNow, 0); });
    $("tPrevB").addEventListener("click", function () { var c = root.cur; root.cur = root.prev; root.prev = kept(c) ? c : null; save(); load().then(all); });
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && root.cur.day !== ymd() && !kept(root.cur)) { retire(); all(); } });
    window.addEventListener("pagehide", save); window.addEventListener("resize", refit); wide.addEventListener("change", paperNow);
    buttons(box, { model: function () { return o.model(root.cur, pics.list); }, photos: function () { return pics.list; }, before: save, name: function () { return o.name(root.cur); } });
    all(); load().then(function () { pics.draw(); paperNow(); }); Promise.all(arr(o.model(root.cur, pics.list)).map(fonts)).then(paperNow);
    return { root: root, save: save, change: change, form: form, edited: function () { return root.cur.edited; }, redraw: function () { save(); form(); paperNow(); }, renew: function () { retire(); load().then(all); }, layout: function () { return layouts(o.model(root.cur, pics.list), pics.list); }, pics: pics };
  }

  // ---------- 저장·공유 버튼 ----------
  // root 안의 [data-out=jpg|pdf|docx], [data-share=jpg|pdf]. model()·photos()·name()·before()
  function layouts(m, photos) { return Array.isArray(m) ? m.map(function (x) { return layout(x, photos); }) : layout(m, photos); }
  function make(k, m, photos) { return Promise.all(arr(m).map(fonts)).then(function () { var L = layouts(m, photos); return k === "pdf" ? pdf(L, photos) : k === "jpg" ? jpg(L, photos) : docx(m, L, photos); }); }
  function safe(s) { return String(s || "").replace(/[^0-9A-Za-z가-힣]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30); }
  function buttons(root, o) {
    root.querySelectorAll("[data-out]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.disabled) return; b.disabled = true; o.before(); var k = b.dataset.out;
        make(k, o.model(), o.photos()).then(function (bl) { var a = document.createElement("a"), u = URL.createObjectURL(bl); a.href = u; a.download = o.name() + "." + k; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); toast("저장했습니다: " + a.download); })
          .catch(function (e) { console.warn(e); toast("파일을 만들지 못했습니다. 새로고침한 뒤 다시 해 주세요."); }).then(function () { b.disabled = false; });
      });
    });
    var sh = root.querySelector("[data-sharebox]");   // 공유는 이미지·PDF만(크롬이 워드 파일 공유를 막는다)
    try { sh.hidden = !(window.matchMedia("(hover:none) and (pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] })); } catch (e) {}
    sh.addEventListener("click", function (ev) {
      var k = ev.target.dataset.share; if (!k) return; o.before();
      make(k, o.model(), o.photos()).then(function (bl) { return navigator.share({ files: [new File([bl], o.name() + "." + k, { type: bl.type })] }); }).catch(function (e) { if (e && e.name === "AbortError") return; toast("공유하지 못했습니다. 저장한 뒤 앱에서 첨부해 주세요."); });
    });
  }
  function fit(stage, el) { var pg = el.querySelector(".ld-page"); if (!pg) return; var k = stage.clientWidth / pg.offsetWidth; el.style.transform = "scale(" + k + ")"; stage.style.height = Math.ceil(el.offsetHeight * k) + "px"; }

  window.SPLite = { nameOf: nameOf, rename: rename, esc: esc, p2: p2, ymd: ymd, shuffle: shuffle, str: str, toast: toast, layout: layout, layouts: layouts, fonts: fonts, paper: paper, fit: fit, make: make, safe: safe, Photos: Photos, buttons: buttons, grid: grid, page: page, headBlock: headBlock, Signs: Signs };
})();
