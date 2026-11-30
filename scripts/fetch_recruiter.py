#!/usr/bin/env python3
"""리크루터(recruiter.co.kr, 마이다스) 회사 채용 홈페이지 → data/rcjobs.json

리크루터는 국내 대기업·중견기업·건설사·공공기관이 많이 쓰는 채용 홈페이지 서비스다(회사마다 <slug>.recruiter.co.kr).
- 출처 확인(2026-11-30): 회사 채용 홈페이지 robots.txt 가 첨부파일·리소스 경로 외 전부 허용하고,
  공고 상세 주소를 사이트맵(/app/seo/sitemap.xml)으로 검색엔진에 공개한다.
- 공고 목록 API(내부용, 인증 필요)는 쓰지 않는다. 사이트맵에 공개된 공고 주소만,
  ① 서버가 내려주는 제목으로 안전·보건 공고를 고르고 ② 고른 공고만 실제 브라우저로 열어
  화면에 보이는 마감일·경력·채용 구분을 읽는다(사람이 공고를 여는 것과 같은 방식, 공고마다 0.7초 간격).
- 저장 범위: 제목·회사·근무지·경력·고용형태·마감일·원문 링크만. 상세 본문은 저장하지 않는다.
- 마감일이 지났거나 화면에 '마감된 포지션'·'종료된 채용 공고'가 보이면 싣지 않는다. 마감일을 못 읽으면 싣지 않는다.
- 요청 시에만 실행(.github/workflows/collect-jobs.yml). 크롬과 puppeteer-core 가 필요하다.
"""
import datetime as dt
import html
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_company as fc  # noqa: E402

w24 = fc.w24
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "rcjobs.json"
TODAY = (dt.datetime.utcnow() + dt.timedelta(hours=9)).date()
UA = fc.UA
PER_SITE = int(os.environ.get("RC_PER_SITE", "30"))   # 회사마다 최근 공고 몇 건까지 제목을 볼지
DRY = "--dry" in sys.argv
JOB_URL_RE = re.compile(r"/career/jobs/(\d+)$|[?&]jobnoticeSn=(\d+)")


def warn(msg):
    print(f"  경고: {msg}")


def get(url, timeout=25):
    r = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ko"})
    with urllib.request.urlopen(r, timeout=timeout) as f:
        return f.status, f.read().decode("utf-8", "replace")


def sitemap_jobs(slug):
    base = f"https://{slug}.recruiter.co.kr"
    seen = {}
    for sm in ("/app/seo/sitemap.xml", "/sitemap.xml"):
        try:
            _, t = get(base + sm)
        except Exception:
            continue
        for loc in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", t):
            loc = html.unescape(loc)
            m = JOB_URL_RE.search(loc)
            if m:
                seen[int(m.group(1) or m.group(2))] = loc
    return sorted(seen.items(), reverse=True)


def page_title(t, company):
    m = re.search(r'<meta[^>]+property="og:title"[^>]+content="([^"]*)"', t) or re.search(r"<title>(.*?)</title>", t, re.S)
    s = html.unescape(m.group(1)).strip() if m else ""
    s = re.sub(r"^.{0,40}?채용\s*\|\s*", "", s)           # 'DL건설 채용 | 제목'
    s = re.sub(r"\s*-\s*[^-]{0,30}채용$", "", s)          # '제목 - SM그룹 채용'
    return s.strip()


def safety_title(title):
    if not title or w24.EXCLUDE_RE.search(title) or fc.TITLE_EXCLUDE_RE.search(title):
        return False
    if re.search(r"인재\s*(풀|pool)|Pool", title, re.I):
        return False
    return bool(w24.JOB_RE.search(title) or re.search(r"\bEHS\b|\bHSE\b|\bSHE\b|환경\s*안전|안전\s*환경|안전\s*보건|산업\s*안전|중대재해", title, re.I))


DATE = r"(20\d{2})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})"


def deadline_of(text):
    """화면 글자에서 마감일. 못 찾으면 ''(싣지 않음), 상시·채용 시 마감이면 '채용 시'."""
    m = re.search(r"마감일\s*\n?\s*" + DATE, text)
    if not m:
        m2 = re.search(r"접수\s*기간[^\n]{0,60}?~\s*" + DATE, text)
        m = m2
    if m:
        y, mo, d = (int(x) for x in m.groups())
        try:
            return dt.date(y, mo, d).isoformat()
        except ValueError:
            return ""
    if re.search(r"채용\s*시\s*(까지|마감)|영입\s*종료\s*시|상시\s*채용", text):
        return "채용 시"
    return ""


def field(text, label):
    m = re.search(re.escape(label) + r"\s*\n\s*([^\n]{1,30})", text)
    return m.group(1).strip() if m else ""


def region_from(title, text):
    r = fc.bracket_place(title)
    if r:
        return r
    m = re.search(r"근무\s*(?:지|지역|장소)\s*[:：]?\s*\n?\s*([^\n]{2,40})", text)
    if m:
        cand = m.group(1)
        for k, v in w24.SIDO.items():
            if cand.startswith(k):
                return w24.region_of("", cand)
        for c in fc.KR_CITIES:
            if c in cand:
                return c
    m = re.search(r"\(([^()]{2,30})\)\s*$", title)   # 제목 끝 괄호 '(PJT 계약직,옥정포천)' 안의 지명
    if m:
        for c in sorted(fc.KR_CITIES, key=len, reverse=True):
            if c in m.group(1):
                return c
    return "근무지 원문 확인"


