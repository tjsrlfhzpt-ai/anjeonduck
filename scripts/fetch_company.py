#!/usr/bin/env python3
"""회사 자체 채용 홈페이지 → data/cojobs.json (운영자가 요청할 때만 실행: .github/workflows/collect-jobs.yml).

대상: data/career_sites.json 의 sites(확인을 마친 회사) — 회사가 채용 솔루션 '그리팅'으로 직접 운영하는 채용 홈페이지
      (https://<slug>.career.greetinghr.com). 목록 페이지에 들어 있는 공고 목록(JSON)만 읽는다.
      candidates 는 채용 홈페이지가 있는지 알아보는 후보다. 응답한 회사 이름·공고 수를 로그에만 남기고 게시하지 않는다.

원칙
- 회사가 스스로 공개한 채용 홈페이지만 읽는다(채용 플랫폼의 공고 데이터베이스는 읽지 않는다).
- 수집은 요청이 있을 때만, 회사당 목록 페이지 1쪽만 요청한다. robots.txt 가 막은 지원서 제출 경로(/o/*/apply 등)는 요청하지 않는다.
- 공고 본문·급여·연락처는 옮기지 않는다. 제목·회사·근무지·경력·고용형태·마감일과 원문 링크만 저장한다.
- 한 회사가 실패해도 나머지는 계속한다. 전부 실패하면 기존 파일을 그대로 둔다.
"""
import datetime as dt
import importlib.util
import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data"   # 요청할 때만 수집하므로 결과를 저장소에 남긴다(data/cojobs.json)
TODAY = (dt.datetime.utcnow() + dt.timedelta(hours=9)).date()   # 수집은 GitHub Actions(UTC)에서 돈다 — 한국 날짜 기준
UA = "Mozilla/5.0 (compatible; SafePlumJobs/1.0; +https://safeplum.com/jobs/)"

_sp = importlib.util.spec_from_file_location("w24", Path(__file__).with_name("fetch_work24.py"))
w24 = importlib.util.module_from_spec(_sp)
_sp.loader.exec_module(w24)

# 직군(occupation) 이름으로 안전 직무를 알아볼 때 쓰는 기준 — 제목에 '안전'이 없어도 직군이 환경안전·EHS면 넣는다
OCC_RE = re.compile(r"안전|EHS|HSE|\bSHE\b|Safety", re.I)
OCC_EXCLUDE_RE = re.compile(r"식품\s*안전|정보\s*보안|보안|품질|안전성\s*(평가|시험)|독성|비임상", re.I)   # 비임상 독성(안전성)시험 연구는 산업안전이 아니다
# 제목만 보고 빼는 공고: 추천 채용·인재풀 안내, 업무 보조, 온라인 서비스의 Trust & Safety(이용자 보호 직무),
# 자동차 기능안전(SOTIF·Functional/AI Safety), 의약품 안전관리책임자(RA)·약물감시 — 산업안전 직무가 아님
TITLE_EXCLUDE_RE = re.compile(r"주차|교통\s*운영|추천\s*채용|인재\s*(풀|pool|DB)|업무\s*보조|\[Assistant\]|Trust\s*(&|and)\s*Safety|식품\s*안전|SOTIF|기능\s*안전|Functional\s*Safety|AI\s*Safety|안전관리책임자\s*\(RA\)|약물\s*감시|Pharmacovigilance|"
                              r"샤시\s*안전|Chassis\s*/?\s*Safety|(안전|Safety)\s*BU\b|충돌\s*안전|능동\s*안전|수동\s*안전|에어백|ADAS|독성\s*(팀|시험|연구)|비임상"
                              r"|Safety\s*Promotion|안전\s*증진|항공\s*안전|운항\s*안전|비행\s*안전|Flight\s*Safety", re.I)   # 자동차 제품 안전(샤시·안전 사업부 등)·항공안전(SMS 안전증진)은 산업안전이 아니다


def warn(msg):
    print("  경고:", msg, file=sys.stderr)


