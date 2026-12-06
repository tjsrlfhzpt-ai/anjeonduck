"""건설업·서비스업 안전관리 서류 패키지 보강 (2026-12-06)
제조업 패키지(12/2 보강판)의 공통 개선 시트를 가져와 업종에 맞게 예시를 바꾼다.
사용: python3 pack_upgrade.py <lib 폴더>
"""
import sys, datetime as dt
from copy import copy
import openpyxl
from openpyxl.cell.cell import MergedCell
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation

LIB = sys.argv[1]
SRC = f"{LIB}/sp-safety-pack-manufacturing-2026.xlsx"
D = dt.datetime


def clone(src, wb, title, after=None):
    """src 시트를 wb 로 복사. 같은 이름이 있으면 그 자리를 대체, 없으면 after 시트 뒤에 넣는다."""
    if title in wb.sheetnames:
        idx = wb.sheetnames.index(title)
        wb.remove(wb[title])
    else:
        idx = wb.sheetnames.index(after) + 1
    ws = wb.create_sheet(title, idx)
    for row in src.iter_rows():
        for c in row:
            if isinstance(c, MergedCell):
                continue
            d = ws.cell(c.row, c.column, c.value)
            if c.has_style:
                d.font, d.fill, d.border = copy(c.font), copy(c.fill), copy(c.border)
                d.alignment, d.protection, d.number_format = copy(c.alignment), copy(c.protection), c.number_format
    for m in src.merged_cells.ranges:
        ws.merge_cells(str(m))
    for k, cd in src.column_dimensions.items():
        ws.column_dimensions[k].width = cd.width
        ws.column_dimensions[k].hidden = cd.hidden
    for k, rd in src.row_dimensions.items():
        if rd.height is not None:
            ws.row_dimensions[k].height = rd.height
        ws.row_dimensions[k].hidden = rd.hidden
    ws.freeze_panes = src.freeze_panes
    ws.sheet_view.showGridLines = src.sheet_view.showGridLines
    ws.sheet_view.zoomScale = src.sheet_view.zoomScale
    ws.sheet_properties.tabColor = copy(src.sheet_properties.tabColor) if src.sheet_properties.tabColor else None
    ws.sheet_properties.pageSetUpPr = copy(src.sheet_properties.pageSetUpPr)
    for a in ("orientation", "paperSize", "fitToWidth", "fitToHeight", "scale"):
        setattr(ws.page_setup, a, getattr(src.page_setup, a))
    for a in ("left", "right", "top", "bottom", "header", "footer"):
        setattr(ws.page_margins, a, getattr(src.page_margins, a))
    ws.print_options.horizontalCentered = src.print_options.horizontalCentered
    if src.print_area:
        ws.print_area = src.print_area.split("!")[-1] if isinstance(src.print_area, str) else src.print_area
    if src.print_title_rows:
        ws.print_title_rows = src.print_title_rows
    for dv in src.data_validations.dataValidation:
        n = DataValidation(type=dv.type, formula1=dv.formula1, formula2=dv.formula2, allow_blank=dv.allow_blank,
                           showErrorMessage=dv.showErrorMessage, showInputMessage=dv.showInputMessage,
                           errorTitle=dv.errorTitle, error=dv.error, promptTitle=dv.promptTitle, prompt=dv.prompt, operator=dv.operator)
        n.sqref = dv.sqref
        ws.add_data_validation(n)
    for rng in src.conditional_formatting:
        for rule in rng.rules:
            ws.conditional_formatting.add(str(rng.sqref), copy(rule))
    for b in src.row_breaks.brk:
        ws.row_breaks.append(copy(b))
    return ws


def set_dv_list(ws, old_start, new_list):
    for dv in ws.data_validations.dataValidation:
        if dv.formula1 and dv.formula1.startswith('"' + old_start):
            dv.formula1 = '"' + ",".join(new_list) + '"'
            assert len(dv.formula1) <= 255, dv.formula1


