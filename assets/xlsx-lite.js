/* SafePlum xlsx-lite — 외부 라이브러리 없이 브라우저에서 .xlsx(엑셀 통합 문서)를 만든다. (2026-12-14, 위험성평가 작성기 엑셀 저장)
 * 매크로 없음. 셀 서식은 아래 STYLE 목록만 쓴다(테두리·머리글 음영·줄바꿈·가운데 정렬).
 * 수식 셀은 계산한 값도 같이 넣어, 수식을 다시 계산하지 않는 미리보기(메신저·휴대폰 뷰어)에서도 값이 보이게 한다.
 *
 * XlsxLite.build({ sheets: [sheet, ...] }) → Blob
 * sheet = {
 *   name: "시트 이름",
 *   cols: [폭(글자 수), ...],
 *   rows: [ { h: 줄 높이(pt, 생략 가능), cells: [cell, ...] }, ... ],   // cell: null | 문자열 | 숫자 | { v, s, f }
 *   merges: ["A1:P1", ...],
 *   breaks: [새 쪽을 시작할 줄 번호(1부터), ...],
 *   titleRows: [첫 줄, 끝 줄],      // 쪽마다 반복할 머리글 줄
 *   freeze: 고정할 줄 수(그 아래부터 스크롤),
 *   landscape: true, fitWidth: true
 * }
 * s(서식): "title" | "sub" | "head" | "label" | "left" | "center" | "note" | "num"(천 단위 쉼표) (생략하면 기본)
 */