def get(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ko"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def openings_of(html):
    """그리팅 채용 홈페이지 HTML → (회사 이름, 공고 목록). 구조가 다르면 (이름, None)."""
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return "", None
    try:
        pp = json.loads(m.group(1))["props"]["pageProps"]
    except (ValueError, KeyError):
        return "", None
    name, ops = "", None
    for q in (pp.get("dehydratedState") or {}).get("queries", []):
        key, data = q.get("queryKey") or [], (q.get("state") or {}).get("data")
        if key[:2] == ["publicCareer", "getCareerBaseInfo"] and isinstance(data, dict):
            name = ((data.get("workspace") or {}).get("name") or "").strip()
        if key and key[0] == "openings" and isinstance(data, list):
            ops = data
    return name, ops


def positions(o):
    return ((o.get("openingJobPosition") or {}).get("openingJobPositions")) or []


# 제목에 안전 직무 말이 없고(위 JOB_RE 통과 못 함) 다른 직무 이름만 있으면 직군 표시와 상관없이 뺀다
OTHER_JOB_TITLE_RE = re.compile(r"생산\s*(관리|기술|직|팀)|공정\s*기술|품질\s*(관리|보증)|영업|마케팅|회계|재무|구매|설계|연구\s*개발|R&D|인사\s*(팀|담당)|물류\s*관리|설비\s*보전", re.I)


def is_safety(o):
    title = o.get("title") or ""
    if w24.EXCLUDE_RE.search(title) or TITLE_EXCLUDE_RE.search(title):
        return False
    if w24.JOB_RE.search(title):
        return True
    if OTHER_JOB_TITLE_RE.search(title):
        return False   # 제목이 다른 직무(생산관리 등)인데 직군만 '안전'으로 잘못 걸린 공고(2026-12-16 에스피네이처 생산관리)
    occ = " ".join(str(((p.get("workspaceOccupation") or {}).get("occupation")) or "") + " " + str(((p.get("workspaceJob") or {}).get("job")) or "") for p in positions(o))
    return bool(OCC_RE.search(occ)) and not OCC_EXCLUDE_RE.search(occ) and not OCC_EXCLUDE_RE.search(title)


def kst_date(iso):
    """'2026-12-31T14:59:59Z' → 한국 날짜 '2026-12-31'."""
    try:
        t = dt.datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
    except ValueError:
        return ""
    return (t + dt.timedelta(hours=9)).date().isoformat()


def career_of(ps):
    kinds, lo = set(), None
    for p in ps:
        c = p.get("jobPositionCareer") or {}
        t = c.get("careerType")
        if t:
            kinds.add(t)
        if isinstance(c.get("careerFrom"), int):
            lo = c["careerFrom"] if lo is None else min(lo, c["careerFrom"])
    new, exp = "NEW_COMER" in kinds, "EXPERIENCED" in kinds
    n = f" {lo}년↑" if lo else ""
    if new and exp:
        return "신입·경력", "신입·경력" + n
    if new:
        return "신입", "신입"
    if exp:
        return "경력", "경력" + n
    return "경력무관", "원문 확인"


def emp_of(ps):
    kinds = {((p.get("jobPositionEmployment") or {}).get("employmentType")) for p in ps} - {None}
    if not kinds:
        return "정규직", "고용형태는 원문 확인"
    if kinds <= {"FULL_TIME_WORKER"}:
        return "정규직", ""
    if any("INTERN" in k for k in kinds):
        return "계약직", "인턴"
    return "계약직", "" if not ("FULL_TIME_WORKER" in kinds) else "정규직·계약직"


def place_of(ps):
    for p in ps:
        pl = p.get("workspacePlace") or {}
        addr = (pl.get("place") or "").strip()
        if addr:
            return addr
    return ""


def norm_addr(addr):
    addr = re.sub(r"^대한민국\s*", "", addr)
    tk = addr.split()
    if tk:
        tk[0] = w24.SIDO.get(tk[0], tk[0])
    return " ".join(tk)


# 시 이름(행정구역 '시' 생략형) — 제목 대괄호의 근무지 판별용
KR_CITIES = set("""서울 부산 대구 인천 광주 대전 울산 세종 제주 서귀포 수원 성남 의정부 안양 부천 광명 평택 동두천 안산 고양 과천 구리 남양주 오산 시흥 군포 의왕 하남 용인 파주 이천 안성 김포 화성 양주 포천 여주 춘천 원주 강릉 동해 태백 속초 삼척 청주 충주 제천 천안 공주 보령 아산 서산 논산 계룡 당진 전주 군산 익산 정읍 남원 김제 목포 여수 순천 나주 광양 포항 경주 김천 안동 구미 영주 영천 상주 문경 경산 창원 진주 통영 사천 김해 밀양 거제 양산 음성 진천 칠곡 울진 고성 함안 창녕 영암 해남 서천 예산 홍성 태안 횡성 평창 홍천 철원 가평 양평 연천""".split())


FOREIGN_RE = re.compile(r"포르투갈|베트남|미국|중국|대만|튀르키예|터키|폴란드|헝가리|말레이시아|인도네시아|멕시코|독일|스페인|일본|캐나다|영국|프랑스|브라질|태국|필리핀|싱가포르|호주|체코|슬로바키아|루마니아|Portugal|Vietnam|USA|China|Taiwan|Poland|Hungary|Mexico|Germany", re.I)


def bracket_place(title):
    """제목 맨 앞 '[여수] ...'·'[대전공장] ...'처럼 근무지만 적은 대괄호 표기 → 지역 이름(아니면 빈 문자열)."""
    m = re.match(r"\s*\[([^\]]{2,20})\]", title or "")
    if not m:
        return ""
    t = re.sub(r"\s*(공장|사업장|사업소|지사|본사|센터|연구소|현장)$", "", m.group(1).strip())
    places = set(GH_PLACES) | KR_CITIES | set(w24.SIDO.values()) | set(w24.SIDO)
    if t in places or re.fullmatch(r"[가-힣]{1,4}(시|군|구)", t) or re.fullmatch(r"(수도|충청|호남|영남|강원|제주|동남|중부)권|전국", t):
        return t   # [수도권]·[전국]처럼 넓은 지역을 적은 표기도 근무지다(회사 이름으로 읽지 않는다)
    return ""


def bracket_company(title, site):
    """그룹 채용 홈페이지의 '[동국씨엠] 안전환경 ...' 같은 제목에서 실제 회사 이름을 꺼낸다(그룹으로 등록한 곳만)."""
    if not site.get("group"):
        return ""
    m = re.match(r"\s*\[([^\]]{2,20})\]", title or "")
    if not m or re.search(r"경력|신입|채용|계약|인턴|정규|모집|수시|상시|공채", m.group(1)):
        return ""
    name = m.group(1).strip()
    if re.search(r"BU$|사업부|본부|부문|연구소|센터$|[^가-힣](팀|실)$", name) or re.fullmatch(r".{1,10}(팀|실)", name):
        return ""   # [샤시안전BU]·[품질본부]처럼 회사 안 조직 이름은 회사 이름이 아니다
    if re.fullmatch(r".{0,8}(직|직군|직무|전형)", name):
        return ""   # [일반직]·[전문직]처럼 채용 구분을 적은 표기는 회사 이름이 아니다(2026-12-24 DL건설)
    if bracket_place(title):
        return ""   # [여수]·[대전공장]처럼 근무지를 적은 표기는 회사 이름이 아니다(근무지로 쓴다)
    if name.lower().replace(" ", "") == site.get("slug", "").lower() or name in site.get("company", ""):
        return ""   # [HYBE]처럼 회사 자신을 가리키는 표기는 그대로 둔다
    return name


def collect(site):
    slug = site["slug"]
    base = f"https://{slug}.career.greetinghr.com"
    try:
        name, ops = openings_of(get(base + "/ko/home"))
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        name, ops = "", None
    if ops is None:
        name2, ops = openings_of(get(base + "/"))
        name = name or name2
    return base, name, ops

# ---- 그린하우스(Greenhouse) 공개 채용 게시판 API: 회사가 자기 채용 홈페이지에 공고를 싣는 데 쓰는 공개 API(인증 없음)
GH_API = "https://boards-api.greenhouse.io/v1/boards/{token}/jobs"
GH_EXCLUDE_RE = re.compile(r"변호사|Legal|Counsel|Analyst|Compliance Audit", re.I)
GH_PLACES = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "제주", "수원", "용인", "화성", "평택", "안산", "안성", "이천", "여주", "고양", "김포", "부천", "시흥", "동탄", "오산", "남양주", "양주", "파주", "천안", "아산", "청주", "음성", "진천", "전주", "군산", "창원", "김해", "양산", "칠곡", "구미", "경산", "포항", "원주", "춘천", "목포", "순천", "광양", "덕평", "곤지암", "마장", "장지", "송파"]


