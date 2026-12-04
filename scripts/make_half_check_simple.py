"""중대재해 반기 이행점검표 — 간편형 생성 스크립트 (2026-12-04 재제작)

근거: 중대재해 처벌 등에 관한 법률 시행령(대통령령 제35805호) 제4조·제5조·제13조
       — data/lawtext/sapa_dec.json 원문 대조
사용: python3 scripts/make_half_check_simple.py [출력 경로]
매크로 없음, 수식만. 조건부 서식·유효성 검사 수식은 Excel 한도(255자) 안.
"""
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.formatting.rule import FormulaRule
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.page import PageMargins

OUT = sys.argv[1] if len(sys.argv) > 1 else "assets/files/lib/sp-half-check-simple-2026.xlsx"
CHECKED = "2026-12-04"
FONT = "맑은 고딕"

THIN = Side(style="thin", color="808080")
HAIR = Side(style="thin", color="BFBFBF")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
HEAD_FILL = PatternFill("solid", fgColor="EDEDED")
SEC_FILL = PatternFill("solid", fgColor="F5F5F5")
PANEL_FILL = PatternFill("solid", fgColor="F2F2F2")
NO_FILL = PatternFill(fill_type=None)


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
    first = rng.split(":")[0]
    box(ws, rng, kw.pop("fill", None))
    if value is not None or kw:
        put(ws, first, value, **kw)


ITEMS = [
    (1, "유해·위험요인 확인·개선 점검", "영 제4조제3호",
     "유해·위험요인 확인·개선 절차(위험성평가 등)대로 확인·개선이 이뤄지는지 점검하고 필요한 조치를 했는가",
     "위험성평가를 하고 결과를 보고받으면 점검한 것으로 보지만, 개선 조치는 따로 해야 함"),
    (2, "안전보건관리책임자등 업무수행 평가", "영 제4조제5호",
     "안전보건관리책임자·관리감독자(지정 대상이면 안전보건총괄책임자)가 업무를 충실히 하는지 평가기준대로 평가·관리했는가",
     "업무에 필요한 권한·예산을 주었는지도 함께 확인"),
    (3, "종사자 의견 청취·개선 점검", "영 제4조제7호",
     "의견 청취 절차대로 의견을 듣고, 재해 예방에 필요한 개선방안을 마련·이행하는지 점검하고 필요한 조치를 했는가",
     "산업안전보건위원회·도급 협의체에서 논의·의결한 것은 의견을 들은 것으로 봄"),
    (4, "중대재해 대비 매뉴얼 조치 점검", "영 제4조제8호",
     "작업중지·대피·위험요인 제거, 다친 사람 구호, 추가 피해방지 매뉴얼대로 조치하는지 점검했는가",
     "훈련·모의 점검 결과로 확인"),
    (5, "도급·용역·위탁 기준·절차 점검", "영 제4조제9호",
     "수급인 능력·기술 평가기준과 절차, 안전보건 관리비용 기준(건설업·조선업은 공사·건조기간 기준)대로 도급 등이 이뤄졌는지 점검했는가",
     "도급·용역·위탁이 없으면 해당없음"),
    (6, "안전·보건 관계 법령 의무이행 점검", "영 제5조제2항제1·2호",
     "사업장에 적용되는 산업안전보건법 등 관계 법령의 의무를 지켰는지 점검하고, 안 지킨 의무는 인력 배치·예산 추가 편성·집행 등 조치를 했는가",
     "기관에 맡겨 점검했으면 끝난 뒤 지체 없이 결과를 보고받음"),
    (7, "유해·위험작업 안전보건교육 점검", "영 제5조제2항제3·4호",
     "법으로 정한 유해·위험작업 교육(특별교육 등)이 실시됐는지 점검하고, 안 한 교육은 지체 없이 이행 지시·예산 확보를 했는가",
     "기관에 맡겨 점검했으면 끝난 뒤 지체 없이 결과를 보고받음"),
]

