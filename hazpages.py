"""업종별·재해형태별 위험요인 공개 페이지 (2026-12-20, 레드팀 A-02)

data/hazards.json(안전 원스톱·TBM·위험성평가 작성기가 함께 쓰는 위험요인 목록)을
검색에 잡히는 정적 페이지로 만든다. 서버·외부 호출 없음.

  tools/hazards/                 모아 보기(업종·재해형태 목록)
  tools/hazards/{업종}/           업종 하나 — 재해형태별 표 + '이 업종으로 위험성평가 시작'(원스톱 ?g=)
  tools/hazards/type/{재해형태}/   재해형태 하나 — 업종별 표

관련 조문은 재해형태별 대표 조문(안전 원스톱 TYPE_MAP 과 같은 조문)이며, 조문 제목은 data/lawtext/krule.json 원문에서 읽는다.
원문에 없는 조문은 링크를 만들지 않는다(빌드 경고).
"""
import json
import re
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent

GROUP_SLUG = {
    "공통": "common", "식품가공": "food-processing", "육가공": "meat-processing", "실험실": "laboratory",
    "품질검사": "quality-inspection", "폐수처리": "wastewater", "밀폐공간": "confined-space", "환경관리": "environment",
    "농장": "farm", "축사": "livestock-barn", "물류": "logistics", "창고": "warehouse", "설비": "equipment",
    "전기": "electrical", "정비": "maintenance", "건설": "construction", "고소작업": "work-at-height",
    "제조": "manufacturing", "기계가공": "machining", "시설관리": "facility", "조경": "landscaping",
}
TYPE_SLUG = {
    "추락": "fall", "끼임": "caught-in", "화학물질": "chemical", "충돌": "collision", "질식": "asphyxiation",
    "낙하": "falling-object", "비래": "flying-object", "전도": "slip-trip", "감전": "electric-shock",
    "절단·베임": "cut", "화상": "burn", "근골격계": "musculoskeletal", "화재": "fire", "한랭": "cold",
    "무너짐": "collapse", "이상온도": "heat", "폭발": "explosion",
}
# 재해형태별 대표 조문(산업안전보건기준에 관한 규칙) — apps/onestop.html TYPE_MAP 과 같은 조문
TYPE_LAW = {
    "추락": ["제42조", "제43조"], "끼임": ["제87조", "제92조"], "절단·베임": ["제32조"], "충돌": ["제98조"],
    "낙하": ["제14조"], "비래": ["제14조"], "전도": ["제3조"], "무너짐": ["제339조"],
    "감전": ["제301조", "제304조"], "화재": ["제241조"], "폭발": ["제232조"], "화학물질": ["제450조"],
    "질식": ["제619조의2", "제620조"], "근골격계": ["제663조", "제666조"], "한랭": ["제563조"],
    "이상온도": ["제562조"], "화상": ["제32조"], "부상": ["제32조"],
}
# 업종 소개 한 줄(검색 결과 설명·첫 문단용). 사실 주장 없이 다루는 작업 범위만 적는다
GROUP_DESC = {
    "공통": "업종과 상관없이 어느 사업장에서나 나오는 위험요인",
    "식품가공": "세척·절단·가열·포장 설비를 쓰는 식품 제조 작업",
    "육가공": "도축·발골·절단·냉장 보관 등 육류 가공 작업",
    "실험실": "시약·가스·분석 장비를 다루는 실험·연구 작업",
    "품질검사": "시료 채취·검사 장비·측정 작업",
    "폐수처리": "폐수·오수 처리 설비와 약품 투입, 수조 점검 작업",
    "밀폐공간": "탱크·맨홀·집수조·피트 등 밀폐공간 출입 작업",
    "환경관리": "대기·수질 측정기, 폐기물 보관·처리 작업",
    "농장": "농기계·비료·농약을 다루는 농작업",
    "축사": "가축 사육·사료 급여·분뇨 처리 작업",
    "물류": "지게차·컨베이어·상하차 등 물류 작업",
    "창고": "랙 적재·피킹·보관 작업",
    "설비": "생산 설비 운전과 점검 작업",
    "전기": "수배전반·분전반·전기 설비 작업",
    "정비": "기계 정비·수리·교체 작업",
    "건설": "건설 현장의 공종별 작업",
    "고소작업": "사다리·비계·고소작업대 등 높은 곳 작업",
    "제조": "프레스·사출·조립 등 제조 공정 작업",
    "기계가공": "선반·밀링·연삭 등 기계 가공 작업",
    "시설관리": "건물 설비·청소·보수 등 시설관리 작업",
    "조경": "예초·전정·수목 관리 등 조경 작업",
}
LEVEL_ORDER = {"상": 0, "중": 1, "하": 2}

