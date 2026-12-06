#!/usr/bin/env python3
"""LocalAreaAI cluster bridge (standard library only).
Sits in front of llama-server (which splits one big model across your machines via llama.cpp RPC).
 - password-protects the model (token = sha256(group|password), same as the web app)
 - proxies /v1/chat/completions (streaming)
 - provides web_search and fetch_url tools
 - serves the web app at http://localhost:PORT so the page and bridge share one origin
"""
import argparse,hashlib,hmac,html,ipaddress,json,mimetypes,os,re,socket,time,urllib.parse,urllib.request
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
ap=argparse.ArgumentParser()
ap.add_argument('--group',required=True);ap.add_argument('--password',required=True)
ap.add_argument('--port',type=int,default=8080);ap.add_argument('--llama',default='http://127.0.0.1:8081')
ap.add_argument('--workers',default='');a=ap.parse_args()
TOKEN=hashlib.sha256((a.group.lower()+'|'+a.password).encode()).hexdigest()
WEB=os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
STAT={'tokens':0,'start':time.time()}
UA={'User-Agent':'Mozilla/5.0 LocalAreaAI'}
clean=lambda s:html.unescape(re.sub(r'<[^>]+>','',s)).strip()

def safe_url(u):
    p=urllib.parse.urlparse(u)
    if p.scheme not in('http','https') or not p.hostname:raise ValueError('only http(s) URLs')
    for f in socket.getaddrinfo(p.hostname,None):
        ip=ipaddress.ip_address(f[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:raise ValueError('private addresses are blocked')
    return u
def search(q):
    h=urllib.request.urlopen(urllib.request.Request('https://html.duckduckgo.com/html/?q='+urllib.parse.quote(q),headers=UA),timeout=15).read().decode('utf8','ignore')
    out=[]
    for m in re.finditer(r'class="result__a" href="([^"]+)"[^>]*>(.*?)</a>.*?class="result__snippet"[^>]*>(.*?)</a>',h,re.S):
        l=m.group(1);mm=re.search(r'uddg=([^&]+)',l);l=urllib.parse.unquote(mm.group(1)) if mm else l
        out.append({'title':clean(m.group(2)),'url':l,'snippet':clean(m.group(3))})
        if len(out)>=6:break
    return out
def fetch(u):
    r=urllib.request.urlopen(urllib.request.Request(safe_url(u),headers=UA),timeout=15)
    t=r.read(1500000).decode('utf8','ignore')
    if '<html' in t[:2000].lower():t=re.sub(r'(?is)<(script|style|nav|footer)[^>]*>.*?</\1>','',t);t=clean(t)
    return {'text':re.sub(r'\s+',' ',t)[:8000]}

class H(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.0'
    def log_message(self,*x):pass
    def cors(self):
        for k,v in(('Access-Control-Allow-Origin',self.headers.get('Origin','*')),('Access-Control-Allow-Headers','Authorization, Content-Type'),('Access-Control-Allow-Methods','GET, POST, OPTIONS'),('Access-Control-Allow-Private-Network','true'),('Vary','Origin')):self.send_header(k,v)
    def out(self,code,body=b'',ct='application/json'):
        self.send_response(code);self.cors();self.send_header('Content-Type',ct);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def authed(self):return hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+TOKEN)
    def do_OPTIONS(self):self.out(204)
    def do_GET(self):
        u=urllib.parse.urlparse(self.path);q=urllib.parse.parse_qs(u.query)
        if u.path.startswith(('/cluster/','/tools/')):
            if not self.authed():return self.out(401,b'{"error":"unauthorized"}')
            try:
                if u.path=='/cluster/info':
                    try:model=json.load(urllib.request.urlopen(a.llama+'/v1/models',timeout=5))['data'][0]['id']
                    except Exception:return self.out(503,b'{"error":"llama-server is not running"}')
                    r={'model':os.path.basename(model),'workers':[w for w in a.workers.split(',') if w],'tokens':STAT['tokens'],'uptime':int(time.time()-STAT['start'])}
                elif u.path=='/tools/search':r=search(q['q'][0])
                elif u.path=='/tools/fetch':r=fetch(q['url'][0])
                else:return self.out(404,b'{}')
                return self.out(200,json.dumps(r).encode())
            except Exception as e:return self.out(502,json.dumps({'error':str(e)}).encode())
        rel=urllib.parse.unquote(u.path).lstrip('/') or 'index.html'
        f=os.path.realpath(os.path.join(WEB,rel))
        if not f.startswith(WEB+os.sep) or os.path.relpath(f,WEB).startswith(('cluster','.')) or not os.path.isfile(f):return self.out(404,b'not found','text/plain')
        self.out(200,open(f,'rb').read(),mimetypes.guess_type(f)[0] or 'application/octet-stream')
    def do_POST(self):
        if self.path!='/v1/chat/completions':return self.out(404,b'{}')
        if not self.authed():return self.out(401,b'{"error":"unauthorized"}')
        body=self.rfile.read(int(self.headers.get('Content-Length',0)))
        try:resp=urllib.request.urlopen(urllib.request.Request(a.llama+'/v1/chat/completions',data=body,headers={'Content-Type':'application/json'}),timeout=600)
        except Exception as e:return self.out(502,json.dumps({'error':str(e)}).encode())
        self.send_response(200);self.cors();self.send_header('Content-Type',resp.headers.get('Content-Type','text/event-stream'));self.send_header('Cache-Control','no-cache');self.end_headers()
        try:
            for line in resp:
                if line.startswith(b'data:') and b'"content"' in line:STAT['tokens']+=1
                self.wfile.write(line);self.wfile.flush()
        except (BrokenPipeError,ConnectionResetError):pass

if __name__=='__main__':
    ip=socket.gethostbyname(socket.gethostname()) if False else 'localhost'
    print(f'LocalAreaAI bridge on http://localhost:{a.port}  (group "{a.group}")\nOpen that URL on THIS computer, join the group, and the cluster connects automatically.')
    ThreadingHTTPServer(('0.0.0.0',a.port),H).serve_forever()