(function (g) {
  "use strict";
  var STYLE = { "": 0, title: 1, sub: 2, head: 3, label: 4, left: 5, center: 6, note: 7, num: 8 };

  var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  var enc = new TextEncoder();

  // 압축 없이(store) 묶는 zip. 엑셀·한셀·LibreOffice·구글 시트 모두 읽는다
  function zip(files) {
    var parts = [], cen = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    var d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF,
      dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      var head = [].concat([0x50, 0x4B, 0x03, 0x04], u16(20), u16(0x0800), u16(0), u16(dt), u16(dd), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(head), name, data);
      cen.push(new Uint8Array([].concat([0x50, 0x4B, 0x01, 0x02], u16(20), u16(20), u16(0x0800), u16(0), u16(dt), u16(dd), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), name);
      off += head.length + name.length + data.length;
    });
    var cenSize = cen.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new Uint8Array([].concat([0x50, 0x4B, 0x05, 0x06], u16(0), u16(0), u16(files.length), u16(files.length), u32(cenSize), u32(off), u16(0)));
    return new Blob(parts.concat(cen, [end]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  function x(s) { return String(s == null ? "" : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function col(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; }
  function sheetName(n, i) { n = String(n || "").replace(/[\\\/\?\*\[\]:]/g, " ").trim().slice(0, 31); return n || "Sheet" + (i + 1); }

  function cellXml(c, ref) {
    if (c == null || c === "") return "";
    if (typeof c !== "object") c = { v: c };
    var s = STYLE[c.s || ""] || 0, sa = s ? ' s="' + s + '"' : "";
    if (c.f) {
      var isNum = typeof c.v === "number" && isFinite(c.v);
      return '<c r="' + ref + '"' + sa + (isNum ? "" : ' t="str"') + "><f>" + x(c.f) + "</f>" + (c.v == null || c.v === "" ? (isNum ? "" : "<v></v>") : "<v>" + x(c.v) + "</v>") + "</c>";
    }
    if (typeof c.v === "number" && isFinite(c.v)) return '<c r="' + ref + '"' + sa + "><v>" + c.v + "</v></c>";
    if (c.v == null || c.v === "") return sa ? '<c r="' + ref + '"' + sa + "/>" : "";
    return '<c r="' + ref + '"' + sa + ' t="inlineStr"><is><t xml:space="preserve">' + x(c.v) + "</t></is></c>";
  }

  function sheetXml(sh) {
    var rows = sh.rows || [], ncol = (sh.cols || []).length;
    rows.forEach(function (r) { ncol = Math.max(ncol, (r.cells || []).length); });
    var h = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
    // 엑셀은 '한 쪽 너비에 맞춤'이면 직접 넣은 쪽 나누기를 무시한다 → 쪽 나누기가 있으면 열 폭 합계로 배율을 계산해 넣는다
    var br = (sh.breaks || []).filter(function (n) { return n > 1 && n <= rows.length; });
    var fit = sh.fitWidth && !br.length, wsum = (sh.cols || []).reduce(function (a, w) { return a + (+w || 10) + 0.7; }, 0);
    var scale = Math.max(10, Math.min(100, Math.floor((sh.landscape ? 268 : 181) / Math.max(1, wsum * 1.95) * 100)));
    if (fit) h += '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>';
    h += '<dimension ref="A1:' + col(Math.max(0, ncol - 1)) + Math.max(1, rows.length) + '"/>';
    h += '<sheetViews><sheetView workbookViewId="0"' + (sh.zoom ? ' zoomScale="' + sh.zoom + '"' : "") + ">" +
      (sh.freeze ? '<pane ySplit="' + sh.freeze + '" topLeftCell="A' + (sh.freeze + 1) + '" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A' + (sh.freeze + 1) + '" sqref="A' + (sh.freeze + 1) + '"/>' : "") +
      "</sheetView></sheetViews>";
    h += '<sheetFormatPr defaultRowHeight="16.5"/>';
    if (sh.cols && sh.cols.length) h += "<cols>" + sh.cols.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (+w || 10) + '" customWidth="1"/>'; }).join("") + "</cols>";
    h += "<sheetData>";
    rows.forEach(function (r, ri) {
      var cells = (r.cells || []).map(function (c, ci) { return cellXml(c, col(ci) + (ri + 1)); }).join("");
      h += '<row r="' + (ri + 1) + '"' + (r.h ? ' ht="' + r.h + '" customHeight="1"' : "") + ">" + cells + "</row>";
    });
    h += "</sheetData>";
    if (sh.merges && sh.merges.length) h += '<mergeCells count="' + sh.merges.length + '">' + sh.merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join("") + "</mergeCells>";
    h += '<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>';
    h += '<pageSetup paperSize="9" orientation="' + (sh.landscape ? "landscape" : "portrait") + '"' + (fit ? ' fitToWidth="1" fitToHeight="0"' : ' scale="' + scale + '"') + "/>";
    // brk id = 새 쪽 바로 위 줄 번호(그 줄 다음에서 쪽이 나뉜다)
    if (br.length) h += '<rowBreaks count="' + br.length + '" manualBreakCount="' + br.length + '">' + br.map(function (n) { return '<brk id="' + (n - 1) + '" max="16383" man="1"/>'; }).join("") + "</rowBreaks>";
    return h + "</worksheet>";
  }

  var STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="5"><font><sz val="10"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>' +
    '<font><b/><sz val="16"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>' +
    '<font><sz val="9"/><color rgb="FF555555"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>' +
    '<font><b/><sz val="10"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>' +
    '<font><sz val="9"/><color rgb="FF666666"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFDDE2E8"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F6"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FF808080"/></left><right style="thin"><color rgb="FF808080"/></right><top style="thin"><color rgb="FF808080"/></top><bottom style="thin"><color rgb="FF808080"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="9">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    "</cellXfs>" +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function build(book) {
    var sheets = (book && book.sheets) || [], names = [];
    sheets.forEach(function (s, i) { var n = sheetName(s.name, i), k = 2; while (names.indexOf(n) >= 0) n = sheetName(s.name, i).slice(0, 28) + "(" + k++ + ")"; names.push(n); });
    var files = [];
    files.push({ name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + "</Types>" });
    files.push({ name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
    var dn = [];
    sheets.forEach(function (s, i) { if (s.titleRows) dn.push('<definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">\'' + x(names[i].replace(/'/g, "''")) + "'!$" + s.titleRows[0] + ":$" + s.titleRows[1] + "</definedName>"); });
    files.push({ name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>' +
      names.map(function (n, i) { return '<sheet name="' + x(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets>" + (dn.length ? "<definedNames>" + dn.join("") + "</definedNames>" : "") + '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>' });
    files.push({ name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
    files.push({ name: "xl/styles.xml", data: STYLES_XML });
    sheets.forEach(function (s, i) { files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: sheetXml(s) }); });
    return zip(files);
  }

  // 글자 폭으로 줄 높이 어림(엑셀은 열 때 줄바꿈 줄 높이를 다시 맞추지 않으므로 미리 잡아 둔다)
  function lines(text, width) {
    var n = 0;
    String(text == null ? "" : text).split("\n").forEach(function (seg) {
      var w = 0; for (var i = 0; i < seg.length; i++) w += seg.charCodeAt(i) > 0x2E7F ? 1.8 : 1;
      n += Math.max(1, Math.ceil(w / Math.max(1, (width || 10) - 1)));
    });
    return n;
  }
  function download(blob, name) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  g.XlsxLite = { build: build, col: col, lines: lines, download: download };
})(window);