CSS = """<style>
.hz-cta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:14px 0 4px}
.hz-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 18px}
.hz-chips a{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:5px 11px;font-size:14px;text-decoration:none;color:inherit;background:var(--surface)}
.hz-chips a:hover{border-color:var(--brand,#5b3f8f)}
.hz-chips small{color:var(--muted,#667);margin-left:3px}
.hz-sec{margin:26px 0 8px;scroll-margin-top:80px}
.hz-sec h2{font-size:19px;margin:0 0 4px}
.hz-law{font-size:13.5px;color:var(--muted,#556);margin:0 0 8px}
.hz-t{width:100%;border-collapse:collapse;font-size:14.5px}
.hz-t th,.hz-t td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}
.hz-t thead th{background:var(--surface-2);font-weight:700}
.hz-t td.hz-lv{white-space:nowrap;text-align:center;width:64px}
.hz-lv b{font-weight:700}
.hz-lv-상 b{color:#b42318}
.hz-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin:10px 0 22px}
.hz-card{display:block;border:1px solid var(--line);border-radius:var(--r-lg,12px);padding:12px 14px;text-decoration:none;color:inherit;background:var(--surface)}
.hz-card:hover{border-color:var(--brand,#5b3f8f)}
.hz-card b{display:block;font-size:16px;margin-bottom:3px}
.hz-card span{font-size:13px;color:var(--muted,#667)}
@media (max-width:640px){
  .hz-t thead{display:none}
  .hz-t,.hz-t tbody,.hz-t tr,.hz-t td{display:block;width:100%}
  .hz-t tr{border:1px solid var(--line);border-radius:10px;margin:0 0 10px;padding:8px 10px}
  .hz-t td{border:0;padding:3px 0}
  .hz-t td.hz-lv{text-align:left;width:auto}
  .hz-t td::before{content:attr(data-h);display:block;font-size:12px;color:var(--muted,#667);font-weight:700}
}
@media print{.hz-cta,.hz-chips,.hz-grid,.no-print{display:none!important}}
</style>"""


def _e(s):
    return escape(str(s), quote=True)


def _krule_titles():
    try:
        d = json.loads((ROOT / "data" / "lawtext" / "krule.json").read_text(encoding="utf-8"))
    except Exception:
        return {}
    return {a["jo"]: a.get("title", "") for a in d.get("articles", []) if a.get("jo")}


def _slug_of_jo(jo):
    m = re.match(r"제(\d+)조(?:의(\d+))?", jo)
    return m.group(1) + (f"-{m.group(2)}" if m.group(2) else "") if m else ""