def holidays(wb, src):
    """제조업 기본정보 31~72행(회사 휴일)을 대상 기본정보 아래로 복사하고 HOLIDAYS 이름 정의."""
    s, t = src["기본정보"], wb["기본정보"]
    h0 = max(33, t.max_row + 2)
    off = h0 - 31
    for r in range(31, 73):
        for c in range(2, 5):
            sc = s.cell(r, c)
            d = t.cell(r + off, c, sc.value)
            if sc.has_style:
                d.font, d.fill, d.border = copy(sc.font), copy(sc.fill), copy(sc.border)
                d.alignment, d.number_format = copy(sc.alignment), sc.number_format
        if s.row_dimensions[r].height:
            t.row_dimensions[r + off].height = s.row_dimensions[r].height
    for m in s.merged_cells.ranges:
        if m.min_row >= 31:
            t.merge_cells(start_row=m.min_row + off, start_column=m.min_col, end_row=m.max_row + off, end_column=m.max_col)
    ref = f"기본정보!$B${33 + off}:$B${72 + off}"
    if "HOLIDAYS" in wb.defined_names:
        del wb.defined_names["HOLIDAYS"]
    wb.defined_names["HOLIDAYS"] = DefinedName("HOLIDAYS", attr_text=ref)
    return ref


def calendar_tasks(ws, tasks):
    assert len(tasks) == 24
    for i, (name, cyc, basis) in enumerate(tasks):
        r = 6 + 2 * i
        assert ws.cell(r, 1).value == i + 1, (r, ws.cell(r, 1).value)
        ws.cell(r, 2).value, ws.cell(r, 3).value, ws.cell(r, 4).value = name, cyc, basis


def risk_examples(ws, rows, proc):
    # 입력 칸만 비우고(수식 칸 A·J·K·O·P·T 는 그대로) 업종 예시를 넣는다
    inputs = "BCDEFGHILMNQRSU"
    for r in range(13, 43):
        for col in inputs:
            v = ws[f"{col}{r}"].value
            if not (isinstance(v, str) and v.startswith("=")):
                ws[f"{col}{r}"].value = None
    ws["L6"].value = proc
    for i, x in enumerate(rows):
        r = 13 + i
        (ws[f"B{r}"].value, ws[f"C{r}"].value, ws[f"D{r}"].value, ws[f"E{r}"].value, ws[f"F{r}"].value, ws[f"G{r}"].value,
         ws[f"H{r}"].value, ws[f"I{r}"].value, ws[f"L{r}"].value, ws[f"M{r}"].value, ws[f"N{r}"].value,
         ws[f"Q{r}"].value, ws[f"R{r}"].value, ws[f"S{r}"].value) = x


def toc(wb, src_toc, extra_labels):
    """목차를 시트 순서대로 다시 쓴다. 기존 항목 설명은 유지하고, 새 시트·바뀐 시트는 제조업 목차 문구를 쓴다."""
    t = wb["목차"]
    info = {}
    for ws in (t, src_toc):
        for r in range(5, ws.max_row + 1):
            v = ws.cell(r, 2).value
            if isinstance(v, str) and v.startswith('=HYPERLINK("#\''):
                name = v.split("'")[1]
                if ws is t and name in info:
                    continue
                if ws is src_toc and name not in extra_labels and name in info:
                    continue
                info[name] = [ws.cell(r, c).value for c in range(2, 6)]
    notes = [t.cell(r, 1).value for r in range(5, t.max_row + 1) if isinstance(t.cell(r, 1).value, str) and t.cell(r, 1).value.startswith("※")]
    style_row = [copy(t.cell(6, c)._style) for c in range(1, 6)]
    h6 = t.row_dimensions[6].height
    note_style = copy(t.cell(t.max_row, 1)._style)
    for m in list(t.merged_cells.ranges):
        if m.min_row >= 5:
            t.unmerge_cells(str(m))
    for r in range(5, t.max_row + 5):
        for c in range(1, 6):
            t.cell(r, c).value = None
    order = [s for s in wb.sheetnames if s not in ("시작하기", "목차", "목록")]
    r = 5
    for i, s in enumerate(order, 1):
        if s not in info:
            raise SystemExit(f"목차 정보 없음: {s}")
        vals = [i] + info[s]
        for c in range(1, 6):
            cell = t.cell(r, c, vals[c - 1])
            cell._style = copy(style_row[c - 1])
        if h6:
            t.row_dimensions[r].height = h6
        r += 1
    r += 1
    for n in notes:
        t.cell(r, 1, n)._style = copy(note_style)
        t.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
        r += 1
    t.print_area = f"A1:E{r - 1}"
    a3 = t["A3"].value
    import re
    t["A3"].value = re.sub(r"서식 \d+종", f"서식 {len(order) - 1}종", a3)
    return len(order) - 1


