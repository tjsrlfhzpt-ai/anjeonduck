import urllib.request,re,urllib.parse,time
UA={"User-Agent":"Mozilla/5.0 (compatible; safeplum-jobs/1.0; +https://safeplum.com)"}
def g(u,d=None):
    t=time.time()
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,data=d,headers=UA),timeout=30);b=r.read().decode('utf-8','replace');print('##',u,d,r.status,len(b),round(time.time()-t,1));return b
    except Exception as e: print('##',u,repr(e));return ''
b=g('https://job.alio.go.kr/recruit.do')
i=b.find('근무분야</th>'); s=re.sub(r'\s+',' ',b[i:]); 
print('INPUTS',re.findall(r'<(?:input|select|option)[^>]*>[^<]{0,30}(?:</?label[^>]*>[^<]{0,20})?',s)[:80])
print('JS',re.sub(r'\s+',' ',' '.join(re.findall(r'function (?:fn_search|goPage|search\w*)\b.*?\n\s*\}',b,re.S)))[:2500])
j=b.rfind('<tbody'); print('ROWS',re.sub(r'\s+',' ',b[j-1200:j+3500]))
def rows(c):
    k=c.rfind('<tbody'); t=c[k:]; return re.findall(r'idx=(\d+)',t), re.findall(r'goPage\((\d+)\)',c)
for q in ("ongoing=Y","ing=2","ing=1&pageNo=2","pageNo=30","pageNo=100","detail_code=R600023&pageNo=1"):
    c=g('https://job.alio.go.kr/recruit.do?'+q); r,p=rows(c); print(r,p[-4:]); print(re.findall(r'<td[^>]*>\s*(\d{1,5})\s*</td>',c[c.rfind('<tbody'):])[:3])