def build(hazards, page, site, write, warn=print):
    """hazards: {'groups': [...], 'items': [...]} / page·write: build.py 의 것"""
    items = [x for x in hazards.get("items", []) if x.get("risk") and x.get("group")]
    titles = _krule_titles()
    missing = [g for g in {x["group"] for x in items} if g not in GROUP_SLUG]
    if missing:
        warn(f"위험요인 페이지: 주소(slug)가 없는 업종 {missing} — hazpages.py GROUP_SLUG 에 추가해야 페이지가 생김")

    def law_html(t, rel):
        out = []
        for jo in TYPE_LAW.get(t, []):
            ttl = titles.get(jo)
            if ttl is None:
                warn(f"위험요인 페이지: 안전보건규칙 {jo} 가 data/lawtext/krule.json 에 없음 — 링크 생략")
                continue
            out.append(f'<a href="{rel}laws/krule/{_slug_of_jo(jo)}/">{_e(jo)}({_e(ttl)})</a>')
        return f'<p class="hz-law">관련 조문(참고): 산업안전보건기준에 관한 규칙 {" · ".join(out)}</p>' if out else ""

    def sort_items(xs):
        return sorted(xs, key=lambda x: (LEVEL_ORDER.get(x.get("level"), 3), x["risk"]))

    def table(xs):
        rows = []
        for x in xs:
            lv = x.get("level") if x.get("level") in LEVEL_ORDER else "중"
            rows.append(f'<tr><td data-h="위험요인">{_e(x["risk"])}</td><td class="hz-lv hz-lv-{lv}" data-h="위험성"><b>{lv}</b></td><td data-h="감소대책">{_e(x.get("measure", ""))}</td></tr>')
        return ('<table class="hz-t"><thead><tr><th scope="col">위험요인</th><th scope="col">위험성</th><th scope="col">감소대책</th></tr></thead>'
                f'<tbody>{"".join(rows)}</tbody></table>')

    note = ('<p class="src-note">SafePlum 안전 원스톱·TBM 일지·위험성평가서 작성기가 함께 쓰는 위험요인 목록에서 뽑았습니다. '
            '위험성(상·중·하)은 일반적인 정도를 표시한 것으로, 실제 가능성·중대성은 우리 사업장 작업을 보고 평가합니다. '
            '관련 조문은 재해형태별 대표 조문이며, 작업에 따라 다른 조문이 더 맞을 수 있습니다.</p>')

    by_group, by_type = {}, {}
    for x in items:
        by_group.setdefault(x["group"], []).append(x)
        by_type.setdefault(x.get("type") or "기타", []).append(x)
    groups = [g for g in hazards.get("groups", []) if g in by_group and g in GROUP_SLUG]
    type_pages = [t for t in sorted(by_type, key=lambda t: -len(by_type[t])) if t in TYPE_SLUG and len(by_type[t]) >= 3]

    def cta(rel, g=None):
        start = f'{rel}tools/onestop/' + (f'?g={_e(g)}' if g and g != "공통" else "")
        label = f"'{_e(g)}' 업종으로 위험성평가 시작" if g and g != "공통" else "안전 원스톱으로 위험성평가 시작"
        return (f'<div class="hz-cta no-print"><a class="btn" href="{start}">{label}</a>'
                f'<a class="btn btn-ghost" href="{rel}tools/tbm/">TBM 일지</a>'
                f'<a class="btn btn-ghost" href="{rel}tools/risk-guide/">위험성평가 처음이라면</a></div>'
                '<p class="hint">원스톱에서 작업명을 적고 \'위험요인 자동 찾기\'를 누르면 이 목록에서 맞는 요인이 평가표에 들어갑니다. 가입·키 없이 무료이고, 입력한 내용은 이 기기에만 저장됩니다.</p>')

    def phead(rel, crumbs, last, h1, lead):
        cr = "".join(f'<a href="{h}">{_e(t)}</a><span>/</span>' for t, h in crumbs)
        return f'<section class="phead"><div class="wrap"><p class="crumbs"><a href="{rel}">홈</a><span>/</span>{cr}{_e(last)}</p><h1>{_e(h1)}</h1><p>{_e(lead)}</p></div></section>'

    def group_cards(rel):
        cards = []
        for g in groups:
            xs = by_group[g]
            top = sorted({x.get("type") for x in xs}, key=lambda t: -sum(1 for y in xs if y.get("type") == t))[:3]
            cards.append(f'<a class="hz-card" href="{rel}tools/hazards/{GROUP_SLUG[g]}/"><b>{_e(g)} <small>{len(xs)}</small></b><span>{_e(" · ".join(top))}</span></a>')
        return f'<div class="hz-grid">{"".join(cards)}</div>'

    def type_chips(rel, counts=None, anchor=False):
        out = []
        for t in type_pages if not counts else [t for t in counts]:
            n = counts[t] if counts else len(by_type[t])
            href = f"#t-{TYPE_SLUG.get(t, 'etc')}" if anchor else f"{rel}tools/hazards/type/{TYPE_SLUG[t]}/"
            out.append(f'<a href="{href}">{_e(t)}<small>{n}</small></a>')
        return f'<nav class="hz-chips" aria-label="재해형태">{"".join(out)}</nav>'

    # ---- 모아 보기
    rel = "../../"
    n_all = len(items)
    body = (CSS + phead(rel, [("무료 도구", f"{rel}tools/")], "업종별 위험요인",
                       "업종별 위험요인·감소대책 모음",
                       f"업종 {len(groups)}개, 위험요인 {n_all}가지를 재해형태별로 정리했습니다. 위험성평가표와 TBM에 옮겨 쓸 예시로 보고, 우리 현장 작업에 맞게 고쳐 쓰세요.")
            + f'<div class="wrap" style="padding-bottom:48px">{cta(rel)}'
            + '<h2 class="h-sm" style="margin-top:22px">업종으로 찾기</h2>' + group_cards(rel)
            + '<h2 class="h-sm">재해형태로 찾기</h2>' + type_chips(rel)
            + note + "</div>")
    write("tools/hazards/index.html", page(site, rel, "tools/hazards/", "업종별 위험요인·감소대책 모음 (위험성평가 예시)", body,
          desc=f"식품가공·물류·건설·정비 등 {len(groups)}개 업종의 위험요인 {n_all}가지와 감소대책을 재해형태별로 정리. 위험성평가·TBM 예시로 쓰고 안전 원스톱에서 평가표까지 무료로 작성.",
          active="tools/"))

    # ---- 업종별
    rel = "../../../"
    for g in groups:
        xs = by_group[g]
        types = sorted({x.get("type") or "기타" for x in xs}, key=lambda t: (-sum(1 for y in xs if (y.get("type") or "기타") == t), t))
        counts = {t: sum(1 for y in xs if (y.get("type") or "기타") == t) for t in types}
        hi = sum(1 for x in xs if x.get("level") == "상")
        secs = []
        for t in types:
            sx = sort_items([x for x in xs if (x.get("type") or "기타") == t])
            more = f' <a class="hint" href="{rel}tools/hazards/type/{TYPE_SLUG[t]}/">다른 업종의 {_e(t)} 위험 →</a>' if t in type_pages else ""
            secs.append(f'<section class="hz-sec" id="t-{TYPE_SLUG.get(t, "etc")}"><h2>{_e(t)} <small class="hint">{len(sx)}가지</small></h2>{law_html(t, rel)}{table(sx)}<p class="hint" style="margin-top:6px">{more}</p></section>')
        common_link = "" if g == "공통" else (f'<p>업종과 상관없이 나오는 미끄러짐·보호구·정리정돈 같은 위험은 <a href="{rel}tools/hazards/common/">모든 업종 공통 위험요인</a>에 모아 두었습니다. 안전 원스톱은 공통 요인도 함께 찾아 줍니다.</p>')
        others = "".join(f'<a href="{rel}tools/hazards/{GROUP_SLUG[o]}/">{_e(o)}<small>{len(by_group[o])}</small></a>' for o in groups if o != g)
        title_g = "모든 업종 공통" if g == "공통" else g
        lead = f"{GROUP_DESC.get(g, g + ' 작업')}에서 자주 나오는 위험요인 {len(xs)}가지(위험성 '상' {hi}가지)와 감소대책입니다. 위험성평가표·TBM에 옮겨 쓸 때는 우리 현장 작업에 맞게 고치세요."
        body = (CSS + phead(rel, [("무료 도구", f"{rel}tools/"), ("업종별 위험요인", f"{rel}tools/hazards/")], title_g,
                            f"{title_g} 위험요인과 감소대책 {len(xs)}가지", lead)
                + f'<div class="wrap" style="padding-bottom:48px">{cta(rel, g)}'
                + type_chips(rel, counts, anchor=True) + "".join(secs) + common_link
                + f'<h2 class="h-sm" style="margin-top:28px">다른 업종</h2><nav class="hz-chips" aria-label="다른 업종">{others}</nav>'
                + note + "</div>")
        top = " · ".join(types[:4])
        write(f"tools/hazards/{GROUP_SLUG[g]}/index.html",
              page(site, rel, f"tools/hazards/{GROUP_SLUG[g]}/", f"{title_g} 위험요인·감소대책 {len(xs)}가지 (위험성평가 예시)", body,
                   desc=f"{title_g} 작업 위험요인 {len(xs)}가지와 감소대책({top} 등)을 재해형태별로 정리. 관련 조문과 함께 보고 안전 원스톱에서 위험성평가표를 무료로 작성.",
                   active="tools/"))

    # ---- 재해형태별
    rel = "../../../../"
    for t in type_pages:
        xs = by_type[t]
        gs = [g for g in groups if any(x["group"] == g for x in xs)]
        secs = []
        for g in gs:
            sx = sort_items([x for x in xs if x["group"] == g])
            secs.append(f'<section class="hz-sec"><h2><a href="{rel}tools/hazards/{GROUP_SLUG[g]}/">{_e("모든 업종 공통" if g == "공통" else g)}</a> <small class="hint">{len(sx)}가지</small></h2>{table(sx)}</section>')
        others = "".join(f'<a href="{rel}tools/hazards/type/{TYPE_SLUG[o]}/">{_e(o)}<small>{len(by_type[o])}</small></a>' for o in type_pages if o != t)
        hi = sum(1 for x in xs if x.get("level") == "상")
        body = (CSS + phead(rel, [("무료 도구", f"{rel}tools/"), ("업종별 위험요인", f"{rel}tools/hazards/")], t,
                            f"{t} 위험요인과 감소대책 — 업종별 {len(xs)}가지",
                            f"{len(gs)}개 업종에서 나오는 {t} 위험요인 {len(xs)}가지(위험성 '상' {hi}가지)를 업종별로 정리했습니다.")
                + f'<div class="wrap" style="padding-bottom:48px">{law_html(t, rel)}{cta(rel)}' + "".join(secs)
                + f'<h2 class="h-sm" style="margin-top:28px">다른 재해형태</h2><nav class="hz-chips" aria-label="다른 재해형태">{others}</nav>'
                + note + "</div>")
        write(f"tools/hazards/type/{TYPE_SLUG[t]}/index.html",
              page(site, rel, f"tools/hazards/type/{TYPE_SLUG[t]}/", f"{t} 위험요인·감소대책 업종별 {len(xs)}가지", body,
                   desc=f"{t} 재해를 부르는 위험요인 {len(xs)}가지와 감소대책을 {', '.join(gs[:4])} 등 업종별로 정리. 관련 안전보건규칙 조문과 위험성평가 예시.",
                   active="tools/"))
    return {"groups": len(groups), "types": len(type_pages), "items": n_all}
