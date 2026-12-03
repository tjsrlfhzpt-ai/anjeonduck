#!/usr/bin/env python3
"""채용 출처 후보 확인(로그만 남김, 아무것도 저장·게시하지 않음). .github/workflows/probe-sources.yml 에서 요청 시 실행.

1) 각 플랫폼 robots.txt — 공고 목록 경로를 막았는지 확인
2) 그리팅 후보 slug — 채용 홈페이지가 있는지, 안전·보건 공고가 몇 건인지
3) 나인하이어 채용 홈페이지 — 페이지 구조(공고 목록을 어디서 읽는지)
4) 워크데이(Workday) 회사 채용 사이트 — 한국 근무 안전·보건 공고가 있는지
5) 스마트리크루터스·그린하우스·레버 공개 게시판 API — 한국 근무 안전·보건 공고가 있는지
"""
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_company as fc  # noqa: E402

UA = fc.UA
SAFE = re.compile(r"안전|보건|EHS|HSE|ESH|\bSHE\b|Safety|Industrial Hygien", re.I)
KR = re.compile(r"Korea|KOR\b|Seoul|서울|경기|Suwon|Hwaseong|Pyeongtaek|Icheon|Cheongju|Ansan|Incheon|Songdo|Busan|Ulsan|Gumi|Yeosu|Daejeon|Cheonan|Asan|Pohang|Changwon|Gimpo|Dongtan|Yongin|Giheung|Paju|Ochang|Pangyo|Seongnam", re.I)


def req(url, data=None, timeout=20, headers=None):
    h = {"User-Agent": UA, "Accept-Language": "ko"}
    h.update(headers or {})
    r = urllib.request.Request(url, data=data, headers=h)
    with urllib.request.urlopen(r, timeout=timeout) as f:
        return f.status, f.read().decode("utf-8", "replace")


def robots(host):
    try:
        st, t = req(f"https://{host}/robots.txt")
        lines = [l for l in t.splitlines() if l.strip() and not l.startswith("#")][:25]
        print(f"[robots] {host} ({st})\n    " + "\n    ".join(lines))
    except Exception as e:
        print(f"[robots] {host}: {str(e)[:80]}")