# ------------------------------------------------------------------ 업종별 내용
COMMON_TAIL = [
    ("관리감독자 업무수행 평가", "반기1회", "중처법 시행령 제4조제5호"),
    ("아차사고·근로자 제안 확인", "월1회", "중처법 시행령 제4조제7호"),
    ("비상대응 훈련", "반기1회", "중처법 시행령 제4조제8호"),
    ("협력업체 안전보건 평가 (도급 시)", "연1회", "중처법 시행령 제4조제9호"),
]
HEAD = [
    ("작업 전 안전점검회의(TBM)", "매일", "위험성평가 지침(상시평가)"),
]
CFG = {
    "construction": dict(
        tasks=HEAD + [
            ("작업장 순회점검 (도급 시)", "2일1회", "시행규칙 제80조"),
            ("안전보건협의체 회의 (도급 시)", "월1회", "시행규칙 제79조"),
            ("합동 안전보건점검 (도급 시)", "2개월1회", "시행규칙 제82조"),
            ("시정조치 이행 확인", "주1회", "자체"),
            ("소화기 점검", "월1회", "자체 점검"),
            ("위험성평가 정기평가", "연1회", "법 제36조"),
            ("근로자 정기 안전보건교육", "반기1회", "시행규칙 별표 4"),
            ("관리감독자 정기교육 (연 16h)", "연1회", "시행규칙 별표 4"),
            ("중처법 안전보건관리체계 점검", "반기1회", "중처법 시행령 제4조"),
            ("일일 안전일지", "매일(토 포함)", "자체"),
            ("기초안전보건교육 이수 확인", "매일(토 포함)", "법 제31조"),
            ("산안비 사용내역서 작성", "월1회", "고시 제2025-11호"),
            ("계절별 특별안전점검", "분기1회", "지침"),
            ("폭염·한파 작업 점검 (해당 시기)", "매일", "안전보건규칙"),
            ("작업 시작 전 점검 (건설장비·양중기)", "매일", "안전보건규칙 제35조"),
            ("노사협의체 정기회의 (공사금액 120억 이상)", "2개월1회", "시행령 제63조·제65조"),
            ("크레인·리프트 안전검사 기한 확인 (6개월마다)", "월1회", "시행규칙 제126조"),
            ("MSDS·경고표지 점검", "반기1회", "법 제114조"),
            ("일반·특수 건강진단 일정 확인", "연1회", "법 제129조·제130조"),
        ] + COMMON_TAIL,
        risk_proc="골조·토공 (거푸집·양중·굴착)",
        risk=[
            ("거푸집 동바리 설치", "작업특성", "작업발판 단부·개구부에서 떨어짐", "떨어짐", "안전보건규칙 제42조(추락의 방지)·제43조(개구부 등의 방호 조치)", "안전난간 일부 설치", 3, 4, "안전난간 전 구간 설치, 안전대 부착설비 설치", 1, 4, "관리감독자", D(2026, 11, 30), D(2026, 11, 20)),
            ("철골 양중", "기계적", "인양물이 흔들려 낙하", "물체에 맞음", "안전보건규칙 제146조(크레인 작업 시의 조치)·제14조(낙하물에 의한 위험의 방지)", "신호수 배치", 2, 4, "줄걸이 용구 작업 전 점검, 인양물 하부 출입통제", 1, 4, "관리감독자", D(2026, 11, 30), D(2026, 11, 22)),
            ("터파기 굴착", "작업환경", "굴착면 붕괴로 매몰", "무너짐", "안전보건규칙 제338조(굴착작업 사전조사 등)·제339조(굴착면의 붕괴 등에 의한 위험방지)", "굴착면 기울기 일부 확보", 2, 4, "흙막이 지보공 설치·계측, 우천 후 점검", 1, 4, "공사팀", D(2026, 12, 10), None),
            ("굴착기 운행", "기계적", "후진하던 굴착기와 작업자 충돌", "부딪힘", "안전보건규칙 제200조(접촉 방지)·제344조(굴착기계등의 유도)", "후방 경보장치 작동", 3, 4, "작업반경 출입통제, 유도자 배치", 1, 4, "장비 담당", D(2026, 12, 5), None),
            ("용접·절단", "화학적", "불티가 가연물에 튀어 화재", "화재", "안전보건규칙 제241조(화재위험작업 시의 준수사항)", "소화기 비치", 2, 3, "가연물 제거·방화포, 화재감시자 배치", 1, 3, "관리감독자", D(2026, 11, 28), D(2026, 11, 25)),
        ],
        acc_dept=("협력사", "직영"),
        near=[("타설 구간", "(예시) 동바리 위 작업자가 발판 끝에서 미끄러질 뻔함", "상", "발판 단부 안전난간 보강", "공사팀"),
              ("가설 통로", "(예시) 야간 통로 조명이 어두워 자재에 걸림", "중", "통로 조명 추가·자재 적치 구역 지정", "공사팀")],
        drill_list=["추락·매몰 구조", "화재·폭발", "붕괴(거푸집·흙막이)", "장비 충돌·전도", "밀폐공간 질식", "감전", "폭염 온열질환", "심정지(AED)", "지진 대피"],
        drill=("화재·폭발", "가설사무실·자재 야적장", "(예시) 사이렌 후 4분 내 집결", "용접 구역 소화기 위치 표지 없음 → 표지 부착"),
    ),
    "service": dict(
        tasks=HEAD + [
            ("작업장 순회점검 (도급 시)", "주1회", "시행규칙 제80조"),
            ("안전보건협의체 회의 (도급 시)", "월1회", "시행규칙 제79조"),
            ("합동 안전보건점검 (도급 시)", "분기1회", "시행규칙 제82조"),
            ("시정조치 이행 확인", "주1회", "자체"),
            ("소화기 점검", "월1회", "자체 점검"),
            ("위험성평가 정기평가", "연1회", "법 제36조"),
            ("근로자 정기 안전보건교육", "반기1회", "시행규칙 별표 4"),
            ("관리감독자 정기교육 (연 16h)", "연1회", "시행규칙 별표 4"),
            ("중처법 안전보건관리체계 점검", "반기1회", "중처법 시행령 제4조"),
            ("시설 안전점검", "월1회", "자체"),
            ("휴게시설 점검", "분기1회", "시행규칙 별표 21의2"),
            ("고객응대근로자 보호조치 점검", "분기1회", "법 제41조"),
            ("근골격계 유해요인조사 계획 확인", "연1회", "규칙 제657조"),
            ("폭염·한파 작업 점검 (해당 시기)", "매일", "안전보건규칙"),
            ("산업안전보건위원회 정기회의 (구성 대상)", "분기1회", "시행령 제37조"),
            ("MSDS·경고표지 점검 (세제·약품)", "반기1회", "법 제114조"),
            ("일반·특수 건강진단 일정 확인", "연1회", "법 제129조·제130조"),
            ("소방훈련 (소방안전관리대상물)", "연1회", "화재예방법 제37조"),
            ("작업 시작 전 점검 (지게차 등 해당 기계)", "매일", "안전보건규칙 제35조"),
        ] + COMMON_TAIL,
        risk_proc="매장·주방·물류 운영",
        risk=[
            ("주방 조리·세척", "작업환경", "젖은 바닥에서 미끄러짐", "넘어짐", "안전보건규칙 제3조(전도의 방지)", "미끄럼 주의 표지", 3, 3, "미끄럼 방지 매트·배수 정비, 안전화 지급", 1, 3, "점장", D(2026, 11, 30), D(2026, 11, 24)),
            ("상품 입고·진열", "작업특성", "선반 상단 박스가 떨어짐", "물체에 맞음", "안전보건규칙 제14조(낙하물에 의한 위험의 방지)", "무거운 상품 하단 적재 안내", 2, 3, "상단 적재 높이 제한, 낙하 방지 턱 설치", 1, 3, "물류팀", D(2026, 12, 10), None),
            ("중량물 운반", "작업특성", "박스 반복 운반으로 허리 부담", "불균형 및 무리한 동작", "안전보건규칙 제663조(중량물의 제한)·제657조(유해요인 조사)", "2인 1조 권장", 3, 2, "대차·리프트 사용, 운반 중량 표시", 1, 2, "물류팀", D(2026, 12, 15), None),
            ("고객 응대", "작업특성", "고객 폭언으로 인한 정신적 건강장해", "폭력·폭언 등", "법 제41조(고객의 폭언 등으로 인한 건강장해 예방조치 등)", "응대 매뉴얼 비치", 3, 2, "폭언 시 응대 중단 권한·휴식 보장, 상담 연계", 1, 2, "점장", D(2026, 11, 30), D(2026, 11, 28)),
            ("청소 (세제 사용)", "화학적", "세제를 섞어 유해가스 흡입", "화학물질 누출·접촉", "법 제114조(물질안전보건자료의 게시 및 교육)", "세제 보관함 분리", 2, 3, "혼합 금지 표지, MSDS 교육·보호장갑 지급", 1, 3, "시설팀", D(2026, 12, 5), None),
        ],
        acc_dept=("매장", "주방"),
        near=[("주방", "(예시) 세척실 바닥 물기에 미끄러질 뻔함", "상", "배수구 정비·미끄럼 방지 매트", "시설팀"),
              ("창고", "(예시) 상단 선반 박스가 흔들려 떨어질 뻔함", "중", "적재 높이 제한 표시", "물류팀")],
        drill_list=["화재 대피", "고객 폭력·난동", "가스 누출", "정전·승강기 갇힘", "심정지(AED)", "폭염 온열질환", "지진 대피", "식품 화상", "기타"],
        drill=("화재 대피", "매장 전체", "(예시) 안내방송 후 고객 대피 유도 5분", "비상구 앞 적치물 → 적치 금지 표시"),
    ),
}


