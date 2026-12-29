import urllib.request,re,urllib.parse,time
UA={"User-Agent":"Mozilla/5.0 (compatible; safeplum-jobs/1.0; +https://safeplum.com)"}
def g(u):
    t=time.time()
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30);b=r.read().decode('utf-8','replace');print('##',u,r.status,len(b),round(time.time()-t,1),r.headers.get('Content-Type'));return b
    except Exception as e: print('##',u,repr(e),getattr(e,'code',''));return ''
print(g('https://job.alio.go.kr/robots.txt')[:500])
b=g('https://job.alio.go.kr/recruit.do')
f=re.search(r'<form.*?</form>',b,re.S)
print(re.sub(r'\n\s*\n+','\n',f[0])[:9000] if f else b[:2000])
i=b.find('<tbody'); print('TBODY',b[i:i+3500])
i=b.find('goPage'); print('PAGE',re.findall(r'.{0,80}goPage.{0,120}',b)[:6])
for q in ({"title":"안전"},{"title":"안전","search_yn":"Y","pageNo":1},{"title":"보건","search_yn":"Y","pageNo":1},{"org_name":"한국전력","search_yn":"Y","pageNo":1}):
    c=g('https://job.alio.go.kr/recruit.do?'+urllib.parse.urlencode(q)); print(re.findall(r'recruitview\.do\?[^"\']*["\'][^>]*>\s*([^<]{3,80})',c)[:12]); print(re.findall(r'총[^<]{0,20}<[^>]*>[^<]*',c)[:3])
v=g('https://job.alio.go.kr/recruitview.do?idx=308400'); i=v.find('표준직무'); print(re.sub(r'\n\s*\n+','\n',v[max(0,i-3000):i+4500]))