def gh_jobs(site):
    """그린하우스 게시판 → 국내 안전·보건 공고 목록. 제목·근무지 표기·게시일·원문 주소만 쓴다."""
    data = json.loads(get(GH_API.format(token=site["token"])))
    jobs = data.get("jobs") or []
    out = []
    for o in jobs:
        title = (o.get("title") or "").strip()
        loc = ((o.get("location") or {}).get("name") or "")
        if "Korea" not in loc and "한국" not in loc and "대한민국" not in loc:
            continue
        if w24.EXCLUDE_RE.search(title) or TITLE_EXCLUDE_RE.search(title) or GH_EXCLUDE_RE.search(title) or not w24.JOB_RE.search(title):
            continue
        dl = "채용 시"
        if o.get("application_deadline"):
            dl = kst_date(o["application_deadline"]) or "채용 시"
            if dl != "채용 시" and dl < TODAY.isoformat():
                continue
        m = re.search(r"\(([^)]*)\)\s*$", title)
        place = next((c for c in GH_PLACES if m and c in m.group(1)), "") or next((c for c in GH_PLACES if c in loc), "")
        if "Seoul" in loc and not place:
            place = "서울"
        company = site["company"]
        b = re.match(r"\[([^\]]+)\]", title)
        if b and b.group(1) in site.get("divisions", {}):
            company = site["divisions"][b.group(1)]
        url = o.get("absolute_url") or ""
        if site.get("url_from") and site.get("url_to"):
            url = url.replace(site["url_from"], site["url_to"])
        j = {
            "id": f"co-{site['token']}-{o.get('id')}",
            "title": title, "company": company,
            "region": place or "근무지 원문 확인", "address": "",
            "job": w24.job_of(title),
            "career": "경력무관", "employment": "계약직" if "계약직" in title else "정규직",
            "company_type": site.get("company_type", "중소·기타"), "industry": site.get("industry", "제조·화학"),
            "deadline": dl, "posted": kst_date(o.get("first_published") or o.get("updated_at")) or TODAY.isoformat(),
            "source_url": url, "source_name": f"{site['company']} 채용 홈페이지", "origin": "company",
            "career_detail": "원문 확인", "education": "원문 확인",
        }
        if "계약직" not in title:
            j["term"] = "고용형태는 원문 확인"
        if site.get("group"):
            j["group"] = site["group"]
        out.append(j)
    return len(jobs), out