def run(kind):
    src = openpyxl.load_workbook(SRC)
    path = f"{LIB}/sp-safety-pack-{kind}-2026.xlsx"
    wb = openpyxl.load_workbook(path)
    cfg = CFG[kind]
    hol = holidays(wb, src)
    for name in ("위험성평가", "산재관리", "직무캘린더"):
        clone(src[name], wb, name)
    clone(src["비상대응훈련"], wb, "비상대응훈련", after="조직·비상연락망")
    clone(src["관리감독자평가"], wb, "관리감독자평가", after="선임지정서")
    clone(src["아차사고·제안"], wb, "아차사고·제안", after="위험성평가회의")
    clone(src["협력업체평가"], wb, "협력업체평가", after="협의체회의록")
    calendar_tasks(wb["직무캘린더"], cfg["tasks"])
    risk_examples(wb["위험성평가"], cfg["risk"], cfg["risk_proc"])
    sj = wb["산재관리"]
    sj["D9"].value, sj["D10"].value = cfg["acc_dept"]
    nm = wb["아차사고·제안"]
    for i, (place, what, lvl, fix, who) in enumerate(cfg["near"]):
        r = 9 + i
        nm[f"E{r}"].value, nm[f"F{r}"].value, nm[f"G{r}"].value, nm[f"H{r}"].value, nm[f"I{r}"].value = place, what, lvl, fix, who
    dr = wb["비상대응훈련"]
    set_dv_list(dr, "기계 끼임", cfg["drill_list"])
    dr["C9"].value, dr["E9"].value, dr["I9"].value, dr["J9"].value = cfg["drill"]
    labels = {"위험성평가", "산재관리", "직무캘린더", "비상대응훈련", "관리감독자평가", "아차사고·제안", "협력업체평가"}
    n = toc(wb, src["목차"], labels)
    # 시작하기: 공통 줄은 제조업 판과 같게(새 공통 서식 포함)
    st, ss = wb["시작하기"], src["시작하기"]
    common = next(ss.cell(r, 2).value for r in range(1, ss.max_row + 1) if str(ss.cell(r, 2).value).startswith("· 공통"))
    for r in range(1, st.max_row + 1):
        if str(st.cell(r, 2).value).startswith("· 공통"):
            st.cell(r, 2).value = common
    wb.save(path)
    print(kind, "서식", n, "종 · 휴일", hol, "· 시트", len(wb.sheetnames))


for k in ("construction", "service"):
    run(k)
