"""2027 연간 안전보건계획 패키지(엑셀) 생성 스크립트 (2026-12-07)

근거 데이터: data/schedule.json(법정 주기업무, 법령 원문 대조본), data/edu_hours.json(시행규칙 별표 4)
법령 원문: data/lawtext — 산안법 제14조, 시행령 제13조·제37조, 시행규칙 제29·37·190·197조, 중처법 시행령 제4조
사용: python3 scripts/make_annual_plan_2027.py [출력 경로]
매크로 없음, 수식만. 예시 값은 모두 가상의 정보.
"""
import json
import sys

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.page import PageMargins

OUT = sys.argv[1] if len(sys.argv) > 1 else "assets/files/lib/sp-annual-plan-2027.xlsx"
FONT = "맑은 고딕"
YEAR = 2027

THIN = Side(style="thin", color="808080")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
HEAD = PatternFill("solid", fgColor="EDEDED")
SEC = PatternFill("solid", fgColor="F5F5F5")
PANEL_FILL = PatternFill("solid", fgColor="F2F2F2")
INPUT = PatternFill("solid", fgColor="FFFFFF")
LATE = PatternFill("solid", fgColor="F8D7D7")

SCHED = {t["key"]: t for t in json.load(open("data/schedule.json", encoding="utf-8"))["tasks"]}
EDU = json.load(open("data/edu_hours.json", encoding="utf-8"))


def f(size=10, bold=False, color="000000", underline=None):
    return Font(name=FONT, size=size, bold=bold, color=color, underline=underline)


def al(h="left", v="center", wrap=True):
    return Alignment(horizontal=h, vertical=v, wrap_text=wrap)


def put(ws, ref, value, font=None, align=None, fill=None, border=None, fmt=None):
    c = ws[ref]
    c.value = value
    c.font = font or f()
    c.alignment = align or al()
    if fill is not None:
        c.fill = fill
    if border is not None:
        c.border = border
    if fmt:
        c.number_format = fmt
    return c


def box(ws, rng, fill=None):
    for row in ws[rng]:
        for c in row:
            c.border = BOX
            if fill is not None:
                c.fill = fill


def merge(ws, rng, value=None, **kw):
    ws.merge_cells(rng)
    box(ws, rng, kw.pop("fill", None))
    put(ws, rng.split(":")[0], value, **kw)


def widths(ws, spec):
    for col, w in spec.items():
        ws.column_dimensions[col].width = w


def page(ws, area, landscape=False, fit_h=0):
    ws.print_area = area
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.orientation = "landscape" if landscape else "portrait"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = fit_h
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_margins = PageMargins(left=0.45, right=0.45, top=0.55, bottom=0.55, header=0.3, footer=0.3)
    ws.print_options.horizontalCentered = True
    ws.sheet_view.showGridLines = False


def title(ws, rng, text, sub=None):
    ws.merge_cells(rng)
    put(ws, rng.split(":")[0], text, f(15, True), al("center", wrap=False))
    ws.row_dimensions[1].height = 28
    if sub:
        a, b = rng.split(":")
        r2 = f"{a[0]}2:{b[0]}2"
        ws.merge_cells(r2)
        put(ws, f"{a[0]}2", sub, f(9, color="404040"), al("center", wrap=False))


def dv_list(ws, items, rng, allow_blank=True):
    dv = DataValidation(type="list", formula1='"' + ",".join(items) + '"', allow_blank=allow_blank)
    ws.add_data_validation(dv)
    dv.add(rng)


PANEL = [
    ("SafePlum 무료 도구", None, "title"),
    ("·  위험성평가 작성기 (정석 양식 출력)", "https://safeplum.com/tools/risk/", "link"),
    ("·  안전보건교육 일지 작성기", "https://safeplum.com/tools/edu-log/", "link"),
    ("·  안전·보건관리자 업무일지", "https://safeplum.com/tools/forms/log-safety/", "link"),
    ("·  TBM(작업 전 안전점검회의) 일지", "https://safeplum.com/tools/tbm/", "link"),
    ("·  양식·파일 자료실 (엑셀·한글·PPT)", "https://safeplum.com/resources/files/", "link"),
    (None, None, "gap"),
    ("▶  safeplum.com 방문하기", "https://safeplum.com", "big"),
    ("▶  네이버 블로그 · 안전보건 정보", "https://blog.naver.com/safeplum", "link2"),
    ("네이버에서 '세이프플럼' 검색", None, "note"),
]


def add_panel(ws, col, row0):
    ws.column_dimensions[col].width = 44
    put(ws, f"{col}{row0}", "SafePlum", f(18, True, "1F1F1F"), al(wrap=False))
    put(ws, f"{col}{row0+1}", '=HYPERLINK("https://safeplum.com","쉽고 빠르게 안전 · 보건 무료 서류작성  —  safeplum.com")',
        f(9, color="0563C1", underline="single"), al(wrap=False))
    r = row0 + 3
    for text, url, kind in PANEL:
        if kind == "gap":
            r += 1
            continue
        if kind == "title":
            put(ws, f"{col}{r}", text, f(10, True), al(wrap=False), fill=HEAD)
        elif kind == "note":
            put(ws, f"{col}{r}", text, f(9, color="595959"), al(wrap=False))
        else:
            put(ws, f"{col}{r}", f'=HYPERLINK("{url}","{text}")', f(10 if kind == "big" else 9, kind == "big", "0563C1", "single"),
                al(wrap=False), fill=PANEL_FILL if kind in ("link", "big") else None)
        r += 1
    put(ws, f"{col}{r+1}", "※ 이 안내는 인쇄되지 않습니다.", f(8, color="8C8C8C"), al(wrap=False))


B = "'① 기본정보'"
CAL = "'③ 주기업무 캘린더'"

# 기본정보 '해당 여부' 질문 (키, 질문, 기본값 수식 또는 값, 영향)
QUESTIONS = [
    ("sapa", "중대재해처벌법 적용 사업장이다(상시근로자 5명 이상)", '=IF(C7>=5,"예","아니오")', "반기 이행점검·목표·예산"),
    ("osh", "산업안전보건위원회 구성 대상이다(시행령 별표 9 — 업종별 50명 또는 100명 이상)", '=IF(C7>=100,"예","아니오")', "위원회 분기 정기회의"),
    ("board", "이사회 보고 대상 회사다(시행령 제13조 — 상시 500명 이상 또는 토목건축 시공능력 1천위 이내)", '=IF(C7>=500,"예","아니오")', "⑦ 계획서 이사회 보고·승인"),
    ("sub", "같은 장소에서 협력업체(관계수급인)가 작업한다(도급)", "예", "협의체·순회점검·합동점검"),
    ("prestart", "지게차·크레인·컨베이어 등 작업시작 전 점검 대상 작업이 있다(안전보건규칙 별표 3)", "예", "작업시작 전 점검"),
    ("confined", "밀폐공간 작업이 있다", "아니오", "밀폐공간 긴급구조훈련"),
    ("env", "작업환경측정 대상 유해인자에 노출되는 작업이 있다", "예", "작업환경측정"),
    ("special", "특수건강진단 대상 유해인자 노출 근로자가 있다", "예", "특수건강진단"),
    ("insp", "안전검사 대상 기계(크레인·리프트·압력용기·국소배기장치 등)가 있다", "예", "안전검사"),
    ("msd", "근골격계부담작업이 있다", "예", "유해요인조사(3년)"),
    ("cost", "건설공사 도급인이다(공사금액 4천만원 이상)", '=IF(C6="건설업","예","아니오")', "산업안전보건관리비 사용명세서"),
    ("lm", "건설공사 노사협의체를 구성했다(공사금액 120억원 이상)", "아니오", "노사협의체 정기회의"),
    ("fire", "소방안전관리대상물이다", "예", "소방훈련·소방시설 자체점검"),
    ("chem", "MSDS 대상 화학물질을 취급한다", "예", "MSDS 게시·교육"),
]
QROW = {k: 14 + i for i, (k, *_r) in enumerate(QUESTIONS)}


