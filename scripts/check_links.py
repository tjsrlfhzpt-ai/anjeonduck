#!/usr/bin/env python3
"""빌드된 _site 안의 외부 링크를 점검한다. 끊긴 링크 목록을 출력(빌드는 막지 않음).

GitHub Actions에서 주 1회 실행. 결과는 Actions 실행 요약(Summary)에 표로 남는다.

2026-12-10 수정 — 링크가 8천여 개로 늘어 점검이 30분 넘게 끝나지 않고 그 뒤 배포가 모두 대기한 문제:
- 우리 사이트(safeplum.com) 주소와 검색 결과 주소(search.naver.com)는 점검하지 않음(내부 링크는 빌드에서 확인)
- 같은 '사이트+경로' 묶음(예: 법령정보센터 질의회시 2천여 건)은 주마다 돌아가며 최대 SAMPLE_MAX 개만 점검
- 전체 시간 예산(LINK_BUDGET_SEC, 기본 600초)을 넘기면 남은 주소는 '미점검'으로 남기고 끝냄
- 응답 본문은 법령정보센터 오류 판별에만 읽고, 그 밖은 상태 코드만 봄
"""
import datetime as dt
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from pathlib import Path

SITE = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
SKIP_HOSTS = ("safeplum.com", "www.safeplum.com", "search.naver.com")
SAMPLE_MAX = int(os.environ.get("LINK_SAMPLE_MAX", "40"))
BUDGET = int(os.environ.get("LINK_BUDGET_SEC", "600"))
TIMEOUT = 15
DEADLINE = time.monotonic() + BUDGET

links = set()
for f in SITE.rglob("*.html"):
    for u in re.findall(r'href="(https?://[^"]+)"', f.read_text(encoding="utf-8")):
        u = unescape(u)
        # 법령 전문 페이지의 조문별 원문 링크(1천여 개)는 같은 법령 주소 + 조번호라 법령 주소 하나만 점검
        if "law.go.kr/" in u and re.search(r"/%EC%A0%9C\d+%EC%A1%B0|/제\d+조", u):
            u = re.sub(r"/(%EC%A0%9C\d+%EC%A1%B0.*|제\d+조.*)$", "", u)
        links.add(u)

groups = {}
skipped_host = 0
for u in sorted(links):
    p = urllib.parse.urlsplit(u)
    if p.hostname in SKIP_HOSTS:
        skipped_host += 1
        continue
    groups.setdefault((p.hostname, p.path), []).append(u)

week = dt.date.today().isocalendar()[1]
targets, sampled_out = [], 0
for key, us in groups.items():
    if len(us) <= SAMPLE_MAX:
        targets += us
        continue
    start = (week * SAMPLE_MAX) % len(us)  # 주마다 다른 묶음 → 몇 주에 걸쳐 전체를 한 번씩
    pick = (us[start:] + us[:start])[:SAMPLE_MAX]
    targets += pick
    sampled_out += len(us) - len(pick)


def check(u):
    if time.monotonic() > DEADLINE:
        return u, "SKIP"
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 safeplum-linkcheck"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            if "law.go.kr" in u:
                body = r.read(200000).decode("utf-8", "ignore")
                # 법령정보센터는 없는 주소도 200으로 오류 안내를 돌려준다
                if "정확한 한글 주소명인지" in body or "요청하신 페이지를 찾을 수" in body:
                    return u, "법령정보센터 오류 안내 페이지"
            return u, None
    except Exception as ex:  # noqa: BLE001
        return u, str(ex)[:120]


t0 = time.monotonic()
with ThreadPoolExecutor(8) as ex:
    results = list(ex.map(check, targets))
bad = [(u, err) for u, err in results if err and err != "SKIP"]
not_checked = sum(1 for _, err in results if err == "SKIP")
head = (f"외부 링크 {len(links)}개 — 점검 {len(targets) - not_checked}개, 문제 {len(bad)}개 "
        f"(자체·검색 주소 제외 {skipped_host}, 큰 묶음 이번 주 생략 {sampled_out}, 시간 예산 초과 미점검 {not_checked}) "
        f"· {time.monotonic() - t0:.0f}초")
print(head)
for u, err in bad:
    print(f"  ✗ {u}\n    {err}")
summary = os.environ.get("GITHUB_STEP_SUMMARY")
if summary:
    with open(summary, "a", encoding="utf-8") as s:
        s.write(f"### 링크 점검\n\n{head}\n\n")
        if bad:
            s.write("| 주소 | 오류 |\n|---|---|\n")
            for u, err in bad:
                s.write(f"| {u} | {err} |\n")
