import urllib.request,re,sys,json
sys.argv=['x']
UA={"User-Agent":"Mozilla/5.0 (compatible; safeplum-jobs/1.0; +https://safeplum.com)"}
for u in("https://job.alio.go.kr/recruit.do","https://job.cleaneye.go.kr/robots.txt","https://job.cleaneye.go.kr/","https://job.cleaneye.go.kr/user/recruitment.do","https://www.cleaneye.go.kr/robots.txt"):
    try:
        b=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=25).read().decode('utf-8','replace'); print('##',u,len(b)); 
        if 'alio' in u: print('SEL',re.findall(r'<select[^>]*>\s*<option value="10"[^>]*>',b), re.findall(r'[^\n]*(?:pageSet|setPage|rowCnt|pageSize)[^\n]*',b)[:8])
        else: print(re.sub(r'\s+',' ',b)[:1500]); print(sorted(set(re.findall(r'(?:href|action)="([^"#]+\.do[^"]*)"',b)))[:40])
    except Exception as e: print('##',u,repr(e))
import fetch_alio_web as f
try: f.main()
finally:
    import os
    print('NEARMISS'); s=json.load(open('cache/alio_seen.json'))['items'] if os.path.exists('cache/alio_seen.json') else {}
