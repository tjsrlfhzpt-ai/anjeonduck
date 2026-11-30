#!/usr/bin/env python3
"""배포 뒤 검색엔진에 '바뀐 주소'만 알린다(IndexNow). 빙·네이버 등이 받는다. 실패해도 배포에는 영향을 주지 않는다(경고만).

2026-11-30: 예전에는 배포할 때마다 사이트맵 전체(약 3천 개)를 보냈다. IndexNow 는 바뀐 주소만 알리라고 되어 있어
반복 대량 제출은 무시되거나 제한될 수 있다. 이제는 두 단계로 나눈다.
  1) 빌드 작업:  python3 scripts/indexnow.py --diff <이전 배포의 page-hashes.json> _site
     → 새 빌드의 _site/page-hashes.json 과 비교해 바뀐(또는 새로 생긴) 주소를 _site/indexnow-changed.json 에 적는다.
       이전 지문을 받지 못했으면(이 방식의 첫 배포 등) 전체 주소를 한 번 적는다(예전 방식과 같음).
  2) 배포 작업:  python3 scripts/indexnow.py
     → 방금 배포된 사이트의 indexnow-changed.json 을 읽어 그 주소만 보낸다. 0개면 보내지 않는다.
  수동 전체 제출이 필요하면: python3 scripts/indexnow.py --all
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
site = json.loads((ROOT / "config/site.json").read_text(encoding="utf-8"))
base = (site.get("base_url") or "").rstrip("/")
key = str(site.get("indexnow_key") or "")


def diff_mode(prev_path, out_dir):
    out = Path(out_dir)
    new = json.loads((out / "page-hashes.json").read_text(encoding="utf-8"))
    try:
        prev = json.loads(Path(prev_path).read_text(encoding="utf-8"))
        if not isinstance(prev, dict) or not prev:
            raise ValueError("빈 지문")
    except Exception as ex:  # noqa: BLE001
        print("IndexNow: 이전 배포 지문이 없어 이번 한 번은 전체 주소를 변경으로 봄 →", ex)
        prev = {}
    changed = sorted(u for u, h in new.items() if prev.get(u) != h)
    (out / "indexnow-changed.json").write_text(json.dumps({"urls": changed}, ensure_ascii=False), encoding="utf-8")
    print(f"IndexNow: 바뀐 주소 {len(changed)}개 / 전체 {len(new)}개")


def submit(urls):
    host = re.sub(r"^https?://", "", base)
    body = json.dumps({"host": host, "key": key, "keyLocation": f"{base}/{key}.txt", "urlList": urls}).encode("utf-8")
    for ep in ("https://api.indexnow.org/indexnow", "https://searchadvisor.naver.com/indexnow"):
        try:
            req = urllib.request.Request(ep, data=body, headers={"Content-Type": "application/json; charset=utf-8"}, method="POST")
            with urllib.request.urlopen(req, timeout=20) as r:
                print(f"IndexNow: {ep} → {r.status} (주소 {len(urls)}개)")
        except Exception as ex:  # noqa: BLE001
            print(f"IndexNow: {ep} 실패(경고) → {ex}")


def sitemap_urls():
    xml = urllib.request.urlopen(base + "/sitemap.xml", timeout=20).read().decode("utf-8")
    urls = re.findall(r"<loc>([^<]+)</loc>", xml)
    if "<sitemapindex" in xml:
        subs, urls = urls, []
        for sm in subs:
            try:
                urls += re.findall(r"<loc>([^<]+)</loc>", urllib.request.urlopen(sm, timeout=20).read().decode("utf-8"))
            except Exception as ex:  # noqa: BLE001
                print("IndexNow: 하위 사이트맵을 읽지 못함 →", sm, ex)
    return urls


def main(argv):
    if len(argv) >= 3 and argv[0] == "--diff":
        diff_mode(argv[1], argv[2])
        return
    if not base or not re.match(r"^[a-f0-9]{16,64}$", key):
        print("IndexNow: base_url 또는 indexnow_key 가 없어 건너뜀")
        return
    try:
        if argv[:1] == ["--all"]:
            urls = sitemap_urls()
        else:
            d = json.loads(urllib.request.urlopen(base + "/indexnow-changed.json", timeout=20).read().decode("utf-8"))
            urls = [base + "/" + u for u in d.get("urls", [])]
    except Exception as ex:  # noqa: BLE001
        print("IndexNow: 목록을 읽지 못해 건너뜀 →", ex)
        return
    urls = urls[:10000]
    if not urls:
        print("IndexNow: 바뀐 주소가 없어 보내지 않음")
        return
    submit(urls)


if __name__ == "__main__":
    main(sys.argv[1:])