# (항목, 확인할 것, 적용 대상, 확인 서류 예시)
ALL = "모든 사업장"
DETAIL = [
    (1, "위험성평가 실시 규정(또는 유해·위험요인 확인·개선 절차)이 문서로 있다", ALL, "실시 규정·절차서"),
    (1, "이번 반기에 해야 할 위험성평가(최초·정기·수시, 상시평가면 월간 평가)를 했다", ALL, "위험성평가표"),
    (1, "평가에 해당 작업 근로자가 참여했고, 결과를 근로자에게 알렸다", ALL, "참여 기록·공유 기록"),
    (1, "위험성평가 결과를 경영책임자가 보고받았다", ALL, "결과 보고서(결재본)"),
    (1, "개선이 필요한 위험요인은 감소대책을 이행했거나 담당·기한이 정해져 있다", ALL, "감소대책 이행 기록·사진"),
    (2, "평가 대상자를 정했다 — 안전보건관리책임자·관리감독자, 안전보건총괄책임자(지정 대상인 경우)", ALL, "선임·지정서"),
    (2, "법에 정한 각자의 업무(산업안전보건법 제15·16·62조)를 충실히 하는지 보는 평가기준이 있다", ALL, "평가기준표"),
    (2, "이번 반기에 그 기준대로 평가했다", ALL, "평가표"),
    (2, "평가 결과에 따라 교육·지원·개선 지시 등 관리를 했다", ALL, "조치 기록"),
    (2, "업무 수행에 필요한 권한과 예산을 주었다(영 제4조제5호가목)", ALL, "위임전결 규정·예산서"),
    (3, "종사자 의견을 듣는 방법(건의함·회의·설문 등)이 절차로 정해져 있다", ALL, "의견 청취 절차"),
    (3, "이번 반기에 절차대로 의견을 들었다(산업안전보건위원회·협의체 논의 포함)", ALL, "의견 접수 대장·회의록"),
    (3, "재해 예방에 필요한 의견은 개선방안을 마련해 이행했다", ALL, "개선 결과 기록"),
    (3, "처리 결과를 의견을 낸 종사자에게 알렸다(권장)", ALL, "게시·회신 기록"),
    (4, "매뉴얼에 작업 중지·근로자 대피·위험요인 제거 등 대응조치가 있다", ALL, "비상대응 매뉴얼"),
    (4, "매뉴얼에 다친 사람 구호조치(응급조치·이송)가 있다", ALL, "비상대응 매뉴얼"),
    (4, "매뉴얼에 추가 피해방지 조치가 있다", ALL, "비상대응 매뉴얼"),
    (4, "이번 반기에 매뉴얼대로 조치하는지 훈련·모의 점검으로 확인했다", ALL, "훈련 결과 보고서"),
    (4, "비상연락망·담당자가 현재 기준으로 맞다(권장)", ALL, "비상연락망"),
    (5, "수급인의 산업재해 예방 조치 능력·기술 평가기준과 절차가 있다", "도급·용역·위탁 시", "수급업체 평가기준표"),
    (5, "수급인의 안전·보건 관리비용 기준이 있다", "도급·용역·위탁 시", "관리비용 기준"),
    (5, "수급인의 안전·보건을 위한 공사기간(조선업은 건조기간) 기준이 있다", "건설업·조선업의 도급 시", "공사·건조기간 기준"),
    (5, "이번 반기 도급·용역·위탁이 위 기준과 절차대로 이뤄졌다", "도급·용역·위탁 시", "평가표·계약서"),
    (6, "안전관리자·보건관리자(또는 안전보건관리담당자)·산업보건의를 정해진 수 이상 두었다", "선임 대상 사업장", "선임 보고서·위탁 계약서"),
    (6, "산업안전보건위원회 정기회의를 분기마다 열었다(영 제37조)", "구성 대상(영 별표 9)", "회의록"),
    (6, "근로자 정기교육, 채용 시·작업내용 변경 시 교육, 관리감독자 정기교육을 했다(규칙 별표 4)", ALL, "교육일지"),
    (6, "안전보건관리책임자·안전관리자·보건관리자 등 직무교육(신규 3개월 이내, 보수 2년마다 전후 6개월)을 받았다(규칙 제29조)", "해당 인원이 있는 경우", "수료증"),
    (6, "일반건강진단, 특수건강진단(대상 유해인자 노출 근로자)을 했다", ALL, "건강진단 결과표"),
    (6, "작업환경측정을 반기 1회 이상 했다(규칙 제190조)", "측정 대상 작업장", "측정 결과표"),
    (6, "물질안전보건자료(MSDS)를 게시·비치하고 경고표시를 했다(법 제114·115조)", "대상 화학물질 취급 시", "MSDS 목록·게시 사진"),
    (6, "안전검사 대상 기계(크레인·리프트·압력용기·국소배기장치 등)를 기한 안에 검사받았다(법 제93조)", "대상 기계 보유 시", "안전검사 합격증"),
    (6, "기계·기구 방호장치를 유지하고, 정비·청소·수리 때 운전 정지·잠금·표지를 했다", "해당 기계·설비 보유 시", "점검표·작업 절차"),
    (6, "지게차·건설기계·중량물 취급 등 작업계획서를 작성하고 그대로 작업했다(안전보건규칙 제38조)", "해당 작업이 있는 경우", "작업계획서"),
    (6, "휴게시설을 갖추었고, 설치·관리기준 대상이면 기준을 지켰다(법 제128조의2)", ALL, "휴게시설 점검표"),
    (6, "고객응대근로자 건강장해 예방조치(대응 지침·교육 등)를 했다(법 제41조)", "고객응대 업무가 있는 경우", "대응 지침·교육 기록"),
    (6, "도급인 의무 — 협의체 매월 1회, 순회점검(건설·제조 등 2일 1회, 그 밖 1주 1회), 합동점검(건설·선박 건조 2개월 1회, 그 밖 분기 1회)을 했다(규칙 제79·80·82조)", "같은 장소에서 도급 작업 시", "회의록·점검표"),
    (6, "건설 일용근로자의 기초안전보건교육 이수를 확인했다(법 제31조)", "건설업", "이수증 사본"),
    (6, "건설공사 산업안전보건관리비를 계상하고 용도대로 썼다(법 제72조)", "건설공사 발주·도급 시", "사용내역서"),
    (6, "유해위험방지계획서를 내고 확인을 받았다(법 제42조)", "대상 사업·설비·공사", "계획서·확인 결과"),
    (6, "사망 또는 3일 이상 휴업 재해는 1개월 안에 산업재해조사표를 냈다(규칙 제73조)", "재해가 난 경우", "산업재해조사표"),
    (6, "산업안전보건법 외 종사자 안전 관련 법령(위험물·고압가스·전기·소방 등)의 의무를 지켰다(영 제5조제1항)", "해당 법령 적용 시", "법정 점검·검사 기록"),
    (6, "행정기관의 시정·개선 명령을 이행했다", "명령을 받은 경우", "명령서·이행 결과"),
    (6, "안 지킨 의무는 인력 배치·예산 추가 편성·집행 등 필요한 조치를 했다(영 제5조제2항제2호)", "미이행 의무가 있는 경우", "조치 기록(③)"),
    (7, "사업장 작업 중 특별교육 대상 작업(규칙 별표 5)이 무엇인지 확인했다", ALL, "대상 작업 목록"),
    (7, "대상 작업 근로자에게 정해진 시간대로 특별교육을 했다(규칙 별표 4)", "대상 작업이 있는 경우", "특별교육 일지"),
    (7, "MSDS 대상물질 취급 근로자에게 MSDS 교육을 했다(규칙 제169조)", "대상 화학물질 취급 시", "교육일지"),
    (7, "다른 법령이 정한 위험작업 안전교육(위험물·고압가스·전기 등)을 받게 했다", "해당 법령 적용 시", "수료증·교육 기록"),
    (7, "안 한 교육은 지체 없이 이행을 지시하고 예산을 확보했다(영 제5조제2항제4호)", "미실시 교육이 있는 경우", "지시 문서·예산서"),
]