# ---- 두산 채용(career.doosan.com): 로그인 없이 열리는 공고 목록 HTML(RecList.jsp)에서 회사·제목·접수기간만 읽는다.
# 2026-11-13 확인: 공개 이용약관 없음(개인정보처리방침만), robots.txt 없음. 상세 화면은 주소로 바로 열리지 않아 목록 화면으로 연결한다.
DOOSAN_LIST = "https://career.doosan.com/dsp/sa/RecList.jsp"
DOOSAN_ROW = re.compile(r"goDetail\('(\d+)'[^)]*\)[^>]*>(.*?)</a>", re.S)


def _text(h):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h)).strip()


def doosan_jobs(site):
    html = get(DOOSAN_LIST)
    rows = DOOSAN_ROW.findall(html)
    out, seen = [], set()
    for rid, inner in rows:
        if rid in seen:
            continue
        seen.add(rid)
        comp = _text((re.search(r'class="company"[^>]*>(.*?)<span', inner, re.S) or re.search(r'class="company"[^>]*>(.*?)</div>', inner, re.S) or [None, ""])[1])
        title = _text((re.search(r"<strong[^>]*>(.*?)</strong>", inner, re.S) or [None, ""])[1])
        kind = _text((re.search(r'class="badge-type"[^>]*>(.*?)</span>', inner, re.S) or [None, ""])[1])
        period = re.findall(r"(\d{4}-\d{2}-\d{2})", inner)
        if not title or w24.EXCLUDE_RE.search(title) or TITLE_EXCLUDE_RE.search(title) or not w24.JOB_RE.search(title):
            continue
        dl = period[1] if len(period) > 1 else "채용 시"
        if dl != "채용 시" and dl < TODAY.isoformat():
            continue
        car = "신입" if "신입" in kind else ("경력" if "경력" in kind else "경력무관")
        j = {
            "id": f"co-doosan-{rid}", "title": title, "company": comp or "두산",
            "region": "근무지 원문 확인", "address": "", "job": w24.job_of(title),
            "career": car, "employment": "계약직" if ("계약" in kind or "계약" in title) else "정규직",
            "company_type": "대기업", "group": "두산그룹", "industry": site.get("industry", "제조·화학"),
            "deadline": dl, "posted": period[0] if period else TODAY.isoformat(),
            "source_url": DOOSAN_LIST, "source_name": "두산 채용 홈페이지", "origin": "company",
            "career_detail": car if car != "경력무관" else "원문 확인", "education": "원문 확인",
            "note": "두산 채용 홈페이지 공고 목록에서 제목으로 찾아 지원",
        }
        if "계약" in kind and "계약" not in title:
            j["term"] = "기간은 원문 확인"
        out.append(j)
    return len(rows), out


