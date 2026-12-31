#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""색인 점검 — 빌드 결과(_site)에서 검색엔진이 색인하지 못하거나 헷갈릴 만한 것을 찾는다(2027-01-01).
쓰기: python3 build.py && python3 scripts/index_check.py [_site]   오류가 있으면 끝값 1.
오류: 사이트맵 주소의 파일 없음 / noindex·robots 차단·이동(refresh) 페이지가 사이트맵에 있음 / canonical 이 없거나 다른 주소 / 중복 주소
주의: 제목·설명 없음이나 중복, h1 없음, 본문이 아주 짧음, 안에서 거는 링크가 없는 페이지(고아), 색인 대상인데 사이트맵에 없음"""
import collections, html, re, sys, urllib.parse as U
from pathlib import Path

S = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
BASE = re.search(r"Sitemap:\s*(https?://[^/\s]+)", (S / "robots.txt").read_text("utf-8")).group(1)
DIS = [d for d in re.findall(r"^Disallow:\s*(\S+)", (S / "robots.txt").read_text("utf-8"), re.M)]
err, warn = collections.defaultdict(list), collections.defaultdict(list)


def locs(p):
    return [html.unescape(x) for x in re.findall(r"<loc>(.*?)</loc>", p.read_text("utf-8"))]


def f_of(url):
    q = U.unquote(U.urlsplit(url).path)
    return S / (q.lstrip("/") + ("index.html" if q.endswith("/") else ""))


urls, per = [], {}
for m in locs(S / "sitemap.xml"):
    p = f_of(m)
    if not p.exists():
        err["사이트맵 파일 없음"].append(m); continue
    per[p.name] = locs(p); urls += per[p.name]
for u, n in collections.Counter(urls).items():
    if n > 1: err["사이트맵에 같은 주소가 두 번"].append(u)
inmap = {U.unquote(u) for u in urls}

page = {}
for p in S.rglob("*.html"):
    if p.name == "404.html" or re.fullmatch(r"(google|naver)[0-9a-f]+\.html", p.name): continue   # 소유 확인 파일 제외
    t = p.read_text("utf-8", "ignore"); r = p.relative_to(S).as_posix()
    u = BASE + "/" + (r[:-10] if r.endswith("index.html") else r)
    head = t.split("</head>", 1)[0]
    g = lambda rx, s=head: (lambda m: html.unescape(m.group(1)).strip() if m else "")(re.search(rx, s, re.S | re.I))
    body = re.sub(r"<(script|style|header|footer|nav|template)\b.*?</\1>", " ", t.split("</head>", 1)[-1], flags=re.S | re.I)
    page[u] = dict(robots=g(r'<meta name="robots" content="([^"]*)"'), canon=g(r'<link rel="canonical" href="([^"]*)"'), title=g(r"<title>(.*?)</title>"),
                   desc=g(r'<meta name="description" content="([^"]*)"'), refresh=bool(re.search(r'http-equiv="refresh"', head, re.I)),
                   h1=len(re.findall(r"<h1\b", t)), n=len(re.sub(r"\s+", "", html.unescape(re.sub(r"<[^>]+>", " ", body)))),
                   links=re.findall(r'<a\b[^>]*?href="([^"#?]+)', t))
for u in urls:
    x = page.get(U.unquote(u))
    if x is None:
        if not f_of(u).exists(): err["사이트맵 주소의 페이지 없음"].append(u)
        continue
    if "noindex" in x["robots"]: err["noindex 인데 사이트맵에 있음"].append(u)
    if x["refresh"]: err["이동 페이지가 사이트맵에 있음"].append(u)
    if any(U.urlsplit(u).path.startswith(d) for d in DIS): err["robots 로 막은 주소가 사이트맵에 있음"].append(u)
    if not x["canon"]: err["canonical 없음"].append(u)
    elif U.unquote(x["canon"]) != U.unquote(u): err["canonical 이 다른 주소"].append(f'{u} → {x["canon"]}')
linked = set()
for u, x in page.items():
    for h in x["links"]:
        if not h.startswith(("mailto:", "tel:", "javascript:", "data:")):
            v = U.unquote(U.urljoin(u, html.unescape(h)))
            if v != u: linked.add(v)
JS = {BASE + "/board/view/"}   # 글마다 community.js 가 대표 주소를 넣는 화면
idx = {u: x for u, x in page.items() if "noindex" not in x["robots"] and not x["refresh"] and u not in JS}
for k, name in (("title", "제목"), ("desc", "설명")):
    c = collections.defaultdict(list)
    for u, x in idx.items():
        if x[k]: c[x[k]].append(u)
        else: warn[name + " 없음"].append(u)
    for v, l in c.items():
        if len(l) > 1: warn[name + " 중복"].append(f"{len(l)}쪽 「{v[:60]}」 {l[0]}")
for u, x in idx.items():
    if not x["h1"]: warn["h1 없음"].append(u)
    if x["n"] < 200: warn["본문 200자 미만"].append(f'{x["n"]}자 {u}')
    if u not in linked and u != BASE + "/": warn["안에서 거는 링크가 없음"].append(u)
    if u not in inmap: warn["색인 대상인데 사이트맵에 없음"].append(u)

print(f"사이트맵 {len(urls)}개(" + ", ".join(f"{k[8:-4]} {len(v)}" for k, v in per.items()) + f") · 페이지 {len(page)}개 · 색인 대상 {len(idx)}개")
for tag, d in (("오류", err), ("주의", warn)):
    for k, l in d.items():
        print(f"[{tag}] {k}: {len(l)}건")
        for v in l[:8]: print("   -", v)
print(f"결과: 오류 {sum(map(len, err.values()))}건 · 주의 {sum(map(len, warn.values()))}건")
sys.exit(1 if err else 0)