ACTION_TYPES = ["인력 배치", "예산 편성·집행", "교육 이행 지시", "시설·작업 개선", "절차·기준 마련", "기타"]

PANEL = [
    ("SafePlum 무료 도구", None, "title"),
    ("·  위험성평가 작성기 (정석 양식 출력)", "https://safeplum.com/tools/risk/", "link"),
    ("·  TBM(작업 전 안전점검회의) 일지", "https://safeplum.com/tools/tbm/", "link"),
    ("·  안전·보건관리자 업무일지", "https://safeplum.com/tools/forms/log-safety/", "link"),
    ("·  안전보건교육 일지 작성기", "https://safeplum.com/tools/edu-log/", "link"),
    ("·  고용노동부 질의회시 · 법령 검색", "https://safeplum.com/laws/qa/", "link"),
    ("·  양식·파일 자료실 (엑셀·한글·PPT)", "https://safeplum.com/resources/files/", "link"),
    (None, None, "gap"),
    ("▶  safeplum.com 방문하기", "https://safeplum.com", "big"),
    ("▶  네이버 블로그 · 안전보건 정보", "https://blog.naver.com/safeplum", "link2"),
    ("네이버에서 '세이프플럼' 검색", None, "note"),
]


def add_panel(ws, col, row0, extra=None):
    """인쇄 영역 밖 안내 패널 (자료실 패키지 공통 형식)."""
    ws.column_dimensions[col].width = 46
    put(ws, f"{col}{row0}", "SafePlum", f(18, True, "1F1F1F"), al(wrap=False))
    c = put(ws, f"{col}{row0+1}", '=HYPERLINK("https://safeplum.com","쉽고 빠르게 안전 · 보건 무료 서류작성  —  safeplum.com")',
            f(9, color="0563C1", underline="single"), al(wrap=False))
    r = row0 + 3
    for text, url, kind in PANEL:
        if kind == "gap":
            r += 1
            continue
        if kind == "title":
            put(ws, f"{col}{r}", text, f(10, True), al(wrap=False), fill=HEAD_FILL)
        elif kind == "note":
            put(ws, f"{col}{r}", text, f(9, color="595959"), al(wrap=False))
        else:
            size = 10 if kind == "big" else 9
            put(ws, f"{col}{r}", f'=HYPERLINK("{url}","{text}")',
                f(size, kind == "big", "0563C1", "single"), al(wrap=False),
                fill=PANEL_FILL if kind in ("link", "big") else None)
        r += 1
    for text, target in (extra or []):
        r += 1
        put(ws, f"{col}{r}", f'=HYPERLINK("#\'{target}\'!A1","{text}")', f(10, True, "0563C1", "single"), al(wrap=False), fill=PANEL_FILL)
    put(ws, f"{col}{r+2}", "※ 이 안내는 인쇄되지 않습니다.", f(8, color="8C8C8C"), al(wrap=False))


def page(ws, area, landscape=False, fit_h=1):
    ws.print_area = area
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.orientation = "landscape" if landscape else "portrait"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = fit_h
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_margins = PageMargins(left=0.5, right=0.5, top=0.6, bottom=0.6, header=0.3, footer=0.3)
    ws.print_options.horizontalCentered = True
    ws.sheet_view.showGridLines = False