def main():
    cfg = json.loads((Path(__file__).resolve().parents[1] / "data" / "probe_candidates.json").read_text(encoding="utf-8"))
    for h in cfg.get("robots", []):
        robots(h)
    # 페이지 원문에서 API 주소·필드명 찾기
    for u in cfg.get("dump", []):
        try:
            st, t = req(u)
            print(f"[DUMP] {u} ({st}) len={len(t)}")
            for m in sorted(set(re.findall(r"https?://openapi\.gg\.go\.kr/[A-Za-z0-9_]+[^\"'<\s]*", t)))[:20]:
                print("    API:", m)
            body = re.sub(r"<script.*?</script>|<style.*?</style>", " ", t, flags=re.S)
            body = re.sub(r"<[^>]+>", " ", body)
            body = re.sub(r"\s+", " ", body)
            print("    TEXT:", body[:3000])
        except Exception as e:
            print(f"[DUMP] {u}: {str(e)[:80]}")


    # 리크루터 사이트맵 → 공고 상세 페이지 구조
    for slug in cfg.get("recruiter_sitemap", []):
        base = f"https://{slug}.recruiter.co.kr"
        locs = []
        for sm in ("/app/seo/sitemap.xml", "/sitemap.xml"):
            try:
                st, t = req(base + sm)
                ls = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", t)
                print(f"[RCS] {slug}{sm}: {st} locs={len(ls)} RAW: {t[:900]}")
                locs += ls
            except Exception as e:
                print(f"[RCS] {slug}{sm}: {str(e)[:60]}")
        jobs = [u for u in dict.fromkeys(locs) if re.search(r"notice|job|recruit|posting", u, re.I) and not u.endswith(".xml")]
        print(f"      공고 후보 주소 {len(jobs)}")
        for u in jobs[1:3]:
            try:
                st, t = req(u)
            except Exception as e:
                print(f"[RCD] {u}: {str(e)[:60]}")
                continue
            title = re.search(r"<title>(.*?)</title>", t, re.S)
            metas = re.findall(r'<meta[^>]+(?:property|name)="(og:[a-z:]+|description)"[^>]+content="([^"]*)"', t)
            ld = re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', t, re.S)
            nd = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', t, re.S)
            print(f"[RCD] {u}: {st} len={len(t)} title={title.group(1)[:120] if title else None}\n      meta={metas[:6]}\n      ld={[x[:1200] for x in ld[:2]]}\n      next={nd.group(1)[:2500] if nd else None}")
            if True:
                body = re.sub(r"<script.*?</script>|<style.*?</style>", " ", t, flags=re.S)
                body = re.sub(r"<[^>]+>", " ", body)
                print("      TEXT:", re.sub(r"\s+", " ", body)[:1500])
                rsc = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', t, re.S)
                print("      RSC n=", len(rsc))
                blob = " ".join(rsc)
                for kw in ("Date", "date", "마감", "접수", "status", "Status", "period", "Period", "jobnotice", "Notice", "api/"):
                    for m in list(re.finditer(kw, blob))[:3]:
                        print(f"      [{kw}] …{blob[max(0, m.start()-150):m.start()+200]}…")
                for m in sorted(set(re.findall(r"20[0-9]{2}[-.][0-9]{2}[-.][0-9]{2}[T 0-9:.]*", t)))[:20]:
                    print("      DATE:", m)
            time.sleep(0.4)
    # 리크루터(recruiter.co.kr, 마이다스) 회사 채용 홈페이지 구조·robots 확인
    rc = cfg.get("recruiter", [])
    if rc:
        robots(f"{rc[0]}.recruiter.co.kr")
        robots("www.recruiter.co.kr")
    for slug in rc:
        base = f"https://{slug}.recruiter.co.kr"
        for path in ("/career/home", "/career/recruitment", "/app/jobnotice/list", "/"):
            try:
                st, t = req(base + path)
            except urllib.error.HTTPError as e:
                print(f"[RC] {slug}{path}: HTTP {e.code}")
                continue
            except Exception as e:
                print(f"[RC] {slug}{path}: {str(e)[:70]}")
                break
            paths = sorted(set(re.findall(r"[\"'](/(?:api|app|career)/[A-Za-z0-9_/.-]{3,80})[\"'?]", t)))[:30]
            js = sorted(set(re.findall(r"[\"']((?:https?://[^\"']+)?/[^\"']+\.js)[\"']", t)))[:12]
            body = re.sub(r"<script.*?</script>|<style.*?</style>", " ", t, flags=re.S)
            body = re.sub(r"<[^>]+>", " ", body)
            body = re.sub(r"\s+", " ", body)
            print(f"[RC] {slug}{path}: {st} len={len(t)}\n      paths={paths}\n      js={js}\n      TEXT: {body[:700]}")
            # 스크립트 번들에서 API 경로 찾기(첫 페이지만)
            if path == "/career/home":
                for j in js[:6]:
                    u = j if j.startswith("http") else base + j
                    try:
                        _, jt = req(u, timeout=30)
                    except Exception as e:
                        print(f"      JS {u[-60:]}: {str(e)[:50]}")
                        continue
                    eps = sorted(set(re.findall(r"[\"'`](/(?:api|app|career|v[0-9])/[A-Za-z0-9_/{}$.-]{3,90})[\"'`?]", jt)))
                    eps = [e for e in eps if re.search(r"notice|recruit|job|posting|apply", e, re.I)][:40]
                    print(f"      JS {u[-60:]} len={len(jt)} eps={eps}")
            time.sleep(0.4)
        # 공개 목록 API 후보 직접 확인
        for ep in cfg.get("recruiter_endpoints", []):
            try:
                st, t = req(base + ep, headers={"Accept": "application/json"})
                print(f"[RC-EP] {slug}{ep}: {st} len={len(t)} :: {re.sub(chr(10), ' ', t[:900])}")
            except urllib.error.HTTPError as e:
                print(f"[RC-EP] {slug}{ep}: HTTP {e.code}")
            except Exception as e:
                print(f"[RC-EP] {slug}{ep}: {str(e)[:60]}")
            time.sleep(0.3)
    # 그리팅
    for slug in cfg.get("greeting", []):
        try:
            base, name, ops = fc.collect({"slug": slug})
        except urllib.error.HTTPError as e:
            if e.code != 404:
                print(f"[GR] {slug}: HTTP {e.code}")
            continue
        except Exception as e:
            print(f"[GR] {slug}: 실패 {str(e)[:60]}")
            continue
        finally:
            time.sleep(0.25)
        if ops is None:
            print(f"[GR] {slug}: 페이지 있음, 공고 목록 없음 ({name})")
            continue
        hits = [o for o in ops if fc.is_safety(o)]
        print(f"[GR] {slug}: 있음 '{name}' 공고 {len(ops)} 안전·보건 {len(hits)}" + "".join(f"\n      · {h.get('title')} | 마감 {fc.kst_date(h.get('dueDate')) or '상시'} | {fc.place_of(fc.positions(h))[:30]}" for h in hits[:6]))
    # 나인하이어 구조
    for slug in cfg.get("ninehire", []):
        for path in ("/job_posting", "/"):
            try:
                st, t = req(f"https://{slug}.ninehire.site{path}")
            except Exception as e:
                print(f"[NH] {slug}{path}: {str(e)[:60]}")
                continue
            nd = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', t, re.S)
            apis = sorted(set(re.findall(r"https://[a-z0-9.-]*ninehire[a-z0-9.-]*/[A-Za-z0-9_/.-]{3,60}", t)))[:15]
            print(f"[NH] {slug}{path}: {st} len={len(t)} next={'Y' if nd else 'N'} apis={apis}")
            if nd:
                s = nd.group(1)
                print("      NEXT keys:", s[:1500].replace("\n", " "))
                i = s.find("job_posting") if "job_posting" in s else s.find("title")
                print("      ...", s[max(0, i - 300):i + 900].replace("\n", " "))
            else:
                print("      HTML:", re.sub(r"\s+", " ", t[:1200]))
            break
        time.sleep(0.3)
    # 워크데이
    for w in cfg.get("workday", []):
        t, wd, site = w
        url = f"https://{t}.{wd}.myworkdayjobs.com/wday/cxs/{t}/{site}/jobs"
        found, kr = [], 0
        for q in ("Korea", "Korea EHS", "Korea Safety", "Korea 안전"):
            try:
                st, body = req(url, data=json.dumps({"appliedFacets": {}, "limit": 20, "offset": 0, "searchText": q}).encode(),
                               headers={"Content-Type": "application/json", "Accept": "application/json"})
                d = json.loads(body)
            except Exception as e:
                print(f"[WD] {t}/{site}: {str(e)[:70]}")
                break
            if q == "Korea":
                kr = sum(1 for p in d.get("jobPostings", []) if KR.search(p.get("locationsText", "") + " " + p.get("externalPath", "")))
            for p in d.get("jobPostings", []):
                if SAFE.search(p.get("title", "")) and KR.search(p.get("locationsText", "") + " " + p.get("externalPath", "")):
                    found.append(f"{p.get('title')} | {p.get('locationsText')} | {p.get('postedOn')} | {p.get('externalPath')}")
            time.sleep(0.3)
        else:
            print(f"[WD] {t}/{site}: 'Korea' 검색 20건 중 한국 근무 {kr} / 한국 안전·보건 {len(set(found))}" + "".join(f"\n      · {x}" for x in sorted(set(found))[:8]))
    # 스마트리크루터스
    for cid in cfg.get("smartrecruiters", []):
        try:
            st, body = req(f"https://api.smartrecruiters.com/v1/companies/{cid}/postings?country=kr&limit=100")
            d = json.loads(body)
            items = d.get("content", [])
            hits = [p for p in items if SAFE.search(p.get("name", ""))]
            print(f"[SR] {cid}: 한국 공고 {d.get('totalFound')} 안전·보건 {len(hits)}" + "".join(f"\n      · {p.get('name')} | {(p.get('location') or {}).get('city')} | {p.get('releasedDate')} | {p.get('id')}" for p in hits[:8]))
        except Exception as e:
            print(f"[SR] {cid}: {str(e)[:60]}")
        time.sleep(0.2)
    # 그린하우스
    for tok in cfg.get("greenhouse", []):
        try:
            total, items = fc.gh_jobs({"token": tok, "company": tok})
            print(f"[GH] {tok}: 공고 {total} 국내 안전·보건 {len(items)}" + "".join(f"\n      · {i['title']}" for i in items[:6]))
        except Exception as e:
            print(f"[GH] {tok}: {str(e)[:60]}")
        time.sleep(0.2)
    # 레버
    for tok in cfg.get("lever", []):
        try:
            st, body = req(f"https://api.lever.co/v0/postings/{tok}?mode=json")
            d = json.loads(body)
            hits = [p for p in d if SAFE.search(p.get("text", "")) and KR.search(json.dumps(p.get("categories", {})))]
            print(f"[LV] {tok}: 공고 {len(d)} 한국 안전·보건 {len(hits)}" + "".join(f"\n      · {p.get('text')} | {p.get('categories', {}).get('location')} | {p.get('hostedUrl')}" for p in hits[:6]))
        except Exception as e:
            print(f"[LV] {tok}: {str(e)[:60]}")
        time.sleep(0.2)


if __name__ == "__main__":
    main()