def yes(key):
    return f"{B}!$D${QROW[key]}=\"예\""


# 캘린더 행: (키 또는 None, 업무명, 주기 표시, 간격(0=상시, 개월), 기준 월, 해당 조건 수식(None=항상), 근거, 구분, 비고)
def S(key):
    return SCHED[key]


ROWS = [
    ("tbm", None, "매일(작업 전)", 0, None, None, None, None, ""),
    ("prestart", None, "작업하는 날마다", 0, None, yes("prestart"), None, None, ""),
    ("patrol", "도급 작업장 순회점검",
     f'=IF(OR({B}!$C$6="건설업",{B}!$C$6="제조업"),"2일에 1회 이상","1주에 1회 이상")', 0, None, yes("sub"),
     "산업안전보건법 제64조제1항제2호 · 시행규칙 제80조제1항", "법정 주기", "건설업·제조업 등은 2일에 1회, 그 밖의 업종은 1주에 1회"),
    ("council", None, "매월 1회 이상", 1, 1, yes("sub"), None, None, ""),
    ("safetycost", None, "매월", 1, 1, yes("cost"), None, None, ""),
    ("msds", None, "매월(사내)", 1, 1, yes("chem"), None, None, ""),
    ("ppe", None, "매월(사내)", 1, 1, None, None, None, ""),
    ("osh", None, "분기마다", 3, 3, yes("osh"), None, None, "회의록: 일시·장소, 출석위원, 심의·의결 사항(시행령 제37조제4항)"),
    ("joint", "도급사업 합동 안전·보건점검",
     f'=IF({B}!$C$6="건설업","2개월에 1회 이상","분기에 1회 이상")', f'=IF({B}!$C$6="건설업",2,3)', 2, yes("sub"),
     "산업안전보건법 제64조제2항 · 시행규칙 제82조제2항", "법정 주기", "건설업·선박 및 보트 건조업 2개월, 그 밖의 업종 분기"),
    ("lmcouncil", None, "2개월마다", 2, 2, yes("lm"), None, None, ""),
    ("stat", None, "분기(사내)", 3, 3, None, None, None, ""),
    ("edu_half", None, "매반기", 6, 6, None, None, None, "월별 계획·시간 판정은 ④ 교육계획"),
    ("sapa_half", "[중처법] 반기 이행점검 — 위험요인 개선·책임자 평가·의견청취·매뉴얼·도급·법령 의무·교육",
     "반기 1회 이상", 6, 6, yes("sapa"),
     "중대재해처벌법 시행령 제4조제3·5·7·8·9호, 제5조제2항", "법정 주기", "7개 항목을 한 번에 점검·보고하면 편함"),
    ("env", None, "반기 1회 이상", 6, 5, yes("env"), None, None, "결과에 따라 3개월마다 또는 연 1회(시행규칙 제190조)"),
    ("drill", None, "반기(권장)", 6, 5, yes("sapa"), None, None, "매뉴얼 이행 점검과 함께"),
    ("drill_confined", None, "6개월에 1회 이상", 6, 4, yes("confined"), None, None, ""),
    ("regcheck", "안전보건관리규정·사내 기준 법령 개정 반영 검토", "1·7월(권장)", 6, 1, None,
     "산업안전보건법 제25조·제26조", "권장 운영", "법령 시행일이 몰리는 1월·7월에 맞춤"),
    ("goal", None, "매년 1회", 12, 1, yes("sapa"), None, None, "② 경영방침·목표"),
    ("budget", None, "매년 1회", 12, 1, yes("sapa"), None, None, "⑤ 예산"),
    ("board", None, "매년", 12, 1, yes("board"), None, None, "⑦ 계획서"),
    ("plan", None, "매년 1회", 12, 1, None, None, None, ""),
    ("eduplan", None, "매년 1회", 12, 1, None, None, None, "④ 교육계획"),
    ("risk", None, "매년 1회 이상", 12, 3, None, None, None, "최초평가 다음 연도부터 매년"),
    ("heat", None, "매년(여름 전)", 12, 5, None, None, None, ""),
    ("health", None, "매년(사무직 2년)", 12, 9, None, None, None, "사무직 2년에 1회, 그 밖의 근로자 1년에 1회"),
    ("special_health", None, "유해인자별 주기", 12, 9, yes("special"), None, None, "주기는 시행규칙 별표 23 확인"),
    ("drill_fire", None, "연 1회 이상", 12, 11, yes("fire"), None, None, "횟수·보고는 관할 소방서 확인"),
    ("fire", None, "대상물별(확인)", 12, None, yes("fire"), None, None, "작동·종합점검 시기는 소방안전관리자 확인 후 기준 월 입력"),
    ("cold", None, "매년(겨울 전)", 12, 11, None, None, None, ""),
    ("edu_sup", None, "연간 16시간 이상", 12, 12, None, None, None, "연간 누적 — ④ 교육계획에서 판정"),
    ("safety_insp", None, "2년마다(기계별)", 24, None, yes("insp"), None, None, "직전 검사일 입력 → 2027년 도래 월 표시"),
    ("duty_edu", None, "보수교육 2년마다", 24, None, None, None, None, "신규교육 이수일 입력 → 2년 되는 달(전후 6개월)"),
    ("msd", None, "3년마다", 36, None, yes("msd"), None, None, "직전 조사일 입력 → 2027년 도래 월 표시"),
    ("next", f"{YEAR+1}년 연간 안전보건계획 수립(이 파일 다음 연도판)", "매년 12월(권장)", 12, 12, None,
     "중대재해처벌법 시행령 제4조제1·4호 · 산업안전보건법 제15조", "권장 운영", ""),
]

STATUS = {"verified": "법정 주기", "practice": "권장 운영", "check": "확인 필요"}
LAST_DATES = {"safety_insp": "2025-05-20", "duty_edu": "2025-03-14", "msd": "2024-09-10"}