def build():
    wb = Workbook()
    s1 = wb.active
    s1.title = "① 점검표"
    s2 = wb.create_sheet("② 세부 확인")
    s3 = wb.create_sheet("③ 조치 기록")
    s4 = wb.create_sheet("사용법·근거")
    lst = wb.create_sheet("목록")
    lst.sheet_state = "hidden"

    # ---------- 목록(숨김) ----------
    for i, it in enumerate(ITEMS, 1):
        lst[f"A{i}"] = f"{it[0]}. {it[1]}"
    for i, t in enumerate(ACTION_TYPES, 1):
        lst[f"B{i}"] = t

    D = "'② 세부 확인'"

    # ---------- ① 점검표 ----------
    ws = s1
    for col, w in zip("ABCDEFGH", [4.5, 19, 37, 17, 8.5, 25, 34, 2]):
        ws.column_dimensions[col].width = w
    ws.merge_cells("A1:F1")
    put(ws, "A1", '=IF(C7="","____",C7)&"년 "&IF(E7="","___반기",E7)&" 중대재해처벌법 반기 이행점검표"',
        f(15, True), al("center", wrap=False))
    ws.row_dimensions[1].height = 28
    ws.merge_cells("A2:F2")
    put(ws, "A2", "중대재해 처벌 등에 관한 법률 시행령 제4조·제5조가 '반기 1회 이상' 점검하도록 정한 7개 항목",
        f(9, color="404040"), al("center", wrap=False))

    put(ws, "A4", "1. 점검 개요", f(11, True), al(wrap=False))
    labels = [
        (5, "사업장명", "경영책임자(대표자)"),
        (6, "상시근로자 수", "점검 방식"),
        (7, "점검 연도", "반기"),
        (8, "점검 대상 기간", "점검일"),
        (9, "점검자(직책·성명)", "위탁 기관(위탁 시)"),
    ]
    for r, l1, l2 in labels:
        merge(ws, f"A{r}:B{r}", l1, font=f(9, True), align=al("center"), fill=HEAD_FILL)
        put(ws, f"C{r}", None, border=BOX)
        put(ws, f"D{r}", l2, f(9, True), al("center"), HEAD_FILL, BOX)
        merge(ws, f"E{r}:F{r}")
        ws.row_dimensions[r].height = 20
    ws["C6"].number_format = '#,##0"명"'
    ws["C7"].number_format = '0"년"'
    ws["E8"].number_format = "yyyy-mm-dd"
    put(ws, "C8", '=IF(OR(C7="",E7=""),"",C7&". "&IF(E7="상반기","1. 1. ~ "&C7&". 6. 30.","7. 1. ~ "&C7&". 12. 31."))',
        f(10), al("center"), border=BOX)
    for ref in ("C6", "C7", "E6", "E7", "E8"):
        ws[ref].alignment = al("center")

    dv = DataValidation(type="list", formula1='"상반기,하반기"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("E7")
    dv = DataValidation(type="list", formula1='"직접 점검,위탁 점검(결과 보고받음),직접+위탁"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("E6")
    dv = DataValidation(type="whole", operator="between", formula1="2022", formula2="2100", allow_blank=True,
                        showErrorMessage=True, error="연도를 숫자로 적으세요(예: 2026)")
    ws.add_data_validation(dv)
    dv.add("C7")
    dv = DataValidation(type="date", operator="greaterThan", formula1="44562", allow_blank=True,
                        showErrorMessage=True, error="날짜로 적으세요(예: 2026-12-20)")
    ws.add_data_validation(dv)
    dv.add("E8")

    put(ws, "A11", "2. 반기 점검 결과", f(11, True), al(wrap=False))
    put(ws, "F11", "결과: 이행 · 미흡 · 해당없음", f(8, color="595959"), al("right", wrap=False))
    heads = ["No", "점검 항목 (근거)", "확인할 것", "확인한 서류·근거", "결과", "미흡 내용 → 조치·지시\n(담당·기한)"]
    for col, h in zip("ABCDEF", heads):
        put(ws, f"{col}12", h, f(9, True), al("center"), HEAD_FILL, BOX)
    ws.row_dimensions[12].height = 30
    put(ws, "G12", "자동 확인 (인쇄 안 됨)", f(9, True, "595959"), al("center"), SEC_FILL)

    for i, (no, name, basis, need, tip) in enumerate(ITEMS):
        r = 13 + i
        put(ws, f"A{r}", no, f(10, True), al("center"), border=BOX)
        put(ws, f"B{r}", f"{name}\n({basis})", f(9, True), al(), border=BOX)
        put(ws, f"C{r}", f"{need}\n· {tip}", f(8), al(v="top"), border=BOX)
        put(ws, f"D{r}", None, f(9), al(), border=BOX)
        put(ws, f"E{r}", None, f(10, True), al("center"), border=BOX)
        put(ws, f"F{r}", None, f(9), al(v="top"), border=BOX)
        ws.row_dimensions[r].height = 66
        cnt = f'COUNTIFS({D}!$A$5:$A$70,{no},{D}!$E$5:$E$70,"아니오")'
        na_ok = "TRUE" if no in (5, 7) else "FALSE"
        put(ws, f"G{r}",
            f'=IF(E{r}="",IF({cnt}>0,"② 아니오 "&{cnt}&"건 — 결과를 고르세요","결과를 고르세요"),'
            f'IF(AND(E{r}="미흡",F{r}=""),"미흡 — 조치·지시 내용을 적으세요",'
            f'IF(AND(E{r}="이행",{cnt}>0),"② 세부 확인에 아니오 "&{cnt}&"건 — 결과를 다시 확인",'
            f'IF(AND(E{r}="해당없음",NOT({na_ok}),F{r}=""),"해당없음 사유를 오른쪽 칸에 적으세요",'
            f'IF(AND(E{r}="이행",D{r}=""),"확인한 서류를 적으면 증빙이 됩니다","✓")))))',
            f(9, color="595959"), al())
    dv = DataValidation(type="list", formula1='"이행,미흡,해당없음"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("E13:E19")

    r = 20
    put(ws, f"A{r}", "참고", f(9, True), al("center"), border=BOX)
    put(ws, f"B{r}", "지난 반기 미흡사항 조치 완료 여부", f(9, True), al(), border=BOX)
    put(ws, f"C{r}", "지난 점검에서 나온 미흡사항이 기한 안에 조치됐는가(③ 조치 기록으로 확인)", f(8), al(), border=BOX)
    put(ws, f"D{r}", None, f(9), al(), border=BOX)
    put(ws, f"E{r}", None, f(10, True), al("center"), border=BOX)
    put(ws, f"F{r}", None, f(9), al(v="top"), border=BOX)
    ws.row_dimensions[r].height = 36
    dv = DataValidation(type="list", formula1='"완료,미완료,없음"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("E20")
    put(ws, "G20", "='③ 조치 기록'!$A$26", f(9, color="595959"), al())

    merge(ws, "A21:D21", "결과 집계", font=f(9, True), align=al("center"), fill=HEAD_FILL)
    merge(ws, "E21:F21",
          '="이행 "&COUNTIF(E13:E19,"이행")&" · 미흡 "&COUNTIF(E13:E19,"미흡")&" · 해당없음 "&COUNTIF(E13:E19,"해당없음")'
          '&IF(COUNTBLANK(E13:E19)>0," · 미선택 "&COUNTBLANK(E13:E19),"")',
          font=f(10, True), align=al("center"))
    ws.row_dimensions[21].height = 20
    put(ws, "G21",
        '=IF(OR(C7="",E7="",E8=""),"",IF(AND(E8>=DATE(C7,IF(E7="상반기",1,7),1),E8<=DATE(C7,IF(E7="상반기",6,12),IF(E7="상반기",30,31))),"","점검일이 점검 대상 기간 밖입니다"))',
        f(9, True, "C00000"), al())

    put(ws, "A23", "3. 경영책임자 보고 및 조치 지시", f(11, True), al(wrap=False))
    merge(ws, "A24:F24",
          "위 반기 점검 결과를 보고받았습니다(직접 점검하지 않은 경우 점검이 끝난 뒤 지체 없이 보고받음). "
          "미흡 사항은 인력 배치, 예산 편성·집행, 교육 이행 지시 등 필요한 조치를 하도록 아래와 같이 지시합니다. "
          "(시행령 제4조제3·7호, 제5조제2항)",
          font=f(9), align=al())
    ws.row_dimensions[24].height = 40
    merge(ws, "A25:B26", "조치 지시 사항", font=f(9, True), align=al("center"), fill=HEAD_FILL)
    merge(ws, "C25:F26", None, font=f(9), align=al(v="top"))
    ws.row_dimensions[25].height = 26
    ws.row_dimensions[26].height = 26
    merge(ws, "A27:B27", "보고받은 날", font=f(9, True), align=al("center"), fill=HEAD_FILL)
    put(ws, "C27", None, f(10), al("center"), border=BOX, fmt="yyyy-mm-dd")
    put(ws, "D27", "점검자", f(9, True), al("center"), HEAD_FILL, BOX)
    merge(ws, "E27:F27", "(서명)", font=f(9, color="7F7F7F"), align=al("right"))
    merge(ws, "A28:B28", "경영책임자", font=f(9, True), align=al("center"), fill=HEAD_FILL)
    merge(ws, "C28:F28", "(서명)", font=f(9, color="7F7F7F"), align=al("right"))
    ws.row_dimensions[27].height = 30
    ws.row_dimensions[28].height = 30

    ws.merge_cells("A30:F30")
    put(ws, "A30",
        f"보존: 이 점검표와 확인한 서류는 이행한 날부터 5년간 보관(시행령 제13조, 소상공인 제외) · "
        f"근거: 중대재해 처벌 등에 관한 법률 시행령 제4조·제5조(대통령령 제35805호) · 확인일 {CHECKED} · SafePlum 실무용 보조양식",
        f(7, color="7F7F7F"), al())
    ws.row_dimensions[30].height = 22

    red = Font(name=FONT, size=10, bold=True, color="C00000")
    ws.conditional_formatting.add("E13:E19", FormulaRule(formula=['E13="미흡"'], font=red))
    ws.conditional_formatting.add("E20", FormulaRule(formula=['E20="미완료"'], font=red))
    ws.conditional_formatting.add("G13:G20", FormulaRule(formula=['AND(G13<>"✓",G13<>"")'], font=Font(name=FONT, size=9, color="C00000")))
    ws.conditional_formatting.add("G13:G20", FormulaRule(formula=['G13="✓"'], font=Font(name=FONT, size=11, bold=True, color="548235")))
    page(ws, "$A$1:$F$30")
    add_panel(ws, "I", 2, [("▶  ② 세부 확인으로 가기", "② 세부 확인"), ("▶  ③ 조치 기록으로 가기", "③ 조치 기록")])
    ws.freeze_panes = None

    # ---------- ② 세부 확인 ----------
    ws = s2
    for col, w in zip("ABCDEFGH", [4.5, 58, 19, 19, 9, 20, 2, 0]):
        if w:
            ws.column_dimensions[col].width = w
    ws.merge_cells("A1:F1")
    put(ws, "A1", "② 세부 확인 (선택) — 잘 모르겠는 항목만 질문별로 고르세요", f(13, True), al(wrap=False))
    ws.merge_cells("A2:F2")
    put(ws, "A2",
        "업종이 아니라 사업장에 실제 있는 작업·설비·규모에 따라 적용 여부가 정해집니다. '적용 대상'에 해당하지 않으면 '해당없음'을 고르세요. "
        "'아니오'가 있으면 ① 점검표 오른쪽 자동 확인 칸에 표시됩니다.",
        f(9, color="404040"), al())
    ws.row_dimensions[2].height = 30
    for col, h in zip("ABCDEF", ["항목", "확인할 것", "적용 대상", "확인 서류(예시)", "결과", "메모"]):
        put(ws, f"{col}4", h, f(9, True), al("center"), HEAD_FILL, BOX)
    r = 5
    cur = None
    first_data = None
    for no, text, scope, doc in DETAIL:
        if no != cur:
            cur = no
            it = ITEMS[no - 1]
            ws.merge_cells(f"A{r}:F{r}")
            put(ws, f"A{r}", f"{no}. {it[1]}  ({it[2]})", f(10, True), al(wrap=False), SEC_FILL)
            box(ws, f"A{r}:F{r}", SEC_FILL)
            ws.row_dimensions[r].height = 20
            r += 1
        first_data = first_data or r
        put(ws, f"A{r}", no, f(9), al("center"), border=BOX)
        put(ws, f"B{r}", text, f(9), al(), border=BOX)
        put(ws, f"C{r}", scope, f(8, color="404040" if scope != ALL else "7F7F7F"), al("center"), border=BOX)
        put(ws, f"D{r}", doc, f(8, color="404040"), al("center"), border=BOX)
        put(ws, f"E{r}", None, f(9, True), al("center"), border=BOX)
        put(ws, f"F{r}", None, f(8), al(), border=BOX)
        ws.row_dimensions[r].height = max(20, 12.5 * -(-len(text) // 31) + 7)
        r += 1
    last = r - 1
    assert last <= 70, last
    dv = DataValidation(type="list", formula1='"예,아니오,해당없음"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"E5:E{last}")
    ws.conditional_formatting.add(f"E5:E{last}", FormulaRule(formula=['E5="아니오"'], font=Font(name=FONT, size=9, bold=True, color="C00000")))
    ws.conditional_formatting.add(f"B5:D{last}", FormulaRule(formula=['$E5="해당없음"'], font=Font(name=FONT, color="A6A6A6")))
    r += 1
    ws.merge_cells(f"A{r}:F{r}")
    put(ws, f"A{r}",
        f'="응답 "&COUNTA(E5:E{last})&" / {len(DETAIL)} · 예 "&COUNTIF(E5:E{last},"예")&" · 아니오 "&COUNTIF(E5:E{last},"아니오")&" · 해당없음 "&COUNTIF(E5:E{last},"해당없음")',
        f(9, True), al("right"))
    ws.freeze_panes = "A5"
    page(ws, f"$A$1:$F${r}", fit_h=0)
    ws.print_title_rows = "4:4"
    add_panel(ws, "H", 2, [("▶  ① 점검표로 돌아가기", "① 점검표")])
    ws.column_dimensions["G"].width = 2

    # ---------- ③ 조치 기록 ----------
    ws = s3
    for col, w in zip("ABCDEFGHIJK", [4.5, 26, 28, 30, 13, 11, 11, 11, 10, 2, 0]):
        if w:
            ws.column_dimensions[col].width = w
    ws.merge_cells("A1:I1")
    put(ws, "A1", "③ 미흡 사항 조치 기록", f(13, True), al(wrap=False))
    ws.merge_cells("A2:I2")
    put(ws, "A2",
        "관계 법령 의무를 안 지킨 사실이 확인되면 인력 배치·예산 추가 편성·집행 등 조치를, 안 한 교육은 이행 지시·예산 확보를 해야 합니다"
        "(시행령 제5조제2항제2·4호). 이 기록이 '필요한 조치를 했다'는 증빙이 됩니다. 다음 반기 점검 때 완료 여부를 확인하세요.",
        f(9, color="404040"), al())
    ws.row_dimensions[2].height = 30
    heads = ["No", "점검 항목", "미흡 내용", "조치 내용(지시 사항)", "조치 구분", "담당", "완료 기한", "완료일", "상태"]
    for col, h in zip("ABCDEFGHI", heads):
        put(ws, f"{col}4", h, f(9, True), al("center"), HEAD_FILL, BOX)
    for i in range(20):
        r = 5 + i
        put(ws, f"A{r}", i + 1, f(9), al("center"), border=BOX)
        for col in "BCDEF":
            put(ws, f"{col}{r}", None, f(9), al(), border=BOX)
        for col in "GH":
            put(ws, f"{col}{r}", None, f(9), al("center"), border=BOX, fmt="yyyy-mm-dd")
        put(ws, f"I{r}",
            f'=IF(AND(B{r}="",C{r}="",D{r}=""),"",IF(H{r}<>"","완료",IF(G{r}="","기한 미정",IF(G{r}<TODAY(),"기한 지남","진행 중"))))',
            f(9, True), al("center"), border=BOX)
        ws.row_dimensions[r].height = 24
    dv = DataValidation(type="list", formula1="=목록!$A$1:$A$7", allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("B5:B24")
    dv = DataValidation(type="list", formula1="=목록!$B$1:$B$6", allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("E5:E24")
    dv = DataValidation(type="date", operator="greaterThan", formula1="44562", allow_blank=True,
                        showErrorMessage=True, error="날짜로 적으세요(예: 2026-12-31)")
    ws.add_data_validation(dv)
    dv.add("G5:H24")
    ws.conditional_formatting.add("I5:I24", FormulaRule(formula=['I5="기한 지남"'], font=Font(name=FONT, size=9, bold=True, color="C00000")))
    ws.conditional_formatting.add("I5:I24", FormulaRule(formula=['I5="완료"'], font=Font(name=FONT, size=9, color="7F7F7F")))
    ws.merge_cells("A26:I26")
    put(ws, "A26",
        '=IF(COUNTA(B5:D24)=0,"조치 기록 없음","조치 "&SUMPRODUCT(--(I5:I24<>""))&"건 · 완료 "&COUNTIF(I5:I24,"완료")&" · 진행 중 "&COUNTIF(I5:I24,"진행 중")&" · 기한 미정 "&COUNTIF(I5:I24,"기한 미정")&" · 기한 지남 "&COUNTIF(I5:I24,"기한 지남"))',
        f(9, True), al("right"))
    ws.freeze_panes = "A5"
    page(ws, "$A$1:$I$26", landscape=True)
    add_panel(ws, "K", 2, [("▶  ① 점검표로 돌아가기", "① 점검표")])
    ws.column_dimensions["J"].width = 2

    # ---------- 사용법·근거 ----------
    ws = s4
    for col, w in zip("ABCD", [4, 30, 78, 2]):
        ws.column_dimensions[col].width = w
    put(ws, "A1", "사용법과 법적 근거", f(14, True), al(wrap=False))
    row = 3

    def section(title):
        nonlocal row
        put(ws, f"A{row}", title, f(11, True), al(wrap=False))
        row += 1

    def line(a, b, c, bold_b=True, h=None, head=False):
        nonlocal row
        fill = HEAD_FILL if head else None
        put(ws, f"A{row}", a, f(9, head), al("center", "top"), fill, BOX)
        put(ws, f"B{row}", b, f(9, bold_b or head), al(v="top"), fill, BOX)
        put(ws, f"C{row}", c, f(9, head), al(v="top"), fill, BOX)
        if h:
            ws.row_dimensions[row].height = h
        row += 1

    section("이 양식으로 법적 기준을 채울 수 있나요")
    line("", "법이 요구하는 것", "이 양식에서 하는 곳", head=True)
    line("1", "반기 1회 이상 점검\n(영 제4조제3·5·7·8·9호, 제5조제2항제1·3호)",
         "① 점검표 7개 항목. 점검 대상 기간과 점검일을 적고, 점검일이 기간 밖이면 오른쪽에 경고가 나옵니다.", h=48)
    line("2", "점검 뒤 필요한 조치\n(영 제4조제3·7호, 제5조제2항제2·4호)",
         "① '미흡 내용 → 조치·지시' 칸과 '조치 지시 사항', ③ 조치 기록(담당·기한·완료일). 미흡인데 조치 칸이 비면 경고가 나옵니다.", h=36)
    line("3", "직접 점검하지 않으면 지체 없이 결과 보고\n(영 제5조제2항제1·3호)",
         "① 점검 방식(직접·위탁)과 '보고받은 날', 경영책임자 서명.", h=36)
    line("4", "이행 사항을 서면으로 작성해 5년간 보관\n(영 제13조)",
         "서명한 ① 점검표와 ③ 조치 기록, 확인한 서류(위험성평가표·평가표·회의록 등)를 이행한 날부터 5년간 보관하세요. 소상공인은 제외됩니다.", h=36)
    line("※", "법정 서식",
         "중대재해처벌법에는 정해진 점검표 서식이 없습니다. 이 양식은 시행령 제4조·제5조 문구를 점검 항목으로 옮긴 것이며, "
         "법적 효과는 서식이 아니라 실제로 점검했는지, 무엇을 확인했는지, 미흡한 것을 조치했는지로 판단됩니다. "
         "그래서 '확인한 서류·근거' 칸을 꼭 채우고, 결과만 고르고 끝내지 마세요.", h=58)
    row += 1

    section("사용 순서")
    steps = [
        ("① 점검 개요 적기", "사업장명·경영책임자·점검 연도·반기·점검일·점검자를 적습니다. 점검 대상 기간은 자동으로 나옵니다."),
        ("7개 항목 점검", "항목마다 확인한 서류를 적고 결과(이행·미흡·해당없음)를 고릅니다. 잘 모르겠는 항목은 ② 세부 확인에서 질문별로 확인합니다(선택)."),
        ("미흡 항목 조치", "① 오른쪽 칸에 미흡 내용과 조치·지시를 짧게 적고, 자세한 것은 ③ 조치 기록에 담당·기한과 함께 적습니다."),
        ("경영책임자 보고·서명", "① 점검표를 인쇄해 보고하고, 조치 지시 사항·보고받은 날·서명을 받습니다."),
        ("보관과 다음 반기 확인", "증빙과 함께 5년간 보관합니다. 다음 반기에는 ① '참고' 줄에서 지난 미흡사항 조치 완료 여부를 확인합니다."),
    ]
    for i, (b, c) in enumerate(steps, 1):
        line(str(i), b, c, h=30)
    row += 1

    section("꼭 알아 둘 점")
    notes = [
        ("적용 대상", "상시근로자 5명 이상 사업·사업장(중대재해처벌법 제3조). 50명 미만 사업장도 2024. 1. 27.부터 적용됩니다.", 24),
        ("반기", "상반기(1. 1.~6. 30.)와 하반기(7. 1.~12. 31.)에 각각 1회 이상 점검하는 방식이 일반적입니다.", 24),
        ("업종 구분을 두지 않은 이유", "휴게시설·안전검사·고객응대근로자 보호 같은 의무는 업종이 아니라 사업장 규모·설비·작업에 따라 적용됩니다. "
         "그래서 ② 세부 확인은 업종별로 나누지 않고 질문마다 '적용 대상'을 적었습니다. 업종에 맞춘 상세 점검은 상세형 패키지(제조·건설·서비스)를 쓰세요.", 44),
        ("위험성평가로 갈음", "위험성평가 절차를 마련하고 그 절차대로 위험성평가를 하게 해 결과를 보고받으면 1번 항목의 점검을 한 것으로 봅니다(영 제4조제3호 단서). "
         "다만 대법원은 이 경우에도 점검 결과에 따른 '필요한 조치'는 따로 해야 한다고 보았습니다(대법원 2026. 10. 20. 선고 2026도7102 판결). 개선 조치를 ③에 남기세요.", 44),
        ("의견 청취 갈음", "산업안전보건위원회나 도급 협의체에서 안전·보건을 논의하거나 심의·의결했다면 종사자 의견을 들은 것으로 봅니다(영 제4조제7호 단서).", 30),
        ("위탁 점검", "6번·7번은 관계 법령에 따라 지정된 기관 등에 맡겨 점검할 수 있습니다. 이때는 점검이 끝난 뒤 지체 없이 결과를 보고받아야 합니다(영 제5조제2항제1·3호).", 30),
        ("안전보건총괄책임자", "관계수급인 근로자를 포함한 상시근로자 100명(선박 및 보트 건조업·1차 금속 제조업·토사석 광업은 50명) 이상이거나 총공사금액 20억원 이상 건설업이면 지정 대상이고, 2번 평가 대상에 들어갑니다(산업안전보건법 시행령 제52조).", 44),
        ("이 표가 다루지 않는 것", "목표·경영방침 설정, 전담조직, 예산 편성·집행, 전문인력 배치(영 제4조제1·2·4·6호)는 반기 점검 대상이 아니라 갖춰 두어야 하는 의무입니다. 연 1회 이상 따로 확인하세요.", 30),
    ]
    for b, c, h in notes:
        line("•", b, c, h=h)
    row += 1

    section("반기 점검 7개 항목 — 시행령 문구 요약")
    line("No", "항목 (근거)", "법령이 요구하는 것", head=True)
    law = [
        "유해·위험요인 확인·개선 업무절차에 따라 확인·개선이 이루어지는지 반기 1회 이상 점검한 후 필요한 조치",
        "안전보건관리책임자등에게 권한과 예산을 주고, 업무를 충실히 수행하는지 평가기준에 따라 반기 1회 이상 평가·관리",
        "종사자 의견 청취 절차에 따라 의견을 듣고, 재해 예방에 필요한 개선방안을 마련해 이행하는지 반기 1회 이상 점검한 후 필요한 조치",
        "중대산업재해 발생·급박한 위험 대비 매뉴얼(작업 중지·대피·위험요인 제거, 구호, 추가 피해방지)에 따라 조치하는지 반기 1회 이상 점검",
        "도급·용역·위탁 시 수급인 평가기준·절차, 관리비용 기준, (건설업·조선업) 공사·건조기간 기준에 따라 이루어지는지 반기 1회 이상 점검",
        "안전·보건 관계 법령 의무 이행 여부를 반기 1회 이상 점검(위탁 시 결과 보고), 미이행 시 인력 배치·예산 추가 편성·집행 등 조치",
        "의무적으로 실시해야 하는 유해·위험작업 안전·보건교육 실시 여부를 반기 1회 이상 점검(위탁 시 결과 보고), 미실시 교육은 지체 없이 이행 지시·예산 확보",
    ]
    for (no, name, basis, *_), t in zip(ITEMS, law):
        line(str(no), f"{name}\n({basis})", t, h=36)
    row += 1

    section("확인한 원문과 참고 자료")
    refs = [
        ("법령 원문", "중대재해 처벌 등에 관한 법률 시행령 제4조·제5조·제13조(대통령령 제35805호, 2025. 10. 1. 시행) — 국가법령정보센터(law.go.kr)"),
        ("관련 법령", "산업안전보건법·시행령·시행규칙, 산업안전보건기준에 관한 규칙(② 세부 확인에 조문 표시)"),
        ("해설 자료", "고용노동부 「중대재해처벌법 해설」, 안전보건공단 「안전보건관리체계 가이드북」 — 고용노동부·안전보건공단 누리집"),
        ("판례", "대법원 2026. 10. 20. 선고 2026도7102 판결(위험성평가 간주와 별도의 조치 의무)"),
    ]
    for b, c in refs:
        line("•", b, c, h=30)
    row += 1
    ws.merge_cells(f"A{row}:C{row}")
    put(ws, f"A{row}",
        f"이 양식은 SafePlum(safeplum.com)이 법령 원문을 기준으로 만든 실무용 보조양식입니다(확인일 {CHECKED}). "
        "법적 판단이 필요하면 관할 지방고용노동관서나 전문가와 확인하세요.",
        f(8, color="7F7F7F"), al())
    ws.row_dimensions[row].height = 26
    page(ws, f"$A$1:$C${row}", fit_h=0)

    wb.active = 0
    wb.properties.creator = "SafePlum"
    wb.properties.title = "중대재해 반기 이행점검표 — 간편형"
    wb.properties.lastModifiedBy = "SafePlum"
    wb.save(OUT)
    print("saved", OUT, "detail rows", len(DETAIL))


if __name__ == "__main__":
    build()