# ---- 워크데이(Workday) 회사 채용 사이트: 회사가 직접 운영하는 공개 채용 페이지가 화면을 그릴 때 쓰는 공고 검색(JSON)만 읽는다.
# 2026-11-23 확인: robots.txt 가 공고 경로를 막지 않음(refreshFacet 만 막음). 한국 근무 + 안전·보건 직무만, 제목·근무지·게시 시기·원문 링크만 저장.
WD_QUERIES = ("Korea EHS", "Korea Safety", "Korea Health Safety", "Korea 안전", "Korea 보건")
WD_SAFE_RE = re.compile(r"\bEHS\b|\bHSE\b|\bESH\b|\bSHE\b|Safety|Industrial Hygien|안전|보건", re.I)
WD_EXCLUDE_RE = re.compile(r"Drug\s*Safety|Patient\s*Safety|Product\s*Safety|Food\s*Safety|Pharmacovigilance|Cyber|Information\s*Security|Sales|Field\s*Service\s*Engineer|Quality\s*Engineer", re.I)
WD_PLACES = [("Hwaseong", "경기 화성시"), ("Dongtan", "경기 화성시"), ("JangAn", "경기 화성시"), ("Bundang", "경기 성남시"), ("Seongnam", "경기 성남시"), ("Pangyo", "경기 성남시"),
             ("Suwon", "경기 수원시"), ("Pyeongtaek", "경기 평택시"), ("Icheon", "경기 이천시"), ("Yongin", "경기 용인시"), ("Giheung", "경기 용인시"), ("Ansan", "경기 안산시"),
             ("Anseong", "경기 안성시"), ("Paju", "경기 파주시"), ("Gimpo", "경기 김포시"), ("Siheung", "경기 시흥시"), ("Pyeongtaek", "경기 평택시"),
             ("Gangnam", "서울 강남구"), ("Seoul", "서울"), ("Songdo", "인천 연수구"), ("Incheon", "인천"), ("Cheongju", "충북 청주시"), ("Ochang", "충북 청주시"),
             ("Cheonan", "충남 천안시"), ("Asan", "충남 아산시"), ("Dangjin", "충남 당진시"), ("Seosan", "충남 서산시"), ("Daejeon", "대전"), ("Sejong", "세종"),
             ("Gumi", "경북 구미시"), ("Pohang", "경북 포항시"), ("Ulsan", "울산"), ("Busan", "부산"), ("Changwon", "경남 창원시"), ("Yeosu", "전남 여수시"),
             ("Gwangyang", "전남 광양시"), ("Gunsan", "전북 군산시"), ("Iksan", "전북 익산시"), ("Daegu", "대구"), ("Gwangju", "광주"),
             ("Uiwang", "경기 의왕시"), ("Osan", "경기 오산시"), ("Hanam", "경기 하남시"), ("Gwangmyeong", "경기 광명시"), ("Anyang", "경기 안양시"), ("Gimhae", "경남 김해시"),
             ("Yangsan", "경남 양산시"), ("Geoje", "경남 거제시"), ("Jincheon", "충북 진천군"), ("Eumseong", "충북 음성군"), ("Chungju", "충북 충주시"), ("Wonju", "강원 원주시"),
             ("Onsan", "울산"), ("Gyeongju", "경북 경주시"), ("Chilgok", "경북 칠곡군"), ("Gimcheon", "경북 김천시"), ("Jeonju", "전북 전주시"), ("Mokpo", "전남 목포시")]
WD_KR_RE = re.compile(r"Korea|KOR\b|대한민국|" + "|".join(k for k, _ in WD_PLACES), re.I)


def wd_days_ago(txt):
    t = str(txt or "")
    if re.search(r"Today|오늘", t):
        return 0
    if re.search(r"Yesterday|어제", t):
        return 1
    m = re.search(r"(\d+)\s*(\+)?\s*(Days|일)", t)
    return int(m.group(1)) if m else 30


