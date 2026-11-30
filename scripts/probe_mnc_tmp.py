import re,urllib.request,gzip
UA="Mozilla/5.0 (compatible; SafePlumJobs/1.0; +https://safeplum.com/jobs/)"
def get(u):
    r=urllib.request.Request(u,headers={"User-Agent":UA,"Accept-Language":"ko,en"})
    with urllib.request.urlopen(r,timeout=40) as f:
        b=f.read()
        if b[:2]==b'\x1f\x8b': b=gzip.decompress(b)
        return f.status,b.decode("utf-8","replace")
st,t=get("https://basf.jobs/robots.txt"); print("BASF robots tail:", [l for l in t.splitlines() if 'itemap' in l or 'Disallow' in l][-8:])
for u in ["https://basf.jobs/sitemap.xml","https://www.henkel.com/robots.txt"]:
    try:
        st,t=get(u); locs=re.findall(r"<loc>\s*([^<\s]+)",t)
        print(f"[SM] {u} {st} len={len(t)} locs={len(locs)} sample={locs[:5]}")
        if 'robots' in u: print("  henkel sitemap lines:", [l for l in t.splitlines() if 'itemap' in l.lower()][:10])
        kr=[l for l in locs if re.search(r"/job/(Ulsan|Yeosu|Ansan|Gunsan|Seoul|Dongtan|Suwon|Gimcheon|Onsan|Hwaseong|Pyeongtaek|Gumi|Yesan|Jincheon|Cheongju|Cheonan|Asan|Incheon|Songdo)",l,re.I)]
        print("  KR locs:", len(kr), kr[:30])
        subs=[l for l in locs if l.endswith('.xml')][:5]
        for s in subs:
            st2,t2=get(s); l2=re.findall(r"<loc>\s*([^<\s]+)",t2); kr2=[l for l in l2 if re.search(r"/job/(Ulsan|Yeosu|Ansan|Gunsan|Seoul|Dongtan|Suwon|Onsan|Hwaseong|Pyeongtaek|Gumi|Cheongju|Cheonan|Incheon)",l,re.I)]
            print(f"  [sub] {s} locs={len(l2)} KR={len(kr2)} {kr2[:20]}")
    except Exception as e: print(u, str(e)[:100])
try:
    st,t=get("https://basf.jobs/search/?q=&locationsearch=Korea")
    i=t.find("Yeosu"); print("BASF search around Yeosu:", re.sub(r'\s+',' ',t[max(0,i-600):i+400]))
    print("jobTitle occurrences:", t.count("jobTitle"), "data-row", t.count("data-row"))
except Exception as e: print(e)
try:
    st,t=get("https://careers.evonik.com/en/careers/jobs/job.html?jobId=R51129")
    print("EVONIK title:", re.findall(r"<title>(.*?)</title>",t,re.S)[:1], "Korea" in t, re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',re.sub(r'<script.*?</script>|<style.*?</style>',' ',t,flags=re.S)))[:500])
except Exception as e: print(e)
