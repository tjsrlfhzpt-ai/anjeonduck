# -*- coding: utf-8 -*-
"""연간 안전보건교육 계획서(엑셀) — 2026-12-31 새로 만듦. python3 scripts/templates/make_xlsx.py 가 부른다.
기본정보에서 업종·횟수를 고르면 월별 계획 → 결재용 계획서 → 교육내용 반영표가 수식으로 채워진다(매크로 없음).
교육 주제는 웹 작성기와 같은 data/edu_plan.json, 시간·내용은 data/edu_hours.json(별표 4)·data/edu_contents.json(별표 5)."""
import datetime, json, re
from pathlib import Path
from xl_kit import *  # noqa
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/files/templates"
YEAR = 2027
GRAY, RULE = "E7E6E6", "F7F7F7"
load = lambda n: json.load(open(ROOT / "data" / n, encoding="utf-8"))
HB = f(9.5, True)
LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True, indent=1)


def eduplan():
    P, H, C, SPX = load("edu_plan.json"), load("edu_hours.json"), load("edu_contents.json"), load("edu_special.json")
    sec = {s["id"]: s for s in H["sections"]}
    assert sec["worker"]["rows"][0]["hours"] == sec["worker"]["rows"][1]["hours"] == "매반기 6시간 이상" and sec["worker"]["rows"][2]["hours"] == "매반기 12시간 이상"
    assert sec["supervisor"]["rows"][0]["hours"] == "연간 16시간 이상"
    short = lambda t: re.sub(r"\([^)]*\)", "", t).replace("에 관한 사항", "").replace("그 밖의 ", "그 밖에 ").strip()
    WI, SI = [short(x) for x in C["worker_regular"]], [short(x) for x in C["sup_regular"]]
    INDS = [g["name"] for g in P["ind"]]
    wb = new_book()
    hd = lambda ws, ref, v: box(ws, ref, v, HB, CENTER, GRAY)
    au = lambda ws, ref, v, fmt=None, font=None, al=CENTER: box(ws, ref, v, font or f(10), al, RULE, fmt)
    inp = lambda ws, ref, v=None, al=CENTER, fmt=None: box(ws, ref, v, f(10), al, None, fmt)
    def head(ws, text, last, sub=None):
        title(ws, text, last, sub=sub); ws.cell(row=1, column=1).font = f(16, True)
    def sect(ws, ref, text):
        c = ws[ref]; c.value = text; c.font = f(11, True); c.alignment = Alignment(vertical="center"); ws.row_dimensions[c.row].height = 21

    s0 = sheet(wb, "시작하기", [5, 22, 70, 3, 44])
    s1 = sheet(wb, "기본정보", [30, 30, 50])
    s2 = sheet(wb, "교육계획서", [22, 8] + [5.6] * 12 + [7, 7, 11], one_page=True)
    s3 = sheet(wb, "월별계획", [5, 7, 19, 14, 32, 40, 7, 11, 13, 10, 12, 8, 8, 8, 8], landscape=True)
    s4 = sheet(wb, "교육내용 반영표", [62] + [5.6] * 12, landscape=True, one_page=True)
    s5 = sheet(wb, "특별교육", [5, 34, 44, 18, 14, 9, 12, 12, 9, 13], landscape=True)
    s6 = sheet(wb, "직무교육 기한", [5, 11, 19, 12, 12, 12, 15, 12, 12, 13, 13, 18], landscape=True)
    s7 = sheet(wb, "개인별 이수현황", [5, 14, 11, 13] + [5] * 12 + [8, 8, 8, 32], landscape=True)
    s8 = sheet(wb, "실시현황", [12, 11, 11, 11, 11, 13, 13, 13])
    s9 = sheet(wb, "법정기준", [30, 60, 46], landscape=True)
    sT = sheet(wb, "주제목록", [26, 40, 60, 14, 13, 14], landscape=True)
    sC = sheet(wb, "계산", [16, 6, 8, 8, 28, 10, 8])

    # ================= 기본정보
    ws = s1
    head(ws, "기본정보", 3, sub="흰 칸을 채우면 다른 시트에 반영됩니다. 회색 칸은 자동 계산이고, 들어 있는 값은 예시입니다.")
    INFO = [("사업장명", "○○식품㈜ 본사·공장", "", None), ("업종", "식품 제조업", "목록에서 고르면 1년 교육 주제가 바뀝니다. 비슷한 업종을 고른 뒤 고쳐 쓰세요.", INDS),
            ("계획 연도", YEAR, "", None), ("상시근로자 수", 120, "", None), ("작성일", datetime.date(2026, 12, 31), "", None), ("작성자", "안전관리자 ○○○", "", None),
            ("산업안전보건위원회 의결일", None, "위원회를 두는 사업장은 교육에 관한 사항을 심의·의결로 정합니다(법 제24조제2항제1호).", None),
            ("현장 근로자 수", 95, "사무직·판매직이 아닌 '그 밖의 근로자'", None), ("사무직·판매직 수", 15, "사무직 종사 근로자, 판매업무에 직접 종사하는 근로자", None), ("관리감독자 수", 10, "", None),
            ("교육시간 2분의 1 적용", "해당 없음", "시행령 별표 1 제1호 사업, 상시 50명 미만 도매업·숙박 및 음식점업(별표 4 제1호 비고 3)", ["해당 없음", "해당"]),
            ("근로자 정기교육 면제", "적용 안 함", "전년도에 산업재해가 없으면 다음 연도에 한해 100분의 50 범위에서 면제 가능(시행규칙 제27조제1항)", ["적용 안 함", "적용"]),
            ("현장 근로자 교육 횟수", "매월", "", ["매월", "두 달에 한 번", "분기 1회"]), ("사무직·판매직 교육 횟수", "두 달에 한 번", "", ["두 달에 한 번", "반기 1회", "넣지 않음"]),
            ("관리감독자 교육 횟수", "분기 1회", "", ["분기 1회", "반기 1회", "연 1회", "넣지 않음"])]
    R = {}
    for i, (lab, v, note, opts) in enumerate(INFO):
        r = 4 + i; R[lab] = f"기본정보!$B${r}"
        hd(ws, f"A{r}", lab); inp(ws, f"B{r}", v, fmt="yyyy-mm-dd" if lab in ("작성일", "산업안전보건위원회 의결일") else None)
        c = ws[f"C{r}"]; c.value = note or None; c.font = f(9, False, MUTED); c.alignment = LEFT
        ws.row_dimensions[r].height = 30 if len(note) > 34 else 24
        if opts: dv_list(ws, f"B{r}", opts)
    dv_whole(ws, "B6", 2020, 2100); [dv_whole(ws, f"B{r}", 0, 99999) for r in (7, 11, 12, 13)]
    r = 4 + len(INFO) + 1
    sect(ws, f"A{r}", "적용 기준 (자동)"); header_row(ws, r + 1, ["구분", "법정 시간(1인)", "1회 교육시간과 횟수"], 22, fill_c=GRAY)
    BASE = {}
    ex, hf = f'IF({R["근로자 정기교육 면제"]}="적용",0.5,1)', f'IF({R["교육시간 2분의 1 적용"]}="해당",0.5,1)'
    for j, (g, b, per, k) in enumerate((("현장 근로자", 12, "매반기", "현장 근로자 교육 횟수"), ("사무직·판매직", 6, "매반기", "사무직·판매직 교육 횟수"), ("관리감독자", 16, "연간", "관리감독자 교육 횟수"))):
        x = r + 2 + j; hd(ws, f"A{x}", g + " 정기교육")
        au(ws, f"B{x}", f"={b}*{hf}" + (f"*{ex}" if j < 2 else ""), f'"{per} "General"시간 이상"')
        row0 = {0: 2, 1: 14, 2: 20}[j]
        au(ws, f"C{x}", f'=IF(계산!$G${row0}=0,"계획에 넣지 않음","1회 "&계산!$F${row0}&"시간 × 연 "&계산!$G${row0}&"회")')
        BASE[g] = f"기본정보!$B${x}"; ws.row_dimensions[x].height = 22
    r += 6; sect(ws, f"A{r}", "교육 목표")
    GOAL = ["위험성평가 결과 고위험 작업 위주로 교육 실시", "정기교육 법정시간 100% 이수(근로자, 관리감독자)", "신규 입사자 및 작업내용 변경자 배치 전 교육 실시", "미이수자는 해당 반기 내 보충교육 실시"]
    G0 = r + 1
    for i, g in enumerate(GOAL + [None]):
        inp(ws, f"A{G0 + i}:C{G0 + i}", g, LEFT); ws.row_dimensions[G0 + i].height = 22
    ws.print_area = f"A1:C{G0 + 4}"

    # ================= 주제목록 (키 = 업종|횟수|차례)
    ws = sT
    head(ws, "교육 주제 목록", 6, sub="월별계획이 이 표를 읽습니다. 주제를 사업장에 맞게 고치면 계획에 바로 반영됩니다. 첫 칸(찾기 값)은 고치지 마세요.")
    header_row(ws, 4, ["찾기 값", "교육 주제", "세부 내용", "별표 5 항목", "강사", "방법"], 24, fill_c=GRAY)
    uniq = lambda ts: sorted({i for t in ts for i in t["i"]})
    who = lambda it: "보건관리자" if 1 not in it and ({2, 4} & set(it)) else "안전관리자"
    tt = lambda ts: ts[0]["t"] if len(ts) == 1 else " / ".join(t["s"] for t in ts)
    dd = lambda ts: ", ".join(t["d"].split(", ")[0] if len(ts) > 2 else ", ".join(t["d"].split(", ")[:2]) for t in ts)
    T = []
    for g in P["ind"]:
        for nm, n in (("매월", 12), ("두 달에 한 번", 6), ("분기 1회", 4)):
            sp = 12 // n
            for i in range(n):
                ts = g["m"][i * sp:(i + 1) * sp]; it = uniq(ts)
                m = "현장교육" if 3 in it or re.search("끼임|떨어짐|부딪힘|맞음", ts[0]["t"]) else "집체교육"
                T.append((f'{g["name"]}|{nm}|{i + 1}', tt(ts), ts[0]["d"] if sp == 1 else dd(ts), it, who(it), m))
    for nm, n in (("두 달에 한 번", 6), ("반기 1회", 2)):
        sp = 6 // n
        for i in range(n):
            ts = P["office"][i * sp:(i + 1) * sp]; it = uniq(ts); T.append((f"사무|{nm}|{i + 1}", tt(ts), ts[0]["d"] if sp == 1 else dd(ts), it, who(it), "인터넷 원격교육"))
    for nm, n in (("분기 1회", 4), ("반기 1회", 2), ("연 1회", 1)):
        sp = 4 // n
        for i in range(n):
            ts = P["sup"][i * sp:(i + 1) * sp]; T.append((f"관리감독자|{nm}|{i + 1}", tt(ts), ts[0]["d"] if sp == 1 else dd(ts), uniq(ts), "위탁기관" if n == 1 else "안전관리자", "위탁교육" if n == 1 else "집체교육"))
    for i, (k, t, d, it, w, m) in enumerate(T):
        x = 5 + i
        for cc, v in enumerate((k, t, d, ", ".join(map(str, it)), w, m), 1):
            c = ws.cell(row=x, column=cc, value=v); c.font = f(9.5); c.border = BOX; c.alignment = LEFT if cc in (2, 3) else CENTER; c.number_format = "@"
            if cc == 1: c.fill = fill(RULE); c.font = f(8.5, False, MUTED)
        ws.row_dimensions[x].height = 15 * max(t.count("\n") + 1, d.count("\n") + 1, -(-len(d) // 42), -(-len(t) // 28)) + 8
    Tn = 4 + len(T); TR = lambda c: f"주제목록!${c}$5:${c}${Tn}"
    ws.freeze_panes = "B5"; ws.print_title_rows = "4:4"; ws.print_area = f"A1:F{Tn}"

    # ================= 계산(숨김): 후보 22줄 → 월 순서
    ws = sC
    for cc, v in enumerate(["대상", "차례", "월", "정렬", "찾기 값", "시간", "연 횟수"], 1): ws.cell(row=1, column=cc, value=v).font = HB
    cnt = lambda ref, m: "".join(f'IF({ref}="{k}",{v},' for k, v in m) + "0" + ")" * len(m)
    blocks = [("현장 근로자", 2, 12, "현장 근로자 교육 횟수", [("매월", 12), ("두 달에 한 번", 6), ("분기 1회", 4)], R["업종"]),
              ("사무직·판매직", 14, 6, "사무직·판매직 교육 횟수", [("두 달에 한 번", 6), ("반기 1회", 2)], '"사무"'),
              ("관리감독자", 20, 4, "관리감독자 교육 횟수", [("분기 1회", 4), ("반기 1회", 2), ("연 1회", 1)], '"관리감독자"')]
    for g, a, n, key, m, pre in blocks:
        N, S = f"$G${a}", f"$F${a}"
        ws[f"G{a}"] = "=" + cnt(R[key], m)
        ws[f"F{a}"] = f"=IF({N}=0,0,CEILING({BASE[g]}/({N}" + ("/2" if g != "관리감독자" else "") + "),0.5))"
        for i in range(n):
            x = a + i; ws[f"A{x}"] = g; ws[f"B{x}"] = i + 1
            mon = {"현장 근로자": f"IF({N}=4,B{x}*3,(B{x}-1)*12/{N}+1)", "사무직·판매직": f"IF({N}=2,B{x}*6-2,B{x}*2-1)", "관리감독자": f"IF({N}=4,B{x}*3-1,IF({N}=2,B{x}*6-1,5))"}[g]
            ws[f"C{x}"] = f'=IF(B{x}>{N},"",{mon})'
            ws[f"D{x}"] = f'=IF(C{x}="","",C{x}*100+ROW())'
            ws[f"E{x}"] = f'={pre}&"|"&{R[key]}&"|"&B{x}'
            if i: ws[f"F{x}"] = f"={S}"
    ws.sheet_state = "hidden"

    # ================= 월별계획
    ws = s3
    head(ws, "월별 교육 실시 계획", 15, sub="기본정보에 따라 자동 입력됩니다. 수정·추가할 수 있고, 교육 후 실시일과 인원을 입력하세요.")
    header_row(ws, 4, ["번호", "월", "교육 종류", "대상", "교육 주제", "세부 내용", "시간", "강사", "방법", "별표 5\n항목", "실시일", "대상\n인원", "이수\n인원", "이수율", "상태"], 32, fill_c=GRAY)
    a0, nA, n1 = 5, 22, 40; a1 = a0 + n1 - 1
    hc = lambda k: {"현장 근로자": R["현장 근로자 수"], "사무직·판매직": R["사무직·판매직 수"], "관리감독자": R["관리감독자 수"]}[k]
    for i in range(n1):
        x = a0 + i; grid(ws, x, x, 1, 15, height=41 if i < nA else 36 if i < nA + 2 else 22)
        for cc in (5, 6): ws.cell(row=x, column=cc).alignment = LEFT
        ws[f"A{x}"] = i + 1; ws[f"A{x}"].fill = fill(RULE)
        if i < nA:
            ix = f"MATCH(SMALL(계산!$D$2:$D$23,$A{x}),계산!$D$2:$D$23,0)"
            on = f"$A{x}>COUNT(계산!$D$2:$D$23)"
            cal = lambda c: f"INDEX(계산!${c}$2:${c}$23,{ix})"
            top = lambda c: f"INDEX({TR(c)},MATCH({cal('E')},{TR('A')},0))"
            put = lambda c, e_: ws.__setitem__(f"{c}{x}", f'=IF({on},"",{e_})')
            put("B", cal("C")); put("D", cal("A")); put("C", f'IF(D{x}="관리감독자","관리감독자 정기교육","근로자 정기교육")')
            put("E", top("B")); put("F", top("C")); put("G", cal("F")); put("H", top("E")); put("I", top("F")); put("J", top("D"))
            ws[f"L{x}"] = f'=IF(K{x}="","",IF(D{x}="현장 근로자",{hc("현장 근로자")},IF(D{x}="사무직·판매직",{hc("사무직·판매직")},IF(D{x}="관리감독자",{hc("관리감독자")},""))))'
        elif i < nA + 2:
            v = [("수시", "근로자 채용 시 교육", "신규 입사자", "채용 시 교육", "기계·기구 위험성, 작업 순서·동선, 작업 개시 전 점검, 긴급조치, MSDS 등 별표 5 채용 시 교육내용", 8, "안전관리자", "혼합"),
                 ("수시", "작업내용 변경 시 교육", "작업 변경자", "변경 작업의 안전작업방법", "변경 작업의 유해·위험요인, 작업 순서, 보호구 착용", 2, "관리감독자", "현장교육")][i - nA]
            for c, val in zip("BCDEFGHI", v): ws[f"{c}{x}"] = val if not isinstance(val, int) else f"={val}*{hf}"
        ws[f"B{x}"].number_format = '0"월"'; ws[f"G{x}"].number_format = 'General"시간"'; ws[f"K{x}"].number_format = "m/d"; ws[f"J{x}"].number_format = "@" if i >= nA else "General"
        ws[f"N{x}"] = f'=IF(OR(N(L{x})=0,M{x}=""),"",M{x}/L{x})'; ws[f"N{x}"].number_format = "0%"
        ws[f"O{x}"] = f'=IF(C{x}="","",IF(K{x}<>"","완료",IF(NOT(ISNUMBER(B{x})),"수시",IF(DATE({R["계획 연도"]},B{x}+1,0)<TODAY(),"지연","예정"))))'
        for c in "NO": ws[f"{c}{x}"].fill = fill(RULE)
        for c in "EF": ws[f"{c}{x}"].font = f(9)
    KIND = ["근로자 정기교육", "관리감독자 정기교육", "근로자 채용 시 교육", "작업내용 변경 시 교육", "특별교육", "건설업 기초안전보건교육", "직무교육", "기타"]
    dv_list(ws, f"C{a0}:C{a1}", KIND); dv_list(ws, f"D{a0}:D{a1}", ["전 근로자", "현장 근로자", "사무직·판매직", "관리감독자", "신규 입사자", "작업 변경자", "특별교육 대상자"])
    dv_list(ws, f"I{a0}:I{a1}", ["집체교육", "현장교육", "인터넷 원격교육", "위탁교육", "혼합"]); dv_date(ws, f"K{a0}:K{a1}")
    ws.conditional_formatting.add(f"O{a0}:O{a1}", FormulaRule(formula=[f'$O{a0}="지연"'], font=Font(name=FONT, bold=True, color="B42318")))
    ws.freeze_panes = "E5"; ws.print_title_rows = "4:4"; ws.print_area = f"A1:O{a1}"
    M = lambda c: f"월별계획!${c}${a0}:${c}${a1}"
    grp = lambda g: ["관리감독자"] if g == "관리감독자" else [g, "전 근로자"]
    course = lambda g: "관리감독자 정기교육" if g == "관리감독자" else "근로자 정기교육"
    def hsum(g, lo, hi, done=False):
        return "(" + "+".join(f'SUMIFS({M("G")},{M("C")},"{course(g)}",{M("D")},"{d}",{M("B")},">={lo}",{M("B")},"<={hi}"' + (f',{M("O")},"완료"' if done else "") + ")" for d in grp(g)) + ")"

    # ================= 교육계획서(결재용, 1쪽)
    ws = s2
    ws.merge_cells("A1:J2"); c = ws["A1"]; c.value = f'={R["계획 연도"]}&"년 연간 안전보건교육 계획서"'; c.font = f(18, True); c.alignment = Alignment(horizontal="center", vertical="center")
    approval(ws, 1, 11, labels=("작성", "검토", "승인"), width_cols=2, sign_h=40)
    ws.row_dimensions[3].height = 8
    pair = [("사업장명", f'={R["사업장명"]}&""', "업종", f'={R["업종"]}&""'), ("작성자", f'={R["작성자"]}&""', "작성일", f'={R["작성일"]}'),
            ("교육 대상", f'="현장 "&N({R["현장 근로자 수"]})&"명, 사무·판매 "&N({R["사무직·판매직 수"]})&"명, 관리감독자 "&N({R["관리감독자 수"]})&"명"', "위원회 의결일", f'=IF({R["산업안전보건위원회 의결일"]}="","",{R["산업안전보건위원회 의결일"]})')]
    for i, (a, b, c_, d) in enumerate(pair):
        x = 4 + i; hd(ws, f"A{x}", a); box(ws, f"B{x}:I{x}", b, f(10), LEFT); hd(ws, f"J{x}:L{x}", c_); box(ws, f"M{x}:Q{x}", d, f(10), CENTER, fmt="yyyy-mm-dd" if i else None); ws.row_dimensions[x].height = 23
    sect(ws, "A8", "1. 교육 목표")
    box(ws, "A9:Q9", "=" + "&CHAR(10)&".join(f'IF(기본정보!$A${G0 + i}="","","{i + 1}. "&기본정보!$A${G0 + i})' for i in range(5)), f(9.5), LEFT); ws.row_dimensions[9].height = 72
    sect(ws, "A11", "2. 정기교육 법정시간 이수 계획")
    for ref, v in (("A12:B12", "정기교육 대상"), ("C12:F12", "법정 기준(1인)"), ("G12:H12", "상반기"), ("I12:J12", "하반기"), ("K12:L12", "연간 계획"), ("M12:N12", "실시 완료"), ("O12:Q12", "확인")): hd(ws, ref, v)
    ws.row_dimensions[12].height = 22; JR = {}
    for i, g in enumerate(BASE):
        x = 13 + i; JR[g] = x; q = BASE[g]; sup = g == "관리감독자"
        box(ws, f"A{x}:B{x}", g, f(10), LEFT); au(ws, f"C{x}:F{x}", f"={q}", f'"{"연간" if sup else "매반기"} "General"시간 이상"')
        h = 'General"시간";;"-"'
        au(ws, f"G{x}:H{x}", "=" + hsum(g, 1, 6), h); au(ws, f"I{x}:J{x}", "=" + hsum(g, 7, 12), h); au(ws, f"K{x}:L{x}", f"=G{x}+I{x}", h); au(ws, f"M{x}:N{x}", "=" + hsum(g, 1, 12, True), 'General"시간"')
        cond = f'IF(K{x}>={q},"충족",ROUND({q}-K{x},1)&"시간 부족")' if sup else f'IF(AND(G{x}>={q},I{x}>={q}),"충족",IF(G{x}<{q},"상반기 "&ROUND({q}-G{x},1)&"시간","")&IF(AND(G{x}<{q},I{x}<{q}),", ","")&IF(I{x}<{q},"하반기 "&ROUND({q}-I{x},1)&"시간","")&" 부족")'
        au(ws, f"O{x}:Q{x}", f'=IF(AND(N({hc(g)})=0,K{x}=0),"대상 없음",{cond})', font=f(9.5, True)); ws.row_dimensions[x].height = 23
    ws.conditional_formatting.add("O13:Q15", FormulaRule(formula=['ISNUMBER(SEARCH("부족",$O13))'], font=Font(name=FONT, bold=True, color="B42318")))
    sect(ws, "A17", "3. 월별 교육 일정(1인 기준, 시간)")
    header_row(ws, 18, ["교육 종류", "대상"] + [f"{m}월" for m in range(1, 13)] + ["수시", "계", "법정 시간"], 24, fill_c=GRAY)
    cal = [("근로자 정기교육", "현장", "현장 근로자", None), ("근로자 정기교육", "사무·판매", "사무직·판매직", None), ("관리감독자 정기교육", "관리\n감독자", "관리감독자", None),
           ("근로자 채용 시 교육", "신규", None, "8h"), ("작업내용 변경 시 교육", "변경자", None, "2h"), ("특별교육", "대상자", None, "16h"), ("직무교육", "선임자", None, "별표 4")]
    for i, (k, t, g, law) in enumerate(cal):
        x = 19 + i; box(ws, f"A{x}", k, f(9.5), LEFT); box(ws, f"B{x}", t, f(8.5))
        for m in range(1, 13):
            c = ws.cell(row=x, column=2 + m)
            au(ws, c.coordinate, "=" + (hsum(g, m, m) if g else f'SUMIFS({M("G")},{M("C")},"{k}",{M("B")},{m})'), 'General;;', f(9.5, True))
        kc = course(g) if g else k
        au(ws, f"O{x}", f'=IF(COUNTIFS({M("C")},"{kc}",{M("B")},"수시")' + (f'+(COUNTA(특별교육!$B$5:$B$24)>0)' if k == "특별교육" else f"+(COUNTA('직무교육 기한'!$B$5:$B$24)>0)" if k == "직무교육" else "") + '>0,"○","")') if not g else au(ws, f"O{x}", None)
        au(ws, f"P{x}", f"=SUM(C{x}:N{x})", 'General;;', f(9.5, True))
        if g: au(ws, f"Q{x}", f"={BASE[g]}", f'"{"연" if g == "관리감독자" else "반기"} "General"시간"', f(9))
        elif law[-1] == "h": au(ws, f"Q{x}", f"={law[:-1]}*{hf}", 'General"시간"', f(9))
        else: au(ws, f"Q{x}", law, None, f(9))
        ws.row_dimensions[x].height = 26
    c = ws["A26"]; c.value = "※ 일용근로자, 단기 기간제근로자의 채용 시·변경 시·특별교육 시간은 별표 4에 따름"; c.font = f(8.5, False, MUTED)
    sect(ws, "A28", "4. 교육 운영")
    OPS = [("강사", "안전관리자, 보건관리자, 관리감독자 등 시행규칙 제26조제3항에 해당하는 사람 또는 등록 안전보건교육기관"), ("기록", "교육일지, 참석자 서명부, 교육자료 보관"), ("미이수자", "해당 반기 내 보충교육 실시"), ("특별교육", '=IF(COUNTA(특별교육!$B$5:$B$24)=0,"대상 작업 없음 또는 확인 전","대상 작업 "&COUNTA(특별교육!$B$5:$B$24)&"건(특별교육 시트 참조)")')]
    for i, (a, b) in enumerate(OPS):
        x = 29 + i; hd(ws, f"A{x}", a); box(ws, f"B{x}:Q{x}", b, f(9.5), LEFT); ws.row_dimensions[x].height = 24
    ws.print_area = "A1:Q32"

    # ================= 교육내용 반영표
    ws = s4
    head(ws, "법정 교육내용 반영표", 13, sub="월별계획의 '별표 5 항목' 번호를 읽어 표시합니다. ●가 없는 항목은 계획에 넣으세요. (시행규칙 별표 5)")
    x = 4
    for g, L in (("현장 근로자", WI), ("사무직·판매직", WI), ("관리감독자", SI)):
        header_row(ws, x, [("관리감독자" if g == "관리감독자" else "근로자") + " 정기교육 내용" + ("" if g == "관리감독자" else f"({g})")] + [f"{m}월" for m in range(1, 13)], 21, fill_c=GRAY); x += 1; b0 = x
        for i, t in enumerate(L, 1):
            box(ws, f"A{x}", f"{i}. {t}", f(9.5), LEFT); ws.row_dimensions[x].height = 18.5
            who_ = "+".join(f'({M("D")}="{d}")' for d in grp(g))
            for m in range(1, 13):
                au(ws, ws.cell(row=x, column=1 + m).coordinate, f'=IF(SUMPRODUCT(({M("C")}="{course(g)}")*({M("B")}={m})*({who_})*ISNUMBER(SEARCH(",{i},",","&SUBSTITUTE({M("J")}," ","")&",")))>0,"●","")', None, f(9.5))
            x += 1
        ws.conditional_formatting.add(f"A{b0}:A{x - 1}", FormulaRule(formula=[f'COUNTIF($B{b0}:$M{b0},"●")=0'], font=Font(name=FONT, bold=True, color="B42318")))
        x += 1
    ws.print_area = f"A1:M{x - 2}"

    # ================= 특별교육
    ws = s5
    head(ws, "특별교육 대상 작업과 실시 관리", 10, sub="작업을 고르면 법정 교육내용과 시간이 나옵니다. 보유 대수·높이 같은 대상 기준은 시행규칙 별표 5 제1호라목 원문으로 확인하세요.")
    header_row(ws, 4, ["번호", "대상 작업", "법정 교육내용", "대상자(부서·인원)", "고용 형태", "법정\n시간", "최초\n작업일", "분할 교육\n완료 기한", "실시\n시간", "확인"], 32, fill_c=GRAY)
    SPN = [f'{x["no"]}호 {x["short"]}' for x in SPX["items"]]
    detail = {x["no"]: [t.replace("에 관한 사항", "") for t in x["items"]] for x in C["special"]}
    for i in range(20):
        x = 5 + i; grid(ws, x, x, 1, 10, height=62 if i < 8 else 30); ws[f"A{x}"] = i + 1
        for c_ in "BC": ws[f"{c_}{x}"].alignment = LEFT
        ws[f"C{x}"].font = f(8.5)
        ws[f"C{x}"] = f'=IF(B{x}="","",IFERROR(INDEX(법정기준!$B$SP0:$B$SP1,MATCH(B{x},법정기준!$A$SP0:$A$SP1,0)),"목록에서 작업을 고르세요"))'
        ws[f"F{x}"] = f'=IF(OR(B{x}="",E{x}=""),"",IF(E{x}="일용·1주 이하",IF(LEFT(B{x},3)="39호",8,2),IF(E{x}="단기간·간헐적",2,16))*{hf})'; ws[f"F{x}"].number_format = 'General"시간"'
        ws[f"H{x}"] = f'=IF(OR(G{x}="",E{x}<>"일반"),"",EDATE(G{x},3))'
        ws[f"J{x}"] = f'=IF(OR(B{x}="",F{x}=""),"",IF(N(I{x})>=F{x},"이수",IF(G{x}="","작업 전 교육",IF(N(I{x})<IF(E{x}="일반",4*{hf},F{x}),"작업 전 시간 부족",IF(H{x}<TODAY(),"기한 경과","분할 교육 중")))))'
        for c_ in "GH": ws[f"{c_}{x}"].number_format = "yyyy-mm-dd"
        ws[f"I{x}"].number_format = 'General"시간"'
        for c_ in "CFHJ": ws[f"{c_}{x}"].fill = fill(RULE)
    dv_list(ws, "E5:E24", ["일반", "단기간·간헐적", "일용·1주 이하"]); dv_date(ws, "G5:G24")
    example(ws, 5, [None, SPN[33], None, "시설팀 2명", "단기간·간헐적"]); example(ws, 6, [None, SPN[12], None, "물류팀 6명", "일반"])
    ws.conditional_formatting.add("J5:J24", FormulaRule(formula=['OR($J5="작업 전 시간 부족",$J5="기한 경과")'], font=Font(name=FONT, bold=True, color="B42318")))
    c = ws["A26"]; c.value = "일반 근로자는 최초 작업에 종사하기 전 4시간 이상을 먼저 하고 나머지 12시간은 3개월 이내에 나누어 할 수 있습니다(별표 4). 특별교육을 하면 채용 시·작업내용 변경 시 교육을 한 것으로 봅니다(시행규칙 제26조제1항)."; c.font = f(8.5, False, MUTED)
    ws.freeze_panes = "C5"; ws.print_title_rows = "4:4"; ws.print_area = "A1:J26"

    # ================= 직무교육 기한
    ws = s6
    head(ws, "직무교육 이수 기한", 12, sub="선임일과 이수일을 적으면 신규·보수교육 기한이 계산됩니다. 신규교육은 선임 후 3개월(의사인 보건관리자 1년), 보수교육은 신규 이수 후 매 2년 되는 날의 전후 6개월(시행규칙 제29조).")
    ws.row_dimensions[2].height = 28
    header_row(ws, 4, ["번호", "성명", "직무", "선임일", "신규교육\n이수일", "최근 보수\n교육일", "법정 시간\n(신규/보수)", "신규교육\n기한", "보수교육\n시작", "보수교육\n기준일", "보수교육\n끝", "상태"], 32, fill_c=GRAY)
    for i in range(20):
        x = 5 + i; grid(ws, x, x, 1, 12, height=21); ws[f"A{x}"] = i + 1
        for c_ in "DEFHIJK": ws[f"{c_}{x}"].number_format = "yyyy-mm-dd"
        ws[f"G{x}"] = f'=IF(C{x}="","",IF(C{x}="안전보건관리책임자","6시간 / 6시간",IF(C{x}="안전보건관리담당자","- / 8시간",IF(OR(C{x}="안전관리자",LEFT(C{x},5)="보건관리자"),"34시간 / 24시간","별표 4 확인"))))'
        ws[f"H{x}"] = f'=IF(OR(D{x}="",C{x}="안전보건관리담당자"),"",EDATE(D{x},IF(C{x}="보건관리자(의사)",12,3)))'
        k = f'(IF(F{x}="",0,INT((DATEDIF(E{x},MAX(E{x},F{x}),"m")+6)/24))+1)*24'
        for c_, off in (("I", "-6"), ("J", ""), ("K", "+6")): ws[f"{c_}{x}"] = f'=IF(E{x}="","",EDATE(E{x},{k}{off}))'
        ws[f"L{x}"] = f'=IF(C{x}="","",IF(E{x}="",IF(C{x}="안전보건관리담당자","보수교육 시기 확인",IF(D{x}="","선임일 입력",IF(H{x}<TODAY(),"신규교육 기한 경과","신규교육 대상"))),IF(K{x}<TODAY(),"보수교육 기한 경과",IF(I{x}<=TODAY(),"보수교육 기간","이수 유지"))))'
        for c_ in "GHIJKL": ws[f"{c_}{x}"].fill = fill(RULE)
    dv_list(ws, "C5:C24", ["안전보건관리책임자", "안전관리자", "보건관리자", "보건관리자(의사)", "안전보건관리담당자", "기타"]); dv_date(ws, "D5:F24")
    example(ws, 5, [None, "김○○", "안전보건관리책임자", "2025-11-03", "2026-01-15"]); example(ws, 6, [None, "이○○", "안전관리자", "2023-03-02", "2023-05-12", "2025-04-18"])
    ws.conditional_formatting.add("L5:L24", FormulaRule(formula=['ISNUMBER(SEARCH("경과",$L5))'], font=Font(name=FONT, bold=True, color="B42318")))
    ws.freeze_panes = "D5"; ws.print_title_rows = "4:4"; ws.print_area = "A1:L24"

    # ================= 개인별 이수현황
    ws = s7; p0, p1 = 7, 206
    head(ws, "개인별 정기교육 이수현황", 20, sub="사람마다 달별 이수 시간을 적으면 반기·연간 합계와 부족 시간이 나옵니다. 200명까지 쓸 수 있고, 인쇄 영역은 47명까지 잡혀 있으니 더 많으면 늘려 주세요.")
    for ref, v in (("A4:B4", "등록 인원"), ("E4:G4", "상반기 이수"), ("J4:L4", "하반기 이수"), ("O4:Q4", "연간 이수")): hd(ws, ref, v)
    ST = lambda c: f"{c}{p0}:{c}{p1}"
    au(ws, "C4:D4", f"=COUNTA({ST('C')})", '0"명"')
    header_row(ws, 6, ["번호", "소속", "성명", "구분"] + [f"{m}월" for m in range(1, 13)] + ["상반기", "하반기", "연간", "확인"], 26, fill_c=GRAY)
    nd = f'IF($D{{x}}="현장 근로자",{BASE["현장 근로자"]},{BASE["사무직·판매직"]})'
    for i in range(p1 - p0 + 1):
        x = p0 + i; grid(ws, x, x, 1, 20, height=20); ws[f"A{x}"] = i + 1; n_ = nd.format(x=x)
        for c_, fx in (("Q", f"SUM(E{x}:J{x})"), ("R", f"SUM(K{x}:P{x})"), ("S", f"Q{x}+R{x}")): ws[f"{c_}{x}"] = f'=IF(C{x}="","",{fx})'
        ws[f"T{x}"] = (f'=IF(OR(C{x}="",D{x}=""),"",IF(D{x}="관리감독자",IF(S{x}>={BASE["관리감독자"]},"이수",ROUND({BASE["관리감독자"]}-S{x},1)&"시간 남음"),'
                       f'IF(AND(Q{x}>={n_},R{x}>={n_}),"이수",IF(Q{x}<{n_},"상반기 "&ROUND({n_}-Q{x},1)&"시간 ","")&IF(R{x}<{n_},"하반기 "&ROUND({n_}-R{x},1)&"시간 ","")&"남음")))')
        for c_ in "QRST": ws[f"{c_}{x}"].fill = fill(RULE)
        for cc in range(5, 20): ws.cell(row=x, column=cc).number_format = "General"
    dv_list(ws, f"D{p0}:D{p1}", ["현장 근로자", "사무직·판매직", "관리감독자"])
    W_ = f'({ST("$D")}="현장 근로자")*({{c}}>={BASE["현장 근로자"]})+({ST("$D")}="사무직·판매직")*({{c}}>={BASE["사무직·판매직"]})'
    # 이름이 없는 줄의 빈 글자는 숫자보다 크다고 비교되므로 이름이 있는 줄만 센다
    nm = f'({ST("$C")}<>"")'
    au(ws, "H4:I4", f'=SUMPRODUCT({nm}*({W_.format(c=ST("$Q"))}))', '0"명"'); au(ws, "M4:N4", f'=SUMPRODUCT({nm}*({W_.format(c=ST("$R"))}))', '0"명"')
    au(ws, "R4:T4", f'=COUNTIF({ST("T")},"이수")&"명 / "&COUNTA({ST("C")})&"명"')
    example(ws, p0, [None, "생산1팀", "김○○", "현장 근로자", 2, 2, 2]); example(ws, p0 + 1, [None, "경영지원팀", "이○○", "사무직·판매직", 2, None, 2]); example(ws, p0 + 2, [None, "생산1팀", "박○○", "관리감독자", None, 4])
    ws.freeze_panes = f"E{p0}"; ws.print_title_rows = "6:6"; ws.print_area = f"A1:T{p0 + 46}"

    # ================= 실시현황
    ws = s8
    head(ws, "월별 실시현황", 8, sub="월별계획의 실시일과 인원을 모아 보여 줍니다(자동).")
    header_row(ws, 4, ["월", "계획", "완료", "지연", "실시율", "대상 인원", "이수 인원", "이수율"], 24, fill_c=GRAY)
    for m in range(1, 14):
        x = 4 + m; tot = m == 13; box(ws, f"A{x}", "합계" if tot else f"{m}월", f(10, tot), CENTER, GRAY if tot else None)
        for c_, e_ in (("B", f'COUNTIFS({M("B")},{m})'), ("C", f'COUNTIFS({M("B")},{m},{M("O")},"완료")'), ("D", f'COUNTIFS({M("B")},{m},{M("O")},"지연")'), ("F", f'SUMIFS({M("L")},{M("B")},{m},{M("O")},"완료")'), ("G", f'SUMIFS({M("M")},{M("B")},{m},{M("O")},"완료")')):
            au(ws, f"{c_}{x}", f"=SUM({c_}5:{c_}16)" if tot else "=" + e_, '0"건";;"-"' if c_ in "BCD" else '0"명";;"-"', f(10, tot))
        au(ws, f"E{x}", f'=IF(B{x}=0,"",C{x}/B{x})', "0%", f(10, tot)); au(ws, f"H{x}", f'=IF(F{x}=0,"",G{x}/F{x})', "0%", f(10, tot)); ws.row_dimensions[x].height = 24
    ws.conditional_formatting.add("D5:D17", FormulaRule(formula=["D5>0"], font=Font(name=FONT, bold=True, color="B42318")))
    c = ws["A19"]; c.value = "채용 시·작업내용 변경 시 교육처럼 '수시'인 교육은 월별 집계에 넣지 않습니다."; c.font = f(8.5, False, MUTED); ws.print_area = "A1:H19"

    # ================= 법정기준
    ws = s9
    head(ws, "법정 교육시간과 특별교육 내용", 3, sub=H["source"] + f' · 확인 {P["checked"]}')
    x = 4
    def rows_(hdr, rr):
        nonlocal x
        header_row(ws, x, hdr, 24, fill_c=GRAY); x += 1
        for v in rr:
            for cc, t in enumerate(v, 1):
                c = ws.cell(row=x, column=cc, value=t); c.font = f(9.5); c.alignment = LEFT; c.border = BOX
            ws.row_dimensions[x].height = 14.5 * max(-(-len(v[0]) // 19), -(-len(v[1]) // 38), sum(-(-max(1, len(q)) // 29) for q in v[2].split("\n"))) + 8; x += 1
        x += 1
    rows_(["근로자 교육", "대상", "교육시간"], [(q["course"], q["target"], q["hours"]) for q in sec["worker"]["rows"]])
    rows_(["관리감독자 교육", "대상", "교육시간"], [(q["course"], q["target"], q["hours"]) for q in sec["supervisor"]["rows"]])
    rows_(["직무교육 대상", "신규교육", "보수교육"], [(q["target"], q["new"], q["re"]) for q in sec["duty"]["rows"]])
    header_row(ws, x, ["특별교육 대상 작업", "법정 교육내용(별표 5 제1호라목 개별내용)", "대상 기준(원문)"], 24, fill_c=GRAY); x += 1; q0 = x
    for it, n in zip(SPX["items"], SPN):
        d = " / ".join(detail[it["no"]]); full = [y for y in C["special"] if y["no"] == it["no"]][0]["name"]
        for cc, t in enumerate((n, d, full), 1):
            c = ws.cell(row=x, column=cc, value=t); c.font = f(9); c.alignment = LEFT; c.border = BOX
        ws.row_dimensions[x].height = min(400, 13.5 * max(-(-len(n) // 20), -(-len(d) // 38), -(-len(full) // 29)) + 8); x += 1
    ws.print_area = f"A1:C{x - 1}"
    for r_ in range(5, 25): s5[f"C{r_}"].value = s5[f"C{r_}"].value.replace("SP0", str(q0)).replace("SP1", str(x - 1))
    dv_ref(s5, "B5:B24", f"법정기준!$A${q0}:$A${x - 1}")

    # ================= 시작하기
    ws = s0
    head(ws, "연간 안전보건교육 계획서", 3, sub="기본정보 시트부터 입력하세요.")
    sect(ws, "A4", "쓰는 순서"); header_row(ws, 5, ["", "시트", "할 일"], 22, fill_c=GRAY)
    STEP = [("기본정보", "업종, 인원, 교육 횟수를 고릅니다. 1회 교육시간이 법정 기준에 맞춰 계산됩니다."), ("월별계획", "자동으로 들어간 주제를 사업장에 맞게 고치고 필요한 교육을 추가합니다. 교육 후에는 실시일과 인원을 적습니다."), ("교육계획서", "결재용 A4 한 장입니다. 법정 시간을 채웠는지 확인하고 인쇄합니다."),
            ("교육내용 반영표", "시행규칙 별표 5 교육내용 중 빠진 항목이 있는지 봅니다."), ("특별교육", "39개 대상 작업 중 해당하는 작업을 고르면 교육내용과 시간이 나옵니다."), ("직무교육 기한", "안전보건관리책임자, 안전·보건관리자의 신규·보수교육 기한을 확인합니다."),
            ("개인별 이수현황", "사람별 이수 시간을 적어 미이수자를 찾습니다."), ("실시현황", "월별 실시율과 이수율을 봅니다."), ("주제목록", "업종별 교육 주제 원본입니다. 고치면 월별계획에 반영됩니다."), ("법정기준", "별표 4 교육시간과 별표 5 특별교육 내용입니다.")]
    for i, (a, b) in enumerate(STEP):
        x = 6 + i; box(ws, f"A{x}", i + 1, f(10)); c = box(ws, f"B{x}", f'=HYPERLINK("#\'{a}\'!A1","{a}")', f(10, True, "0563C1")); box(ws, f"C{x}", b, f(9.5), LEFT); ws.row_dimensions[x].height = 30 if len(b) > 44 else 23
    x = 17; sect(ws, f"A{x}", "알아 둘 점")
    for i, t in enumerate(["법령에 정해진 계획서 서식은 없습니다. 교육 주제는 예시이니 위험성평가 결과에 맞게 고쳐 쓰세요.", "교육을 하지 않으면 과태료 대상입니다(법 제175조). 실시 후 교육일지와 서명부를 남기세요.", "근거: 산업안전보건법 제29조·제31조·제32조, 시행규칙 제26조·제27조·제29조, 별표 4·별표 5"]):
        ws.merge_cells(f"A{x + 1 + i}:C{x + 1 + i}"); c = ws[f"A{x + 1 + i}"]; c.value = "· " + t; c.font = f(9.5); c.alignment = LEFT; ws.row_dimensions[x + 1 + i].height = 30 if len(t) > 56 else 20
    for i, (t, u) in enumerate([("SafePlum 무료 도구", None), ("연간 교육계획 웹으로 작성", "tools/forms/edu-plan/"), ("월별 정기교육 자료 12편", "tools/edu-monthly/"), ("특별교육 자료 39종", "tools/edu-special/"), ("교육 일지·서명부 작성기", "tools/edu-log/"), ("양식·파일 자료실", "resources/files/")]):
        c = ws[f"E{5 + i}"]; c.value = t if not u else f'=HYPERLINK("https://safeplum.com/{u}","{t}")'; c.font = f(10, not u, "0563C1" if u else INK)
    ws.print_area = "A1:C20"; wb.active = 0
    # 회사 서식 톤: 검정 글자·검정 가는 선·회색 머리글. 결재·보고용 두 시트는 자동 칸 바탕색도 뺀다
    ln = Side(style="thin", color="000000"); bx = Border(left=ln, right=ln, top=ln, bottom=ln)
    for w in wb:
        for row in w.iter_rows():
            for c in row:
                if c.border.left.style: c.border = bx
                q = c.font
                if q.color is not None and q.color.rgb in ("00" + INK, "00" + NAVY): c.font = Font(name=q.name, size=q.size, bold=q.bold, italic=q.italic, color="000000")
                rgb = c.fill.start_color.rgb if c.fill.fill_type else ""
                if rgb == "00" + HEAD: c.fill = fill(GRAY)
                elif rgb == "00" + RULE and w.title in ("교육계획서", "교육내용 반영표"): c.fill = PatternFill()
    for w in (s3, s4, s5, s6, s7, s8): w["A1"].alignment = Alignment(horizontal="center", vertical="center")
    p = OUT / "SafePlum_edu_plan.xlsx"; wb.save(p); return p
