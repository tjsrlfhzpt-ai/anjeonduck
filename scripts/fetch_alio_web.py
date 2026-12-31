#!/usr/bin/env python3
"""공공기관 채용정보시스템(JOB-ALIO) 공개 화면 → data/pubjobs.json

왜: 공공데이터포털 API(1051000/recruitment)는 활용승인이 없어 2026-12 내내 '인증키 미등록'으로 0건이었고, 해외 실행 서버에서 자주
시간 초과가 난다. 정부가 누구에게나 공개하는 채용정보 화면(job.alio.go.kr)은 같은 내용을 보여 주고 실행 서버에서도 열린다.
- robots.txt 없음(404, 2026-12-30 확인). 같은 자료의 공공데이터포털 이용허락범위는 '제한 없음'.
- 요청 시에만 실행. 진행 중 목록(50건씩)과 공고 상세를 천천히 읽고, 한 번 읽은 공고의 판정은 cache/alio_seen.json 에 남겨 다시 읽지 않는다.
- 제목에 '안전'이 없어도(예: 별정직 공채 안의 보건관리원) 모집단위 이름과 응시자격으로 찾는다. 우대·가점에만 자격증이 나오면 싣지 않는다.
- 저장 범위: 제목·기관·근무지·고용형태·경력·학력·마감일·모집단위 이름·원문 링크. 본문은 저장하지 않는다.
"""
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "pubjobs.json"
CACHE = ROOT / "cache" / "alio_seen.json"
BASE = "https://job.alio.go.kr"
UA = "Mozilla/5.0 (compatible; safeplum-jobs/1.0; +https://safeplum.com)"
TODAY = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)).date()
BUDGET = int(os.environ.get("ALIO_BUDGET_SEC", "900"))
WORKERS = 3
RULE = 1          # 판정 기준을 바꾸면 올린다 → 캐시를 버리고 다시 읽음
START = time.time()

# 직무 이름(제목·모집단위)
HEALTH = r"보건관리|산업보건|산업위생|산업간호"
SAFETY = r"산업안전|안전관리(?!비)|안전보건|건설안전|안전직|안전담당|안전감독|안전감리|안전점검|안전기술|안전분야|안전\s*\(|\(\s*안전|HSE|EHS|SHE\b|환경안전|중대재해|산재예방|재해예방|(?:^|[\s(\[_\-/·,])안전\s*(?:$|[)\]_\-/·,])"
NAME_RE = re.compile(f"{HEALTH}|{SAFETY}", re.I)
# 산업안전과 다른 '안전'
NOT_RE = re.compile(r"\S*의약품\s*안전\S*|식품안전|교통안전|수상안전|안전요원|정보보안|사이버|원자력\s*안전규제|방사선\s*안전(?:관리자)?|승강기|어린이|아동|학교안전|환자안전|생활안전|물놀이|안전관리원(?:\s|$)|안전순찰|순찰원|의료기기\s*안전|안전보건관리팀|생활환경안전\S*|화학안전\S*|[가-힣]*안전(?:처|본부|지원단|센터)")
# 선임 안전관리자가 아니라 현장 보조·점검 인력을 뽑는 공고 → 직무를 '안전보조'로 따로 표시
AIDE_RE = re.compile(r"보조|지도원|점검요원|점검원|일용|단기\s*노무|안전지킴이|감시원|감시단")
# 한국전력공사 계열
KEPCO_RE = re.compile(r"한국전력|한전|한국(남부|남동|동서|서부|중부)발전|한국수력원자력")
# 응시자격에 자격증·선임 경력이 요건으로 나오는 경우
CERT_RE = re.compile(r"산업안전(?:산업)?기사|건설안전(?:산업)?기사|산업안전지도사|산업보건지도사|건설안전기술사|산업위생관리|산업안전\(산업\)기사|건설안전\(산업\)기사|산업안전\s*관리자|안전관리자|보건관리자|산업전문간호사")


def warn(m):
    print("  경고:", m)


def get(path, tries=3):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + path, headers={"User-Agent": UA, "Accept-Language": "ko"}), timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            if n == tries - 1:
                raise
            time.sleep(3 * (n + 1))