def build():
    wb = Workbook()
    s0 = wb.active
    s0.title = "시작하기"
    s1 = wb.create_sheet("① 기본정보")
    s2 = wb.create_sheet("② 경영방침·목표")
    s3 = wb.create_sheet("③ 주기업무 캘린더")
    s4 = wb.create_sheet("④ 교육계획")
    s5 = wb.create_sheet("⑤ 예산")
    s6 = wb.create_sheet("⑥ 이행현황")
    s7 = wb.create_sheet("⑦ 안전보건계획서")

    # ================= ① 기본정보 =================
    ws = s1
    widths(ws, {"A": 3, "B": 52, "C": 22, "D": 12, "E": 30, "F": 2})
    title(ws, "A1:E1", "기본정보 — 여기만 채우면 나머지 시트에 반영됩니다", "회색 칸은 자동, 흰 칸은 입력. 예시 값은 모두 가상의 정보입니다.")
    put(ws, "B4", "1. 사업장", f(11, True), al(wrap=False))
    info = [
        (5, "회사(사업장)명", "○○정밀(주) — 예시"),
        (6, "업종", "제조업"),
        (7, "상시근로자 수(명)", 120),
        (8, "계획 연도", YEAR),
        (9, "대표이사(경영책임자)", "홍길동 — 예시"),
        (10, "작성자(직책)", "안전관리자"),
        (11, "작성일", None),
    ]
    for r, label, val in info:
        put(ws, f"B{r}", label, f(10, True), al(), HEAD, BOX)
        merge(ws, f"C{r}:D{r}", val, font=f(10), align=al("center"))
    ws["C7"].number_format = '#,##0"명"'
    ws["C8"].number_format = '0"년"'
    ws["C11"].value = "=DATE(C8-1,12,15)"
    ws["C11"].number_format = "yyyy-mm-dd"
    dv_list(ws, ["제조업", "건설업", "서비스업", "기타"], "C6")
    dv = DataValidation(type="whole", operator="between", formula1="2025", formula2="2100", allow_blank=False,
                        showErrorMessage=True, error="연도를 숫자로 적으세요(예: 2027)")
    ws.add_data_validation(dv)
    dv.add("C8")
    put(ws, "E6", "건설업이면 합동점검 2개월, 순회점검 2일 주기로 바뀝니다", f(8, color="595959"), al())
    put(ws, "E7", "5·100·500명 기준으로 아래 답이 자동으로 채워집니다(직접 바꿔도 됨)", f(8, color="595959"), al())

    put(ws, "B13", "2. 해당 여부 — '예/아니오'로 고르면 캘린더에 반영", f(11, True), al(wrap=False))
    put(ws, "D13", "답", f(9, True), al("center"), HEAD, BOX)
    put(ws, "E13", "반영되는 업무", f(9, True), al("center"), HEAD, BOX)
    ws.merge_cells("B13:C13")
    for k, q, default, eff in QUESTIONS:
        r = QROW[k]
        merge(ws, f"B{r}:C{r}", q, font=f(9), align=al())
        put(ws, f"D{r}", default, f(10, True), al("center"), border=BOX)
        put(ws, f"E{r}", eff, f(8, color="404040"), al(), border=BOX)
        ws.row_dimensions[r].height = 28
    last_q = 13 + len(QUESTIONS)
    dv_list(ws, ["예", "아니오"], f"D14:D{last_q}")
    put(ws, f"B{last_q+2}", "※ 산업안전보건위원회 구성 대상은 업종에 따라 50명 이상인 경우도 있습니다(시행령 별표 9). 자동 답은 100명 기준이니 업종을 확인하세요.",
        f(8, color="595959"), al())
    ws.merge_cells(f"B{last_q+2}:E{last_q+2}")
    ws.row_dimensions[last_q + 2].height = 26
    page(ws, f"A1:E{last_q+2}")
    add_panel(ws, "G", 3)

    # ================= ② 경영방침·목표 =================
    ws = s2
    widths(ws, {"A": 4.5, "B": 22, "C": 34, "D": 18, "E": 12, "F": 12, "G": 12})
    title(ws, "A1:G1", None, "중대재해처벌법 시행령 제4조제1호 — 안전·보건에 관한 목표와 경영방침 설정")
    ws["A1"].value = f'={B}!C8&"년 안전보건 경영방침 및 목표"'
    put(ws, "A4", "1. 안전보건 경영방침", f(11, True), al(wrap=False))
    policy = ("우리 회사는 사람의 생명과 안전을 어떤 가치보다 우선합니다.\n"
              "1. 모든 작업은 위험성평가로 위험을 먼저 찾고, 줄인 뒤에 시작합니다.\n"
              "2. 근로자는 위험을 발견하면 누구나 작업을 멈추고 알릴 수 있으며, 회사는 이를 보호합니다.\n"
              "3. 안전보건에 필요한 인력·예산·시설을 우선 배정하고, 협력업체 근로자도 같은 기준으로 보호합니다.\n"
              "4. 법령과 사내 기준을 지키고, 반기마다 이행 상태를 점검해 개선합니다.")
    merge(ws, "A5:G9", policy, font=f(10), align=al(v="top"))
    for r in range(5, 10):
        ws.row_dimensions[r].height = 22
    put(ws, "A10", '="※ 예시 문안입니다. 회사 상황에 맞게 고쳐 쓰고, 대표이사 서명 후 게시하세요.  — "&'
        f'{B}!C5', f(8, color="595959"), al(wrap=False))

    put(ws, "A12", "2. 안전보건 목표와 추진계획", f(11, True), al(wrap=False))
    heads = ["No", "목표", "세부 추진 내용", "성과지표", "목표값", "담당", "점검 시기"]
    for col, h in zip("ABCDEFG", heads):
        put(ws, f"{col}13", h, f(9, True), al("center"), HEAD, BOX)
    goals = [
        ("중대재해 예방", "고위험 작업(끼임·추락·중량물) 위험성평가 재검토, 감소대책 이행", "중대재해 건수", "0건", "안전관리자", "반기"),
        ("위험성평가 개선 이행", "감소대책 담당·기한 지정, 개선 전·후 사진 관리", "감소대책 이행률", "100%", "관리감독자", "분기"),
        ("근로자 참여 확대", "아차사고·위험 제보 접수, 처리 결과 회신", "제보 건수", "월 5건 이상", "각 부서장", "분기"),
        ("법정 교육 이행", "정기교육·관리감독자 교육 계획대로 실시(④ 교육계획)", "법정시간 충족률", "100%", "안전관리자", "반기"),
        ("협력업체 안전관리", "협의체 매월, 합동점검, 수급인 평가", "협의체 개최", "12회", "안전관리자", "월"),
        ("건강장해 예방", "건강진단·작업환경측정 결과 사후관리, 폭염·한파 대비", "사후관리 완료율", "100%", "보건관리자", "반기"),
    ]
    for i, g in enumerate(goals):
        r = 14 + i
        put(ws, f"A{r}", i + 1, f(10), al("center"), border=BOX)
        for col, v in zip("BCDEFG", g):
            put(ws, f"{col}{r}", v, f(9), al("center" if col in "EFG" else "left"), border=BOX)
        ws.row_dimensions[r].height = 34
    for r in range(20, 23):
        put(ws, f"A{r}", r - 13, f(10), al("center"), border=BOX)
        for col in "BCDEFG":
            put(ws, f"{col}{r}", None, f(9), al(), border=BOX)
        ws.row_dimensions[r].height = 30
    put(ws, "A24", "3. 확인", f(11, True), al(wrap=False))
    merge(ws, "A25:B25", "수립일", font=f(9, True), align=al("center"), fill=HEAD)
    merge(ws, "C25:D25", f"={B}!C11", font=f(10), align=al("center"), fmt="yyyy-mm-dd")
    put(ws, "E25", "대표이사", f(9, True), al("center"), HEAD, BOX)
    merge(ws, "F25:G25", f'={B}!C9&"   (서명)"', font=f(10), align=al("center"))
    ws.row_dimensions[25].height = 30
    page(ws, "A1:G25")

    # ================= ③ 주기업무 캘린더 =================
    ws = s3
    widths(ws, {"A": 4, "B": 34, "C": 15, "D": 7.5, "E": 6, "F": 5, "G": 10.5, "T": 5.5, "U": 32, "V": 9.5, "W": 34})
    for i in range(12):
        ws.column_dimensions[chr(ord("H") + i)].width = 4.3
    ws.merge_cells("A1:V1")
    put(ws, "A1", f'={B}!C8&"년 안전보건 법정 주기업무 캘린더 — "&{B}!C5', f(15, True), al("center", wrap=False))
    ws.row_dimensions[1].height = 28
    ws.merge_cells("A2:V2")
    put(ws, "A2", "● 실시할 달   ○ 상시(매일·작업할 때·순회)   해당은 ① 기본정보 답으로 자동 — 직접 '해당/해당없음'으로 바꿔도 됩니다. 기준 월을 바꾸면 달이 다시 계산됩니다.",
        f(9, color="404040"), al("center", wrap=False))
    heads = ["No", "업무", "주기", "해당", "기준 월", "간격(월)", "직전 실시일"] + [f"{m}월" for m in range(1, 13)] + ["횟수", "근거", "구분"]
    for i, h in enumerate(heads):
        col = chr(ord("A") + i)
        put(ws, f"{col}4", h, f(9, True), al("center"), HEAD, BOX)
    put(ws, "W4", "비고 (인쇄 안 됨)", f(9, True, "595959"), al("center"), SEC)
    ws.row_dimensions[4].height = 30
    r = 5
    for key, name, freq, gap, base, cond, basis, klass, memo in ROWS:
        src = SCHED.get(key)
        name = name or src["title"]
        basis = basis or src["basis"]
        klass = klass or STATUS[src["status"]]
        put(ws, f"A{r}", r - 4, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", name, f(9, True if klass == "법정 주기" else False), al(), border=BOX)
        put(ws, f"C{r}", freq, f(8), al("center"), border=BOX)
        put(ws, f"D{r}", f'=IF({cond},"해당","해당없음")' if cond else "해당", f(9), al("center"), border=BOX)
        put(ws, f"E{r}", base, f(9), al("center"), border=BOX, fmt='0"월"')
        put(ws, f"F{r}", gap, f(8, color="595959"), al("center"), border=BOX)
        last = LAST_DATES.get(key)
        put(ws, f"G{r}", None if gap not in (24, 36) else None, f(8), al("center"), border=BOX, fmt="yyyy-mm-dd")
        if last:
            y, mth, d = map(int, last.split("-"))
            ws[f"G{r}"].value = f"=DATE({y},{mth},{d})"
        if gap in (24, 36):
            ws[f"E{r}"].value = None
            ws[f"E{r}"].fill = SEC
        for m in range(1, 13):
            col = chr(ord("H") + m - 1)
            due = f"EDATE($G{r},$F{r})"
            fm = (f'=IF($D{r}<>"해당","",IF($F{r}=0,"○",IF($F{r}>12,IF($G{r}="","",'
                  f'IF(AND(YEAR({due})={B}!$C$8,MONTH({due})={m}),"●","")),'
                  f'IF($E{r}="","",IF(MOD({m}-$E{r},$F{r})=0,"●","")))))')
            put(ws, f"{col}{r}", fm, f(10, True), al("center"), border=BOX)
        put(ws, f"T{r}", f'=IF(D{r}<>"해당","",IF(F{r}=0,"상시",IF(AND(F{r}<=12,E{r}=""),"월 입력",IF(AND(F{r}>12,G{r}=""),"날짜 입력",COUNTIF(H{r}:S{r},"●")))))', f(9), al("center"), border=BOX)
        put(ws, f"U{r}", basis, f(7.5), al(), border=BOX)
        put(ws, f"V{r}", klass, f(8), al("center"), border=BOX)
        put(ws, f"W{r}", memo or None, f(8, color="595959"), al())
        ws.row_dimensions[r].height = 30
        r += 1
    last_row = r - 1
    put(ws, f"A{last_row+2}", '="해당 업무 "&COUNTIF(D5:D' + str(last_row) + ',"해당")&"건 · 연간 실시(●) "&COUNTIF(H5:S' + str(last_row) + ',"●")&"회 — 실시 결과는 ⑥ 이행현황에 기록"',
        f(9, True), al(wrap=False))
    put(ws, f"A{last_row+3}", "※ 근거는 2026. 12. 기준 법령 원문(국가법령정보센터)입니다. '확인 필요'는 대상물 등급·기계 종류에 따라 주기가 달라 담당자 확인이 필요한 항목입니다. 직전 실시일·기준 월은 예시입니다.",
        f(8, color="595959"), al(wrap=False))
    dv_list(ws, ["해당", "해당없음"], f"D5:D{last_row}")
    dv = DataValidation(type="whole", operator="between", formula1="1", formula2="12", allow_blank=True,
                        showErrorMessage=True, error="1~12 사이 숫자로 적으세요")
    ws.add_data_validation(dv)
    dv.add(f"E5:E{last_row}")
    ws.conditional_formatting.add(f"A5:V{last_row}", FormulaRule(formula=[f'$D5="해당없음"'], font=Font(color="A6A6A6")))
    ws.freeze_panes = "C5"
    page(ws, f"A1:V{last_row+3}", landscape=True, fit_h=0)
    ws.print_title_rows = "4:4"
    CAL_LAST = last_row

    # ================= ④ 교육계획 =================
    ws = s4
    widths(ws, {"A": 4, "B": 30, "C": 9})
    for i in range(12):
        ws.column_dimensions[chr(ord("D") + i)].width = 5
    widths(ws, {"P": 8, "Q": 8, "R": 9, "S": 22})
    ws.merge_cells("A1:S1")
    put(ws, "A1", f'={B}!C8&"년 안전보건교육 계획 — 법정시간 자동 판정"', f(15, True), al("center", wrap=False))
    ws.row_dimensions[1].height = 28
    ws.merge_cells("A2:S2")
    put(ws, "A2", "산업안전보건법 제29조 · 시행규칙 별표 4(" + EDU["source"].split("<")[-1].rstrip(">") + ") — 월별 칸에 계획 시간을 적으면 반기·연간 합계와 충족 여부가 계산됩니다",
        f(9, color="404040"), al("center", wrap=False))
    heads = ["No", "교육 구분", "대상 인원"] + [f"{m}월" for m in range(1, 13)] + ["상반기", "하반기", "연간", "판정"]
    for i, h in enumerate(heads):
        put(ws, f"{chr(ord('A')+i)}4", h, f(9, True), al("center"), HEAD, BOX)
    ws.row_dimensions[4].height = 26
    edu_rows = [
        ("근로자 정기교육 — 사무직", 18, 6, "half", [1] * 12),
        ("근로자 정기교육 — 판매업무 직접 종사", 0, 6, "half", [None] * 12),
        ("근로자 정기교육 — 그 밖의 근로자(현장·생산)", 92, 12, "half", [2] * 12),
        ("관리감독자 정기교육", 10, 16, "year", [None, None, 4, None, None, 4, None, None, 4, None, None, 4]),
    ]
    for i, (name, n, req, kind, plan) in enumerate(edu_rows):
        r = 5 + i
        put(ws, f"A{r}", i + 1, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", name, f(9, True), al(), border=BOX)
        put(ws, f"C{r}", n, f(9), al("center"), border=BOX, fmt='#,##0"명"')
        for m in range(12):
            put(ws, f"{chr(ord('D')+m)}{r}", plan[m], f(9), al("center"), border=BOX, fmt='0.#')
        put(ws, f"P{r}", f"=SUM(D{r}:I{r})", f(9, True), al("center"), border=BOX, fmt='0.#"h"')
        put(ws, f"Q{r}", f"=SUM(J{r}:O{r})", f(9, True), al("center"), border=BOX, fmt='0.#"h"')
        put(ws, f"R{r}", f"=P{r}+Q{r}", f(9, True), al("center"), border=BOX, fmt='0.#"h"')
        if kind == "half":
            fm = (f'=IF(C{r}=0,"대상 없음",IF(AND(P{r}>={req},Q{r}>={req}),"충족(반기 {req}h)",'
                  f'"부족: "&IF(P{r}<{req},"상반기 "&({req}-P{r})&"h ","")&IF(Q{r}<{req},"하반기 "&({req}-Q{r})&"h","")))')
        else:
            fm = f'=IF(C{r}=0,"대상 없음",IF(R{r}>={req},"충족(연 {req}h)","부족: "&({req}-R{r})&"h"))'
        put(ws, f"S{r}", fm, f(9, True), al("center"), border=BOX)
        ws.row_dimensions[r].height = 26
    ws.conditional_formatting.add("S5:S8", FormulaRule(formula=['LEFT(S5,2)="부족"'], fill=LATE))
    put(ws, "A10", "※ 정기교육 시간은 매반기(1~6월, 7~12월) 각각 채워야 합니다. 사무직·판매 직접 종사 매반기 6시간, 그 밖의 근로자 12시간, 관리감독자 연간 16시간 이상.",
        f(8, color="595959"), al(wrap=False))

    put(ws, "A12", "월별 교육 주제(예시 — 계절 위험과 법정 일정에 맞춘 안)", f(11, True), al(wrap=False))
    for col, h in zip(["A", "B", "D", "J", "P"], ["월", "주제", "주요 내용", "연계 업무", "방법"]):
        pass
    put(ws, "A13", "월", f(9, True), al("center"), HEAD, BOX)
    merge(ws, "B13:C13", "주제", font=f(9, True), align=al("center"), fill=HEAD)
    merge(ws, "D13:L13", "주요 내용", font=f(9, True), align=al("center"), fill=HEAD)
    merge(ws, "M13:Q13", "연계 업무(③ 캘린더)", font=f(9, True), align=al("center"), fill=HEAD)
    merge(ws, "R13:S13", "방법", font=f(9, True), align=al("center"), fill=HEAD)
    topics = [
        ("한랭질환·빙판길 미끄럼", "한랭질환 증상과 응급조치, 결빙 구간 이동 요령, 난방기구 화재·질식", "경영방침·목표 공유", "집체"),
        ("위험성평가 결과 공유", "정기 위험성평가 일정 안내, 작업별 위험요인과 감소대책, 근로자 참여 방법", "정기 위험성평가(3월)", "부서별"),
        ("해빙기·봄철 작업", "지반·적재물 붕괴, 낙하물, 작업 전 점검 강화", "산업안전보건위원회 1분기", "TBM 연계"),
        ("기계 끼임 예방", "정비·청소 때 운전 정지·잠금·표지(LOTO), 방호장치 임의 해제 금지", "밀폐공간 훈련(4월)", "현장"),
        ("화학물질·MSDS", "취급 물질 MSDS 읽는 법, 경고표지, 보호구 선택", "작업환경측정·비상대피 훈련", "집체"),
        ("폭염 온열질환 예방", "물·그늘·휴식, 온열질환 증상과 응급조치, 고위험군 관리", "반기 이행점검·교육 마감", "집체"),
        ("집중호우·감전", "누전 차단, 침수 구역 전기 작업 금지, 비상연락", "법령 개정 반영 검토", "TBM 연계"),
        ("폭염·휴게시설", "휴게시설 이용, 작업시간 조정, 동료 상태 확인", "-", "현장"),
        ("근골격계·중량물", "올바른 들기 자세, 보조기구 사용, 증상 조기 신고", "일반·특수건강진단", "집체"),
        ("화재 예방", "용접·용단 화재감시, 소화기 사용법, 가연물 정리", "산업안전보건위원회 3분기", "실습"),
        ("비상대피·소방훈련", "대피 경로·집결지, 역할 분담, 훈련 결과 공유", "소방훈련·한파 대비", "훈련"),
        ("연간 사고사례·응급처치", "올해 아차사고·재해 사례 정리, 심폐소생술 실습", "반기 이행점검·다음 연도 계획", "실습"),
    ]
    for i, (t, c, link, how) in enumerate(topics):
        r = 14 + i
        put(ws, f"A{r}", f"{i+1}월", f(9), al("center"), border=BOX)
        merge(ws, f"B{r}:C{r}", t, font=f(9, True), align=al())
        merge(ws, f"D{r}:L{r}", c, font=f(8.5), align=al())
        merge(ws, f"M{r}:Q{r}", link, font=f(8.5), align=al())
        merge(ws, f"R{r}:S{r}", how, font=f(9), align=al("center"))
        ws.row_dimensions[r].height = 26

    put(ws, "A27", "참고 — 그 밖의 법정 교육시간(시행규칙 별표 4)", f(11, True), al(wrap=False))
    put(ws, "A28", "구분", f(9, True), al("center"), HEAD, BOX)
    merge(ws, "B28:C28", "교육", font=f(9, True), align=al("center"), fill=HEAD)
    merge(ws, "D28:O28", "대상", font=f(9, True), align=al("center"), fill=HEAD)
    merge(ws, "P28:S28", "시간", font=f(9, True), align=al("center"), fill=HEAD)
    r = 29
    for sec in EDU["sections"][:2]:
        for row in sec.get("rows", []):
            if "course" not in row or "정기교육" in row["course"]:
                continue
            who = "근로자" if sec["id"] == "worker" else "관리감독자"
            put(ws, f"A{r}", who, f(8), al("center"), border=BOX)
            merge(ws, f"B{r}:C{r}", row["course"].split(". ", 1)[-1], font=f(8.5, True), align=al())
            target = row["target"]
            if len(target) > 70:
                target = target.split(":")[0] + " — " + ("제39호 작업" if "제39호에 해당" in target else "별표 5 특별교육 대상 작업")
            merge(ws, f"D{r}:O{r}", target, font=f(8), align=al())
            hours = row["hours"].replace("\n", " ")
            merge(ws, f"P{r}:S{r}", hours, font=f(8), align=al())
            ws.row_dimensions[r].height = 30 if len(hours) > 30 else 18
            r += 1
    page(ws, f"A1:S{r-1}", landscape=True, fit_h=0)

    # ================= ⑤ 예산 =================
    ws = s5
    widths(ws, {"A": 4.5, "B": 24, "C": 30, "D": 12, "E": 12, "F": 10, "G": 11, "H": 11, "I": 9, "J": 16})
    ws.merge_cells("A1:J1")
    put(ws, "A1", f'={B}!C8&"년 안전보건 예산 편성·집행 계획"', f(15, True), al("center", wrap=False))
    ws.row_dimensions[1].height = 28
    ws.merge_cells("A2:J2")
    put(ws, "A2", "중대재해처벌법 시행령 제4조제4호 — 인력·시설·장비 구비, 유해·위험요인 개선 등에 필요한 예산을 편성하고 용도에 맞게 집행   (단위: 천원, 금액은 예시)",
        f(9, color="404040"), al("center", wrap=False))
    heads = ["No", "항목", "세부 내용", '=TEXT(' + B + '!C8-1,"0")&"년 실적"', '=TEXT(' + B + '!C8,"0")&"년 계획"', "증감", "상반기 집행", "하반기 집행", "집행률", "근거·비고"]
    for i, h in enumerate(heads):
        put(ws, f"{chr(ord('A')+i)}4", h, f(9, True), al("center"), HEAD, BOX)
    ws.row_dimensions[4].height = 26
    budget = [
        ("안전·보건 인력", "안전관리자·보건관리자 인건비, 관리전문기관 위탁", 96000, 98000, "제4조제4호가목"),
        ("시설·장비 구비", "방호장치, 안전난간, 국소배기장치, 환기설비", 35000, 42000, "제4조제4호가목"),
        ("유해·위험요인 개선", "위험성평가 감소대책 이행(개선 전·후 관리)", 28000, 36000, "제4조제4호나목"),
        ("보호구", "안전모·안전화·보안경·방진마스크·안전대 지급·교체", 11800, 12500, "안전보건규칙 제32조"),
        ("안전보건교육", "외부 강사, 교육 자료, 직무교육 수강료", 6200, 7000, "산안법 제29·32조"),
        ("건강관리", "일반·특수건강진단, 작업환경측정, 사후관리", 18400, 19000, "산안법 제125·129·130조"),
        ("비상대응", "훈련, 응급의약품·AED·들것, 비상연락 체계", 3500, 4500, "중처법 시행령 제4조제8호"),
        ("협력업체 안전보건 지원", "합동점검, 수급인 교육·보호구 지원", 4000, 5000, "산안법 제63·64조"),
        ("점검·진단·컨설팅", "안전검사 수수료, 외부 점검·진단", 7600, 8000, "산안법 제93조"),
        ("기타", "안전보건 캠페인, 포상, 근로자 제안 개선", 2000, 3000, ""),
    ]
    for i, (item, det, prev, plan, basis) in enumerate(budget):
        r = 5 + i
        put(ws, f"A{r}", i + 1, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", item, f(9, True), al(), border=BOX)
        put(ws, f"C{r}", det, f(8.5), al(), border=BOX)
        put(ws, f"D{r}", prev, f(9), al("right"), border=BOX, fmt="#,##0")
        put(ws, f"E{r}", plan, f(9, True), al("right"), border=BOX, fmt="#,##0")
        put(ws, f"F{r}", f'=IF(E{r}="","",E{r}-N(D{r}))', f(9), al("right"), border=BOX, fmt='+#,##0;-#,##0;0')
        put(ws, f"G{r}", None, f(9), al("right"), border=BOX, fmt="#,##0")
        put(ws, f"H{r}", None, f(9), al("right"), border=BOX, fmt="#,##0")
        put(ws, f"I{r}", f'=IF(N(E{r})=0,"",(N(G{r})+N(H{r}))/E{r})', f(9), al("center"), border=BOX, fmt="0%")
        put(ws, f"J{r}", basis, f(8), al(), border=BOX)
        ws.row_dimensions[r].height = 28
    rt = 5 + len(budget)
    merge(ws, f"A{rt}:C{rt}", "합계", font=f(10, True), align=al("center"), fill=HEAD)
    for col in "DEFGH":
        put(ws, f"{col}{rt}", f"=SUM({col}5:{col}{rt-1})", f(10, True), al("right"), HEAD, BOX, "#,##0")
    put(ws, f"I{rt}", f'=IF(E{rt}=0,"",(G{rt}+H{rt})/E{rt})', f(10, True), al("center"), HEAD, BOX, "0%")
    put(ws, f"J{rt}", f'=IF(D{rt}=0,"","전년 대비 "&TEXT(E{rt}/D{rt}-1,"+0.0%;-0.0%"))', f(9, True), al("center"), HEAD, BOX)
    ws.row_dimensions[rt].height = 24
    put(ws, f"A{rt+2}", "※ 편성한 용도대로 집행됐는지는 반기 이행점검 때 함께 확인합니다. 부족한 예산은 추가 편성·집행 기록을 남기세요(시행령 제5조제2항제2호).",
        f(8, color="595959"), al(wrap=False))
    page(ws, f"A1:J{rt+2}", landscape=True, fit_h=1)
    BUD_TOTAL = f"'⑤ 예산'!E{rt}"
    BUD_ROWS = (5, rt - 1)

    # ================= ⑥ 이행현황 =================
    ws = s6
    widths(ws, {"A": 4, "B": 34, "C": 8})
    for i in range(12):
        ws.column_dimensions[chr(ord("D") + i)].width = 6.2
    widths(ws, {"P": 6.5, "Q": 6.5, "R": 8, "S": 24})
    ws.merge_cells("A1:S1")
    put(ws, "A1", f'={B}!C8&"년 주기업무 이행현황"', f(15, True), al("center", wrap=False))
    ws.row_dimensions[1].height = 28
    ws.merge_cells("A2:S2")
    put(ws, "A2", "실시한 달 칸에 실시일(예: 3/14) 또는 ○를 적으세요. 계획(●)한 달이 지났는데 비어 있으면 칸이 붉게 표시됩니다.",
        f(9, color="404040"), al("center", wrap=False))
    put(ws, "A3", '="전체 이행률  "&IF(N(P4)=0,"-",TEXT(MIN(1,R4),"0%"))&"   (계획 "&P4&"회 · 실시 "&Q4&"회, 오늘 기준 지난 달까지)"',
        f(10, True), al(wrap=False))
    heads = ["No", "업무", "해당"] + [f"{m}월" for m in range(1, 13)] + ["계획", "실시", "이행률", "메모"]
    for i, h in enumerate(heads):
        put(ws, f"{chr(ord('A')+i)}5", h, f(9, True), al("center"), HEAD, BOX)
    ws.row_dimensions[5].height = 26
    for i in range(CAL_LAST - 4):
        r = 6 + i
        cr = 5 + i
        put(ws, f"A{r}", i + 1, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", f"={CAL}!B{cr}", f(9), al(), border=BOX)
        put(ws, f"C{r}", f"={CAL}!D{cr}", f(8), al("center"), border=BOX)
        for m in range(12):
            put(ws, f"{chr(ord('D')+m)}{r}", None, f(8), al("center"), border=BOX)
        # 지난 달까지 계획 수 (오늘 기준)
        put(ws, f"P{r}", f'=IF(C{r}<>"해당","",SUMPRODUCT(({CAL}!H{cr}:S{cr}="●")*(DATE({B}!$C$8,{{1,2,3,4,5,6,7,8,9,10,11,12}},28)<TODAY())))',
            f(9), al("center"), border=BOX)
        put(ws, f"Q{r}", f'=IF(C{r}<>"해당","",COUNTA(D{r}:O{r}))', f(9), al("center"), border=BOX)
        put(ws, f"R{r}", f'=IF(OR(C{r}<>"해당",N(P{r})=0),"",MIN(1,Q{r}/P{r}))', f(9), al("center"), border=BOX, fmt="0%")
        put(ws, f"S{r}", None, f(8), al(), border=BOX)
        ws.row_dimensions[r].height = 22
    last6 = 6 + CAL_LAST - 5
    for m in range(12):
        col = chr(ord("D") + m)
        calcol = chr(ord("H") + m)
        ws.conditional_formatting.add(
            f"{col}6:{col}{last6}",
            FormulaRule(formula=[f'AND({CAL}!{calcol}5="●",{col}6="",DATE({B}!$C$8,{m+1},28)<TODAY())'], fill=LATE))
    put(ws, "O4", "합계", f(9, True), al("right"))
    put(ws, "P4", f"=SUM(P6:P{last6})", f(9, True), al("center"))
    put(ws, "Q4", f"=SUM(Q6:Q{last6})", f(9, True), al("center"))
    put(ws, "R4", '=IF(P4=0,"",Q4/P4)', f(9, True), al("center"), fmt="0%")
    ws.conditional_formatting.add(f"A6:S{last6}", FormulaRule(formula=['$C6="해당없음"'], font=Font(color="A6A6A6")))
    ws.freeze_panes = "D6"
    page(ws, f"A1:S{last6}", landscape=True, fit_h=1)
    ws.print_title_rows = "5:5"

    # ================= ⑦ 안전보건계획서 =================
    ws = s7
    widths(ws, {"A": 4.5, "B": 22, "C": 16, "D": 14, "E": 14, "F": 24})
    ws.merge_cells("A1:F1")
    put(ws, "A1", f'={B}!C8&"년 안전 및 보건에 관한 계획"', f(16, True), al("center", wrap=False))
    ws.row_dimensions[1].height = 30
    ws.merge_cells("A2:F2")
    put(ws, "A2", f'={B}!C5&"   ·   작성일 "&TEXT({B}!C11,"yyyy. m. d.")', f(10), al("center", wrap=False))
    ws.merge_cells("A3:F3")
    put(ws, "A3", "산업안전보건법 제14조·시행령 제13조 대상 회사는 매년 이 계획을 이사회에 보고하고 승인받아야 합니다. 대상이 아니어도 연간 계획 결재용으로 쓸 수 있습니다.",
        f(8, color="595959"), al("center", wrap=False))

    put(ws, "A5", "1. 안전 및 보건에 관한 경영방침", f(11, True), al(wrap=False))
    merge(ws, "A6:F10", "='② 경영방침·목표'!A5", font=f(9.5), align=al(v="top"))
    for rr in range(6, 11):
        ws.row_dimensions[rr].height = 20

    put(ws, "A12", "2. 안전·보건관리 조직의 구성·인원 및 역할", f(11, True), al(wrap=False))
    for col, h in zip("ABCDEF", ["No", "구분", "인원", "선임·지정", "근거", "주요 역할"]):
        put(ws, f"{col}13", h, f(9, True), al("center"), HEAD, BOX)
    org = [
        ("안전보건관리책임자", 1, "선임", "산안법 제15조", "사업장 안전보건 총괄·관리"),
        ("안전관리자", 1, "선임", "산안법 제17조", "안전 기술 지도·조언, 위험성평가 지원"),
        ("보건관리자", 1, "선임(위탁 가능)", "산안법 제18조", "보건 기술 지도·조언, 건강관리"),
        ("관리감독자", 10, "지정", "산안법 제16조", "소속 작업 안전점검, 작업 전 점검·교육"),
        ("산업안전보건위원회", 10, "구성(노·사 동수)", "산안법 제24조", "분기 정기회의, 주요 사항 심의·의결"),
        ("안전·보건 전담 조직", None, "해당 시", "중처법 시행령 제4조제2호", "500명 이상 등 대상 시 안전보건 총괄·관리"),
    ]
    for i, (g, n, how, basis, role) in enumerate(org):
        r = 14 + i
        put(ws, f"A{r}", i + 1, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", g, f(9, True), al(), border=BOX)
        put(ws, f"C{r}", n, f(9), al("center"), border=BOX, fmt='#,##0"명"')
        put(ws, f"D{r}", how, f(8.5), al("center"), border=BOX)
        put(ws, f"E{r}", basis, f(8), al("center"), border=BOX)
        put(ws, f"F{r}", role, f(8.5), al(), border=BOX)
        ws.row_dimensions[r].height = 24
    ws["C17"].value = "='④ 교육계획'!C8"

    put(ws, "A21", "3. 안전·보건 관련 예산 및 시설 현황", f(11, True), al(wrap=False))
    for col, h in zip("ABCDEF", ["No", "예산 항목", '=TEXT(' + B + '!C8,"0")&"년 계획(천원)"', "전년 실적(천원)", "증감", "비고"]):
        put(ws, f"{col}22", h, f(9, True), al("center"), HEAD, BOX)
    r = 23
    for i, br in enumerate(range(BUD_ROWS[0], BUD_ROWS[1] + 1)):
        put(ws, f"A{r}", i + 1, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", f"='⑤ 예산'!B{br}", f(9), al(), border=BOX)
        put(ws, f"C{r}", f"='⑤ 예산'!E{br}", f(9), al("right"), border=BOX, fmt="#,##0")
        put(ws, f"D{r}", f"='⑤ 예산'!D{br}", f(9), al("right"), border=BOX, fmt="#,##0")
        put(ws, f"E{r}", f"='⑤ 예산'!F{br}", f(9), al("right"), border=BOX, fmt='+#,##0;-#,##0;0')
        put(ws, f"F{r}", f"=T('⑤ 예산'!J{br})", f(8), al(), border=BOX)
        ws.row_dimensions[r].height = 18
        r += 1
    merge(ws, f"A{r}:B{r}", "합계", font=f(9, True), align=al("center"), fill=HEAD)
    put(ws, f"C{r}", f"={BUD_TOTAL}", f(9, True), al("right"), HEAD, BOX, "#,##0")
    put(ws, f"D{r}", f"='⑤ 예산'!D{BUD_ROWS[1]+1}", f(9, True), al("right"), HEAD, BOX, "#,##0")
    put(ws, f"E{r}", f"='⑤ 예산'!F{BUD_ROWS[1]+1}", f(9, True), al("right"), HEAD, BOX, '+#,##0;-#,##0;0')
    put(ws, f"F{r}", None, f(8), al(), HEAD, BOX)
    r += 1
    merge(ws, f"A{r}:B{r+1}", "주요 안전보건 시설", font=f(9, True), align=al("center"), fill=HEAD)
    merge(ws, f"C{r}:F{r+1}", "휴게시설 3곳, 국소배기장치 4대, 비상샤워·세안설비 2곳, AED 1대, 안전난간·방호장치 등 — 예시", font=f(9), align=al())
    ws.row_dimensions[r].height = 18
    r += 3

    put(ws, f"A{r}", "4. 전년도 활동실적 및 다음 연도 활동계획", f(11, True), al(wrap=False))
    r += 1
    for col, h in zip("ABCDEF", ["No", "구분", "전년도 실적", "", "다음 연도 계획", ""]):
        put(ws, f"{col}{r}", h, f(9, True), al("center"), HEAD, BOX)
    ws.merge_cells(f"C{r}:D{r}")
    ws.merge_cells(f"E{r}:F{r}")
    r += 1
    acts = [
        ("위험성평가", "정기평가 1회, 수시평가 4회, 감소대책 46건 중 44건 이행",
         f'="정기평가 "&IFERROR(INDEX({CAL}!E5:E{CAL_LAST},MATCH("정기 위험성평가",{CAL}!B5:B{CAL_LAST},0)),"-")&"월, 감소대책 이행률 100% 목표"'),
        ("안전보건교육", "정기교육 반기 기준 충족, 관리감독자 16시간",
         "=\"정기교육 사무직 연 \"&'④ 교육계획'!R5&\"h · 현장 연 \"&'④ 교육계획'!R7&\"h, 관리감독자 \"&'④ 교육계획'!R8&\"h 계획\""),
        ("산업안전보건위원회", "정기회의 4회",
         f'="정기회의 "&IFERROR(INDEX({CAL}!T5:T{CAL_LAST},MATCH("산업안전보건위원회 정기회의 (분기마다)",{CAL}!B5:B{CAL_LAST},0)),"-")&"회"'),
        ("협력업체 안전관리", "협의체 12회, 합동점검 4회",
         f'="협의체 "&IFERROR(INDEX({CAL}!T5:T{CAL_LAST},MATCH("안전 및 보건에 관한 협의체 회의 (매월 1회 이상)",{CAL}!B5:B{CAL_LAST},0)),"-")&"회, 합동점검 "&IFERROR(INDEX({CAL}!T5:T{CAL_LAST},MATCH("도급사업 합동 안전·보건점검",{CAL}!B5:B{CAL_LAST},0)),"-")&"회"'),
        ("중처법 반기 이행점검", "상·하반기 2회, 미흡 3건 조치 완료",
         f'="반기 점검 "&IFERROR(INDEX({CAL}!T5:T{CAL_LAST},MATCH("[중처법]*",{CAL}!B5:B{CAL_LAST},0)),"-")&"회"'),
        ("비상대응 훈련", "비상대피 2회, 소방훈련 1회", "비상대피 상·하반기, 소방훈련 11월"),
        ("재해 현황", "산업재해 1건(휴업 5일), 아차사고 38건 접수", "중대재해 0건, 아차사고 제보 월 5건 이상"),
    ]
    for i, (g, prev, nxt) in enumerate(acts):
        put(ws, f"A{r}", i + 1, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", g, f(9, True), al(), border=BOX)
        merge(ws, f"C{r}:D{r}", prev, font=f(8.5), align=al())
        merge(ws, f"E{r}:F{r}", nxt, font=f(8.5), align=al())
        ws.row_dimensions[r].height = 30
        r += 1
    put(ws, f"A{r}", "※ 전년도 실적은 예시입니다. 다음 연도 계획 칸은 ③·④ 시트에서 자동으로 가져옵니다.", f(8, color="595959"), al(wrap=False))
    r += 2
    for col, h in zip("ABCDEF", ["", "작성", "검토", "승인(대표이사)", "이사회 보고일", "이사회 승인일"]):
        if col == "A":
            continue
        put(ws, f"{col}{r}", h, f(9, True), al("center"), HEAD, BOX)
    ws.merge_cells(f"A{r}:A{r+1}")
    box(ws, f"A{r}:A{r+1}", HEAD)
    put(ws, f"A{r}", "결재", f(9, True), al("center"), HEAD, BOX)
    for col in "BCDEF":
        put(ws, f"{col}{r+1}", None, f(9), al("center"), border=BOX)
    ws[f"E{r+1}"].number_format = "yyyy-mm-dd"
    ws[f"F{r+1}"].number_format = "yyyy-mm-dd"
    ws.row_dimensions[r + 1].height = 40
    page(ws, f"A1:F{r+1}", fit_h=2)

    # ================= 시작하기 =================
    ws = s0
    widths(ws, {"A": 3, "B": 6, "C": 34, "D": 62, "E": 3})
    ws.sheet_view.showGridLines = False
    put(ws, "B2", f"{YEAR} 연간 안전보건계획 패키지", f(18, True), al(wrap=False))
    put(ws, "B3", "경영방침·목표 → 주기업무 캘린더 → 교육계획 → 예산 → 이행현황 → 이사회 보고용 계획서까지 한 파일로",
        f(10, color="404040"), al(wrap=False))
    put(ws, "B5", "사용 순서", f(11, True), al(wrap=False))
    steps = [
        ("1", "① 기본정보", "회사명·업종·상시근로자 수를 적고 '해당 여부'를 예/아니오로 고릅니다. 5·100·500명 기준 답은 자동으로 채워집니다."),
        ("2", "② 경영방침·목표", "예시 문안을 회사에 맞게 고치고, 목표·성과지표·담당을 정합니다(중처법 시행령 제4조제1호)."),
        ("3", "③ 주기업무 캘린더", "해당 업무만 달마다 ●로 표시됩니다. 기준 월을 바꾸면 분기·반기 일정이 다시 계산됩니다. 안전검사·보수교육·근골격계 조사는 직전 실시일을 넣으면 올해 도래 월이 나옵니다."),
        ("4", "④ 교육계획", "월별 계획 시간을 적으면 반기별 정기교육 시간(6h·12h)과 관리감독자 연 16시간 충족 여부를 판정합니다."),
        ("5", "⑤ 예산", "항목별 계획·집행액을 적으면 증감·집행률이 계산됩니다."),
        ("6", "⑥ 이행현황", "실시한 달에 날짜나 ○를 적습니다. 계획한 달이 지났는데 비어 있으면 붉게 표시되고, 이행률이 계산됩니다."),
        ("7", "⑦ 안전보건계획서", "시행령 제13조의 4개 항목(경영방침·조직·예산·실적과 계획)이 앞 시트에서 자동으로 모입니다. 결재·이사회 보고용으로 인쇄하세요."),
    ]
    for i, (n, sh, d) in enumerate(steps):
        r = 6 + i
        put(ws, f"B{r}", n, f(11, True), al("center"), HEAD, BOX)
        put(ws, f"C{r}", f'=HYPERLINK("#\'{sh}\'!A1","{sh}")', f(10, True, "0563C1", "single"), al(), border=BOX)
        put(ws, f"D{r}", d, f(9), al(), border=BOX)
        ws.row_dimensions[r].height = 40
    put(ws, "B14", "알아두실 점", f(11, True), al(wrap=False))
    notes = [
        "매크로가 없는 수식 전용 파일입니다. 보안 경고 없이 열립니다.",
        "법정 주기와 근거는 2026년 12월 기준 법령 원문(산업안전보건법·시행령·시행규칙·안전보건규칙, 중대재해처벌법 시행령)과 대조했습니다.",
        "'권장 운영'은 법에 의무는 있지만 주기를 사업장이 정하는 업무, '확인 필요'는 대상·등급에 따라 주기가 달라지는 업무입니다.",
        "회사명·인원·금액·실적 등 예시 값은 모두 가상의 정보입니다. 지우고 회사 값으로 바꾸세요.",
        "법령이 바뀌면 SafePlum 자료실에 새 판을 올립니다.",
    ]
    for i, t in enumerate(notes):
        ws.merge_cells(f"B{15+i}:D{15+i}")
        put(ws, f"B{15+i}", "·  " + t, f(9), al())
        ws.row_dimensions[15 + i].height = 18
    page(ws, "A1:D20")
    add_panel(ws, "F", 2)

    for w in wb.worksheets:
        w.sheet_view.zoomScale = 90 if w.title in ("③ 주기업무 캘린더", "④ 교육계획", "⑥ 이행현황") else 100
    wb.active = 0
    wb.save(OUT)
    print("saved", OUT, "calendar rows", CAL_LAST - 4)


if __name__ == "__main__":
    build()
