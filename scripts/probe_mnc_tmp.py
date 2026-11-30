import re,urllib.request,json
UA="Mozilla/5.0 (compatible; SafePlumJobs/1.0; +https://safeplum.com/jobs/)"
def get(u):
    r=urllib.request.Request(u,headers={"User-Agent":UA,"Accept-Language":"ko,en"})
    with urllib.request.urlopen(r,timeout=30) as f: return f.status,f.read().decode("utf-8","replace")
for host in ["basf.jobs","jobs.linde.com","www.henkel.com","careers.merckgroup.com","jobs.covestro.com","careers.evonik.com","www.airliquide.com","jobs.siemens.com","careers.se.com","careers.abb"]:
    try:
        st,t=get(f"https://{host}/robots.txt"); print(f"[robots] {host} {st}\n   "+"\n   ".join([l for l in t.splitlines() if l.strip() and not l.startswith('#')][:15]))
    except Exception as e: print(f"[robots] {host}: {str(e)[:80]}")
for u in ["https://basf.jobs/search/?q=&locationsearch=Korea&sortColumn=referencedate&sortDirection=desc",
          "https://basf.jobs/services/rss/job/?locale=en_US&keywords=(Korea)",
          "https://jobs.linde.com/search/?q=&locationsearch=Korea",
          "https://jobs.covestro.com/search/?q=&locationsearch=Korea",
          "https://www.henkel.com/careers/find-your-job-apply?country=KR",
          "https://careers.merckgroup.com/global/en/search-results?keywords=Korea",
          "https://careers.evonik.com/en/search/?location=Korea"]:
    try:
        st,t=get(u)
        links=sorted(set(re.findall(r'href="([^"]*/job[^"]*)"',t)))[:15]
        titles=re.findall(r'class="jobTitle-link"[^>]*>([^<]+)<',t)[:15]
        print(f"[PAGE] {u} {st} len={len(t)}\n   titles={titles}\n   links={links}\n   items={re.findall(r'<item>.*?<title>(.*?)</title>',t,re.S)[:10]}")
        if not titles and not links:
            print("   TEXT:", re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',re.sub(r'<script.*?</script>|<style.*?</style>',' ',t,flags=re.S)))[:600])
            print("   API:", sorted(set(re.findall(r'https?://[^"\'\s]*(?:api|search|jobs)[^"\'\s]{0,80}',t)))[:15])
    except Exception as e: print(f"[PAGE] {u}: {str(e)[:100]}")