def main():
    cfg = json.loads((ROOT / "data" / "career_sites.json").read_text(encoding="utf-8"))
    sites = cfg.get("recruiter", [])
    cands = cfg.get("recruiter_candidates", [])
    if not sites and not cands:
        print("  리크루터 등록 회사 없음")
        return
    old = {}
    if OUT.exists():
        for j in json.loads(OUT.read_text(encoding="utf-8")).get("items", []):
            old[j["id"]] = j
    picks, ok, fail = [], 0, 0
    if "--candidates" in sys.argv:   # 후보만 확인(로그 전용): 등록 회사는 건너뛰고, 명령줄 뒤에 적은 slug 들을 후보로 본다
        sites = []
        cands = [a for a in sys.argv[1:] if not a.startswith("--")] or cands
    for site in sites + [{"slug": s, "company": s, "candidate": True} for s in cands]:
        slug = site["slug"]
        try:
            jobs = sitemap_jobs(slug)
        except Exception as e:
            fail += 1
            warn(f"{site['company']}({slug}) 사이트맵 실패: {str(e)[:80]}")
            continue
        if not jobs:
            if not site.get("candidate"):
                fail += 1
                warn(f"{site['company']}({slug}) 사이트맵에 공고 주소 없음")
            continue
        ok += 0 if site.get("candidate") else 1
        n_safe, titles = 0, []
        for sn, url in jobs[:(10 if site.get("candidate") else PER_SITE)]:
            try:
                st, t = get(url)
            except urllib.error.HTTPError:
                continue   # 404: 종료되어 내려간 공고
            except Exception:
                continue
            finally:
                time.sleep(0.25)
            title = page_title(t, site["company"])
            titles.append(title)
            if safety_title(title):
                n_safe += 1
                picks.append({"site": site, "sn": sn, "url": url, "title": title})
        tag = "[후보] " if site.get("candidate") else ""
        print(f"  {tag}{site['company']}({slug}): 사이트맵 공고 {len(jobs)}건, 최근 {min(len(jobs), PER_SITE)}건 중 안전·보건 제목 {n_safe}건")
        if site.get("candidate") and n_safe:
            for p in picks[-n_safe:]:
                print(f"      · {p['title']} | {p['url']}")
    # 후보 회사는 로그만 — 게시하지 않음
    picks = [p for p in picks if not p["site"].get("candidate")]
    if not picks:
        if ok == 0:
            warn("리크루터 회사를 하나도 읽지 못해 기존 파일을 유지합니다.")
            return
    with tempfile.TemporaryDirectory() as td:
        inf, outf = Path(td) / "u.json", Path(td) / "o.json"
        inf.write_text(json.dumps([p["url"] for p in picks]), encoding="utf-8")
        chrome = os.environ.get("CHROME_PATH") or "google-chrome"
        if picks:
            r = subprocess.run(["node", str(ROOT / "scripts" / "render_pages.mjs"), str(inf), str(outf)],
                               env={**os.environ, "CHROME_PATH": chrome}, capture_output=True, text=True, timeout=1800)
            print(r.stdout.strip())
            if r.returncode != 0:
                warn("브라우저 읽기 실패: " + r.stderr[-400:])
                return
            pages = {o["url"]: o for o in json.loads(outf.read_text(encoding="utf-8"))}
        else:
            pages = {}
    out = []
    for p in picks:
        pg = pages.get(p["url"]) or {}
        text = pg.get("text") or ""
        site = p["site"]
        if pg.get("status") == 404 or re.search(r"종료된 채용 공고|마감된 포지션|접수\s*마감된", text):
            print(f"    - 마감: {p['title']}")
            continue
        dl = deadline_of(text)
        if not dl:
            print(f"    - 마감일 못 읽음(싣지 않음): {p['title']} | {p['url']} | {text[:120]!r}")
            continue
        if dl != "채용 시" and dl < TODAY.isoformat():
            print(f"    - 마감 지남 {dl}: {p['title']}")
            continue
        title = p["title"]
        car_raw = field(text, "신입/경력")
        car, car_d = w24.career_of(car_raw) if car_raw else ("경력무관", "원문 확인")
        kind = field(text, "채용 구분") + " " + title
        emp = "계약직" if re.search(r"계약|PJT|촉탁|기간제|프로젝트", kind) else ("정규직" if re.search(r"정규", kind) else "원문 확인")
        jid = f"rc-{site['slug']}-{p['sn']}"
        j = {
            "id": jid,
            "title": title,
            "company": fc.bracket_company(title, site) or site["company"],
            "region": region_from(title, text),
            "address": "",
            "job": w24.job_of(title),
            "career": car,
            "employment": emp,
            "company_type": site.get("company_type", "중소·기타"),
            "industry": site.get("industry", "제조·화학"),
            "deadline": dl,
            "posted": (old.get(jid) or {}).get("posted") or TODAY.isoformat(),   # 처음 확인한 날
            "source_url": p["url"],
            "source_name": f"{site['company']} 채용 홈페이지",
            "origin": "company",
            "career_detail": car_d,
            "education": "원문 확인",
        }
        if site.get("group"):
            j["group"] = site["group"]
        out.append(j)
        print(f"    + {j['company']} | {title} | {j['region']} | {car} | {emp} | 마감 {dl}")
    print(f"  리크루터 회사 {ok}곳 읽음(실패 {fail}곳) → 안전·보건 공고 {len(out)}건")
    if DRY:
        return
    OUT.write_text(json.dumps({"fetched": TODAY.isoformat(), "source": "회사 자체 채용 홈페이지(리크루터)", "items": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