def text(s):
    s = re.sub(r"<br\s*/?>|</p>|</tr>|</li>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    return re.sub(r"[ \t\r\xa0]+", " ", s).strip()


def ymd(s):
    m = re.search(r"(\d{2,4})\.(\d{2})\.(\d{2})", s)
    return f"{int(m[1]) + (2000 if len(m[1]) == 2 else 0)}-{m[2]}-{m[3]}" if m else ""


def list_open():
    """진행 중 공고 전체 → [{sn,title,org,region,etype,posted,deadline}]. 등록일 범위는 6개월(마감이 긴 공고 포함)."""
    s = (TODAY - dt.timedelta(days=180)).strftime("%Y.%m.%d")
    out, page, total = {}, 1, None
    while page <= 60:
        q = urllib.parse.urlencode({"pageNo": page, "ing": 2, "s_date": s, "e_date": TODAY.strftime("%Y.%m.%d"), "pageSet": 50})
        t = get("/recruit.do?" + q)
        body = t[t.rfind("<tbody"):]
        n = 0
        for tr in re.findall(r"<tr>(.*?)</tr>", body, re.S):
            td = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
            m = re.search(r"recruitview\.do\?idx=(\d+)", tr)
            if not m or len(td) < 9:
                continue
            n += 1
            total = total or int(re.sub(r"\D", "", text(td[1])) or 0)
            if "진행" not in text(td[8]):
                continue
            out[m[1]] = {"sn": m[1], "title": text(td[2]), "org": text(td[3]), "region": text(td[4]), "etype": text(td[5]), "posted": ymd(text(td[6])), "deadline": ymd(text(td[7]))}
        if page == 1:
            print(f"  ALIO 진행 중 목록: 번호 {total}, 한 쪽 {n}건")
        if not n or (total and page * n >= total and n < 50) or (total and len(out) >= total):
            break
        page += 1
        time.sleep(0.4)
    return out, total or 0


def detail(sn):
    t = get(f"/recruitview.do?idx={sn}")
    cells = {text(k): text(v) for k, v in re.findall(r"<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>", t, re.S)}
    sec = {text(k): text(v) for k, v in re.findall(r"<h4>((?:(?!</h4>).)*)</h4>\s*<p>(.*?)</p>", t, re.S)}
    units = [u for u in (text(x) for x in re.findall(r'class="interviewName"[^>]*>(.*?)</th>', t, re.S)) if u]
    m = re.search(r'공고 URL\s*:.*?href="([^"]+)"', t, re.S)
    return {"cells": cells, "elig": sec.get("응시자격", ""), "units": units, "url": html.unescape(m[1]).strip() if m else "", "ok": bool(cells.get("채용기간") or cells.get("등록일"))}


def judge(row, d):
    """→ (직무, 근거) 또는 None. 근거: 제목 / 모집단위 / 응시자격"""
    def kind(s):
        if AIDE_RE.search(s) and not re.search(r"안전관리자|보건관리자", s):
            return "안전보조"
        return "보건관리자" if re.search(HEALTH, s) and not re.search(r"산업안전|안전관리자|건설안전", s) else "안전관리자"
    name = lambda s: NAME_RE.search(NOT_RE.sub(" ", s.replace(row["org"], " ")))
    if name(row["title"]):
        return kind(row["title"]), "제목", []
    hit = [u for u in d["units"] if name(u)]
    if hit:
        j = sorted({kind(u) for u in hit})
        if AIDE_RE.search(row["title"]) and "안전관리자" in j and not re.search("안전관리자", " ".join(hit)):
            j = ["안전보조"]
        return "|".join(j), "모집단위", hit[:6]
    # 응시자격: 우대·가점 문장은 뺀다
    lines = [l for l in d["elig"].split("\n") if CERT_RE.search(NOT_RE.sub(" ", l)) and not re.search(r"우대|가점|가산", l)]
    if lines:
        s = " ".join(lines)
        h, a = re.search(r"보건관리자|산업위생|산업보건|산업전문간호사", s), re.search(r"산업안전|건설안전|안전관리자", s)
        return ("안전관리자|보건관리자" if h and a else "보건관리자" if h else "안전관리자"), "응시자격", [lines[0][:80]]
    return None


def debug(row, d, j):
    """--debug: 싣지 않은 공고 가운데 '안전·보건·위생' 글자가 있는 줄을 로그에만 남긴다(판정 기준 점검용)."""
    if j:
        return
    L = [f"U:{u}" for u in d["units"] if re.search("안전|보건|위생", u)]
    L += [f"E:{l.strip()[:110]}" for l in d["elig"].split("\n") if CERT_RE.search(l) or re.search(r"안전.{0,12}(기사|관리|자격)|보건관리|위생", l)]
    print(f"    ? {row['org']} | {row['title'][:50]} | 응시자격 {len(d['elig'])}자 | {' / '.join(L)[:330]}") if L else None


def main():
    try:
        rows, total = list_open()
    except Exception as e:
        warn(f"ALIO 접속 실패: {str(e)[:120]}")
        rows, total = {}, 0
    if not rows:
        warn("ALIO 진행 중 목록을 못 읽음 — 기존 파일 유지")
        return 1
    print(f"  ALIO 진행 중 {len(rows)}건 읽음(표시 번호 {total})")
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    seen = cache.get("items", {}) if cache.get("rule") == RULE else {}
    seen = {k: v for k, v in seen.items() if k in rows}
    todo = [k for k in rows if k not in seen]
    # 제목에 직무가 보이는 공고부터(시간 예산이 모자라도 중요한 것 먼저)
    todo.sort(key=lambda k: (not NAME_RE.search(rows[k]["title"]), -int(k)))
    fails = []

    def one(k):
        if time.time() - START > BUDGET:
            return k, None
        try:
            d = detail(k)
            time.sleep(0.3)
            if not d["ok"]:
                return k, None
            j = judge(rows[k], d)
            if "--debug" in sys.argv:
                debug(rows[k], d, j)
            c = d["cells"]
            return k, ({"job": j[0], "by": j[1], "units": j[2], "url": d["url"], "career": c.get("채용구분", ""), "edu": c.get("학력정보", ""),
                        "field": c.get("근무분야", ""), "etype": c.get("고용형태", ""), "region": c.get("근무지", ""), "n": c.get("채용인원", ""), "sub": c.get("대체인력여부", "")} if j else {})
        except Exception as e:
            return k, None
    with ThreadPoolExecutor(WORKERS) as ex:
        for k, v in ex.map(one, todo):
            if v is None:
                fails.append(k)
            else:
                seen[k] = v
    print(f"  상세 {len(todo)}건 중 {len(todo) - len(fails)}건 읽음, 실패·시간 초과 {len(fails)}건, {round(time.time() - START)}초")
    old = {i["id"]: i for i in json.loads(OUT.read_text(encoding="utf-8")).get("items", [])} if OUT.exists() else {}
    items = []
    for k, r in rows.items():
        if r["deadline"] < TODAY.isoformat():
            continue
        v = seen.get(k)
        if v is None:                       # 이번에 못 읽은 공고: 지난번에 실은 것이면 그대로 둔다
            if f"alio-{k}" in old:
                items.append(old[f"alio-{k}"])
            continue
        if not v:
            continue
        et = v["etype"] or r["etype"]
        emp = "정규직" if et.startswith("정규직") else "무기계약직" if "무기" in et else "인턴" if "인턴" in et else "계약직" if "비정규" in et else et
        edu = v["edu"].split(",")[0].strip() if v["edu"] else "원문 확인"
        items.append({"id": f"alio-{k}", "title": r["title"] + (f" — {', '.join(v['units'][:3])}" if v["by"] == "모집단위" else ""), "company": re.sub(r"\(주\)|㈜|주식회사", "", r["org"]).strip(), "region": (v["region"] or r["region"]).replace(",", "·").replace(" ", "") or "원문 확인",
                      "address": "", "job": v["job"], "career": {"신입+경력": "신입·경력"}.get(v["career"], v["career"]) or "원문 확인", "career_detail": {"신입+경력": "신입·경력"}.get(v["career"], v["career"]) or "원문 확인",
                      "education": edu, "employment": emp, "company_type": "공공기관", **({"group": "한국전력공사 계열"} if KEPCO_RE.search(r["org"]) else {}), "industry": "에너지·공공", "deadline": r["deadline"], "posted": r["posted"],
                      "headcount": v["n"], "match": v["by"], **({"term": "대체인력"} if v["sub"].startswith("예") and v["by"] == "제목" else {}),
                      "source_url": f"{BASE}/recruitview.do?idx={k}", "source_name": "공공기관 채용정보시스템(ALIO)", "origin": "alio"})
    items.sort(key=lambda j: j["posted"], reverse=True)
    for i in items:
        print(f"    + [{i.get('match')}] {i['company']} | {i['title'][:70]} | {i['job']} | {i['employment']} | ~{i['deadline']} | {'; '.join(seen.get(i['id'][5:], {}).get('units', []))[:110]}")
    print(f"  공공기관 안전·보건 {len(items)}건")
    if "--dry" in sys.argv:
        return 0
    OUT.write_text(json.dumps({"fetched": TODAY.isoformat(), "source": "공공기관 채용정보시스템(JOB-ALIO) 공개 화면", "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    CACHE.parent.mkdir(exist_ok=True)
    CACHE.write_text(json.dumps({"rule": RULE, "items": seen}, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