def wd_post(api, body, tries=4):
    """워크데이 검색 API. 여러 회사를 잇달아 부르면 429(Too Many Requests)가 나므로 잠시 쉬었다가 다시 부른다."""
    for k in range(tries):
        req = urllib.request.Request(api, data=body, headers={"User-Agent": UA, "Accept-Language": "ko", "Content-Type": "application/json", "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.loads(r.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503) or k == tries - 1:
                raise
            ra = e.headers.get("Retry-After") if e.headers else None
            wait = int(ra) if ra and ra.isdigit() else 10 * (2 ** k)
            time.sleep(min(wait, 60))


def wd_jobs(site):
    t, wd, name = site["tenant"], site["wd"], site["site"]
    base = f"https://{t}.{wd}.myworkdayjobs.com"
    api = f"{base}/wday/cxs/{t}/{name}/jobs"
    seen, out, total = set(), [], 0
    for q in WD_QUERIES:
        body = json.dumps({"appliedFacets": {}, "limit": 20, "offset": 0, "searchText": q}).encode()
        d = wd_post(api, body)
        total = max(total, d.get("total") or 0)
        for p in d.get("jobPostings") or []:
            path, title, loc = p.get("externalPath") or "", (p.get("title") or "").strip(), p.get("locationsText") or ""
            if not path or path in seen:
                continue
            seen.add(path)
            if not WD_SAFE_RE.search(title) or WD_EXCLUDE_RE.search(title) or TITLE_EXCLUDE_RE.search(title) or w24.EXCLUDE_RE.search(title):
                continue
            if not WD_KR_RE.search(loc + " " + path):
                continue
            place = next((v for k, v in WD_PLACES if re.search(k, loc + " " + path, re.I)), "")
            contract = bool(re.search(r"contract|Fixed[\s-]*Term|Temporary|계약|Backfill", title, re.I))
            # 사이트 id 규칙(영문 소문자·숫자·하이픈)에 맞춘다 — 워크데이 공고번호는 대문자·밑줄이 섞여 있음
            jid = re.sub(r"[^a-z0-9-]+", "-", path.rsplit("_", 1)[-1].lower()).strip("-")[:40] or str(len(out))
            j = {
                "id": f"co-wd-{t}-{jid}", "title": title, "company": site["company"],
                "region": place or "근무지 원문 확인", "address": "",
                "job": "보건관리자" if re.search(r"Nurse|Health\s*Manager|보건", title, re.I) else w24.job_of(title) or "EHS",
                "career": "경력무관", "employment": "계약직" if contract else "정규직",
                "company_type": site.get("company_type", "외국계"), "industry": site.get("industry", "제조·화학"),
                "deadline": "채용 시", "posted": (TODAY - dt.timedelta(days=wd_days_ago(p.get("postedOn")))).isoformat(),
                "source_url": f"{base}/ko-KR/{name}{path}", "source_name": f"{site['company']} 채용 홈페이지", "origin": "company",
                "career_detail": "원문 확인", "education": "원문 확인",
            }
            if contract:
                j["term"] = "기간은 원문 확인"
            else:
                j["term"] = "고용형태는 원문 확인"
            if site.get("group"):
                j["group"] = site["group"]
            out.append(j)
        time.sleep(0.5)
    return total, out


def sm_jobs(site):
    """공고 주소를 사이트맵으로 공개하는 외국계 채용 사이트(SAP SuccessFactors 채용 사이트 등, 예: basf.jobs).
    robots.txt 가 /job/ 을 허용하고 /services/(RSS) 는 막아 두므로, 사이트맵의 공고 주소('/job/근무도시-제목/번호/')에서
    근무 도시와 제목을 읽고, 한국 근무 + 안전·보건 제목인 것만 상세 주소가 열리는지(200) 확인해 싣는다. 본문은 저장하지 않는다."""
    t = get(site["sitemap"], timeout=40)
    locs = [html.unescape(x) for x in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", t)]
    # 같은 공고가 사이트맵에 번호만 다른 주소 두 개로 실리는 경우가 있어(예: BASF …4333/…4433),
    # 제목·도시가 같으면 하나로 묶고 번호가 가장 작은 주소부터 열어 본다 — 수집할 때마다 ID가 바뀌지 않게.
    cands = {}
    for loc in locs:
        m = re.search(r"/job/([^/]+)/(\d+)/?$", loc)
        if not m:
            continue
        slug = urllib.parse.unquote(m.group(1)).replace("-", " ")
        city = next((v for k, v in WD_PLACES if re.match(k + r"\b", slug, re.I)), "")
        if not city:
            continue
        title = re.sub(r"^\S+\s+", "", slug, count=1).strip()
        title = re.sub(r"\(\d{5,}\)\s*\d*$", "", title).strip()
        if not WD_SAFE_RE.search(title) or WD_EXCLUDE_RE.search(title) or TITLE_EXCLUDE_RE.search(title) or w24.EXCLUDE_RE.search(title):
            continue
        cands.setdefault((title.lower(), city), []).append((int(m.group(2)), loc, title))
    out = []
    for (_, city), group in cands.items():
        num = loc = title = None
        for n_, l_, t_ in sorted(group):
            try:
                get(l_, timeout=25)      # 내려간 공고(404)는 뺀다
            except Exception:
                continue
            finally:
                time.sleep(0.5)
            num, loc, title = n_, l_, t_
            break
        if loc is None:
            continue
        contract = bool(re.search(r"contract|Fixed[\s-]*Term|Temporary|계약", title, re.I))
        j = {
            "id": f"co-sm-{site['key']}-{num}", "title": title, "company": site["company"],
            "region": city, "address": "",
            "job": "보건관리자" if re.search(r"Nurse|Health\s*Manager|보건", title, re.I) else w24.job_of(title) or "EHS",
            "career": "경력무관", "employment": "계약직" if contract else "정규직",
            "company_type": site.get("company_type", "외국계"), "industry": site.get("industry", "제조·화학"),
            "deadline": "채용 시", "posted": TODAY.isoformat(),
            "source_url": loc, "source_name": f"{site['company']} 채용 홈페이지", "origin": "company",
            "career_detail": "원문 확인", "education": "원문 확인",
            "term": "기간은 원문 확인" if contract else "고용형태는 원문 확인",
        }
        out.append(j)
    return len(locs), out


def keep_failed(out, failed):
    """이번에 못 읽은 회사(접속 실패·429 등)의 지난 공고 중 마감 전인 것은 그대로 둔다."""
    if not failed:
        return
    try:
        prev = json.loads((OUT / "cojobs.json").read_text(encoding="utf-8")).get("items", [])
    except Exception:
        return
    have = {j["id"] for j in out}
    today = TODAY.isoformat()
    kept = [p for p in prev if p.get("id") not in have and any(p.get("id", "").startswith(f) for f in failed)
            and not (re.match(r"\d{4}-\d{2}-\d{2}$", str(p.get("deadline") or "")) and p["deadline"] < today)]
    out.extend(kept)
    if kept:
        print(f"  못 읽은 회사의 지난 공고 {len(kept)}건 유지")


def keep_first_seen(out):
    """등록일을 알 수 없어 수집한 날(TODAY)을 넣은 공고가 매번 '새 공고'로 잡히지 않게,
    지난번 수집 파일에 같은 공고(같은 ID, 또는 같은 회사·제목·지역)가 있으면 그때의 등록일을 이어 쓴다."""
    try:
        prev = json.loads((OUT / "cojobs.json").read_text(encoding="utf-8")).get("items", [])
    except Exception:
        return
    by_id, by_key = {}, {}
    for p in prev:
        d = str(p.get("posted") or "")
        if not d:
            continue
        by_id[p.get("id")] = min(d, by_id.get(p.get("id"), d))
        k = (p.get("company"), (p.get("title") or "").strip().lower(), p.get("region"))
        by_key[k] = min(d, by_key.get(k, d))
    n = 0
    for j in out:
        k = (j.get("company"), (j.get("title") or "").strip().lower(), j.get("region"))
        olds = [d for d in (by_id.get(j["id"]), by_key.get(k)) if d]
        if olds and min(olds) < str(j.get("posted") or "9"):
            j["posted"] = min(olds)
            n += 1
    if n:
        print(f"  지난 수집에 있던 공고 {n}건은 처음 확인한 등록일을 유지")


def main():
    cfg = json.loads((ROOT / "data" / "career_sites.json").read_text(encoding="utf-8"))
    out, ok, fail = [], 0, 0
    failed = []   # 못 읽은 회사의 공고 ID 앞부분 — 지난번 공고를 그대로 둔다(일시적인 접속 실패로 공고가 사라지지 않게)
    for site in cfg.get("sites", []):
        try:
            base, name, ops = collect(site)
        except Exception as e:  # 한 회사 실패는 건너뜀
            fail += 1
            failed.append(f"co-{site['slug']}-")
            warn(f"{site.get('company')}({site['slug']}) 읽기 실패: {str(e)[:100]}")
            continue
        if ops is None:
            fail += 1
            failed.append(f"co-{site['slug']}-")
            warn(f"{site.get('company')}({site['slug']}) 공고 목록을 찾지 못함(페이지 구조가 다름)")
            continue
        ok += 1
        n = 0
        for o in ops:
            if not o.get("deploy", True) or not is_safety(o):
                continue
            ps = positions(o)
            dl = kst_date(o.get("dueDate")) if o.get("dueDate") else "채용 시"
            if dl != "채용 시" and dl < TODAY.isoformat():
                continue
            addr = norm_addr(place_of(ps))
            if addr and FOREIGN_RE.search(addr):
                continue   # 해외 근무 공고(예: 포르투갈 공장)는 싣지 않는다 — 워크데이·그린하우스와 같이 국내 공고만
            region = w24.region_of("", addr) if addr else ""
            title0 = (o.get("title") or "").strip()
            if not region and bracket_place(title0):  # 제목 앞 [여수]처럼 회사가 직접 적은 근무지
                region = bracket_place(title0)
            if not region:  # 채용 홈페이지 목록에 근무지가 없는 공고 — 지역을 짐작하지 않고 원문 확인으로 표시
                region = "근무지 원문 확인"
            title = (o.get("title") or "").strip()
            car, car_d = career_of(ps)
            emp, term = emp_of(ps)
            division = ((o.get("workspaceDivision") or {}).get("division") or "").strip()
            j = {
                "id": f"co-{site['slug']}-{o.get('openingId')}",
                "title": title,
                "company": site.get("divisions", {}).get(division) or bracket_company(title, site) or site["company"],
                "region": region,
                "address": addr,
                "job": w24.job_of(title),
                "career": car,
                "employment": emp,
                "company_type": site.get("company_type", "중소·기타"),
                "industry": site.get("industry", "제조·화학"),
                "deadline": dl,
                "posted": kst_date(o.get("openDate")) or TODAY.isoformat(),
                "source_url": f"{base}/ko/o/{o.get('openingId')}",
                "source_name": f"{site['company']} 채용 홈페이지",
                "origin": "company",
                "career_detail": car_d,
                "education": "원문 확인",
            }
            if site.get("group"):
                j["group"] = site["group"]
            if term:
                j["term"] = term
            out.append(j)
            n += 1
        print(f"  {site['company']}: 공고 {len(ops)}건 중 안전·보건 {n}건")
    # 자체 채용 시스템(현재 두산)
    for site in cfg.get("custom", []):
        fn = {"doosan": doosan_jobs}.get(site.get("kind"))
        if not fn:
            continue
        try:
            total, items = fn(site)
        except Exception as e:
            fail += 1
            failed.append(f"co-{site['kind']}-")
            warn(f"{site.get('company')}({site['kind']}) 읽기 실패: {str(e)[:100]}")
            continue
        ok += 1
        out.extend(items)
        print(f"  {site['company']}: 공고 {total}건 중 안전·보건 {len(items)}건")
    # 워크데이 채용 사이트를 쓰는 회사(주로 외국계)
    # 워크데이는 같은 곳에서 잇달아 부르면 429(요청 과다)로 막힌다. 막히기 시작하면 남은 회사는 부르지 않고
    # 지난 공고를 유지(keep_failed)한다. 매일 같은 회사만 밀리지 않게 시작 순서를 날짜마다 돌린다.
    wds = list(cfg.get("workday", []))
    if wds:
        k = TODAY.toordinal() % len(wds)
        wds = wds[k:] + wds[:k]
    blocked = 0
    for i, site in enumerate(wds):
        if blocked >= 2:
            fail += 1
            failed.append(f"co-wd-{site['tenant']}-")
            warn(f"{site.get('company')}(workday:{site['tenant']}) 건너뜀 — 워크데이 429 계속, 지난 공고 유지")
            continue
        if i:
            time.sleep(2)
        try:
            total, items = wd_jobs(site)
        except Exception as e:
            fail += 1
            failed.append(f"co-wd-{site['tenant']}-")
            blocked = blocked + 1 if "429" in str(e) else 0
            warn(f"{site.get('company')}(workday:{site['tenant']}) 읽기 실패: {str(e)[:100]}")
            continue
        blocked = 0
        ok += 1
        out.extend(items)
        print(f"  {site['company']}: 검색 공고 {total}건 중 한국 안전·보건 {len(items)}건")
    # 사이트맵으로 공고 주소를 공개하는 외국계 채용 사이트(SuccessFactors 등)
    for site in cfg.get("sitemap_jobs", []):
        try:
            total, items = sm_jobs(site)
        except Exception as e:
            fail += 1
            failed.append(f"co-sm-{site['key']}-")
            warn(f"{site.get('company')}(사이트맵) 읽기 실패: {str(e)[:100]}")
            continue
        ok += 1
        out.extend(items)
        print(f"  {site['company']}: 사이트맵 공고 {total}건 중 한국 안전·보건 {len(items)}건")
    # 그린하우스 게시판을 쓰는 회사
    for site in cfg.get("greenhouse", []):
        try:
            total, items = gh_jobs(site)
        except Exception as e:
            fail += 1
            failed.append(f"co-{site['token']}-")
            warn(f"{site.get('company')}(greenhouse:{site['token']}) 읽기 실패: {str(e)[:100]}")
            continue
        ok += 1
        out.extend(items)
        print(f"  {site['company']}: 공고 {total}건 중 국내 안전·보건 {len(items)}건")
    for tok in cfg.get("greenhouse_candidates", []):
        try:
            total, items = gh_jobs({"token": tok, "company": tok})
            print(f"  [후보·GH] {tok}: 있음 — 공고 {total}건, 국내 안전·보건 {len(items)}건" + "".join(f"\n      · {i['title']}" for i in items[:5]))
        except urllib.error.HTTPError as e:
            if e.code != 404:
                print(f"  [후보·GH] {tok}: HTTP {e.code}")
        except Exception as e:
            print(f"  [후보·GH] {tok}: 실패 {str(e)[:60]}")
        time.sleep(0.2)
    # 후보: 채용 홈페이지가 있는지만 확인하고 로그에 남긴다(게시하지 않음)
    for slug in cfg.get("candidates", []):
        try:
            base, name, ops = collect({"slug": slug})
        except urllib.error.HTTPError as e:
            if e.code != 404:
                print(f"  [후보] {slug}: HTTP {e.code}")
            continue
        except Exception as e:
            print(f"  [후보] {slug}: 실패 {str(e)[:60]}")
            continue
        finally:
            time.sleep(0.3)
        if ops is None:
            print(f"  [후보] {slug}: 페이지는 있으나 공고 목록 없음 (이름: {name})")
            continue
        hits = [o for o in ops if is_safety(o)]
        print(f"  [후보] {slug}: 있음 — 이름 '{name}', 공고 {len(ops)}건, 안전·보건 {len(hits)}건" + ("".join(f"\n      · {h.get('title')} | 근무지 {'있음' if place_of(positions(h)) else '없음'} | 마감 {kst_date(h.get('dueDate')) or '상시'}" for h in hits[:6])))
    if (cfg.get("sites") or cfg.get("greenhouse") or cfg.get("custom") or cfg.get("workday") or cfg.get("sitemap_jobs")) and ok == 0:
        warn("회사 채용 홈페이지를 하나도 읽지 못해 기존 파일을 유지합니다.")
        return
    keep_failed(out, failed)
    keep_first_seen(out)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "cojobs.json").write_text(json.dumps({"fetched": TODAY.isoformat(), "source": "회사 자체 채용 홈페이지", "items": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"  회사 채용 홈페이지 {ok}곳 읽음(실패 {fail}곳) → 안전·보건 공고 {len(out)}건")


if __name__ == "__main__":
    main()
