// Browser-side agent tools: code, files, zip, Wikipedia, plus web search/fetch through the cluster bridge.
export const FS=new Map(),dirty=new Set();const CAP=250000;
const norm=p=>String(p).replace(/\\/g,'/').replace(/^\/+/,'').replace(/\.\.\/?/g,'');
export const setFile=(p,c)=>{p=norm(p);FS.set(p,String(c).slice(0,CAP));dirty.add(p)};
export const loadFiles=fl=>{(fl||[]).forEach(([p,c])=>FS.set(norm(p),c))};
let _z,_py;const JSZip=async()=>_z??=(await import('https://esm.run/jszip')).default;
const py=async()=>_py??=await(await import('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs')).loadPyodide();
const bridge=(env,path)=>fetch(env.bridge.url+path,{headers:{Authorization:'Bearer '+env.bridge.tok}}).then(r=>r.ok?r.json():Promise.reject(Error('bridge '+r.status)));

export const TOOLS={
  python:{d:'Run Python 3 (numpy/pandas etc. auto-load). args {code}. The workspace files are in the working directory; files you create there are saved.',
    async run({code},env){const p=await py();let out='';p.setStdout({batched:s=>out+=s+'\n'});p.setStderr({batched:s=>out+=s+'\n'});
      await p.loadPackagesFromImports(code).catch(()=>{});p.FS.mkdirTree('/work');
      for(const[k,v]of FS){p.FS.mkdirTree(('/work/'+k).replace(/\/[^/]*$/,''));p.FS.writeFile('/work/'+k,v)}
      try{const r=await p.runPythonAsync('import os\nos.chdir("/work")\n'+code);if(r!==undefined&&!out)out=String(r)}catch(e){out+=String(e.message).split('\n').slice(-6).join('\n')}
      for(const n of p.runPython('import os\n[os.path.join(d,f)[6:] for d,_,fs in os.walk("/work") for f in fs]').toJs()){try{const t=p.FS.readFile('/work/'+n,{encoding:'utf8'});if(FS.get(n)!==t)setFile(n,t)}catch{}}
      return out.slice(0,4000)||'(no output)'}},
  javascript:{d:'Run JavaScript in a sandbox (console.log works, last expression is returned). args {code}.',
    run:({code})=>new Promise(res=>{const src="const L=[];console.log=(...a)=>L.push(a.map(String).join(' '));onmessage=async e=>{try{const r=await(0,eval)(e.data);if(r!==undefined)L.push(String(r))}catch(x){L.push('Error: '+x.message)}postMessage(L.join('\\n'))}";
      const w=new Worker(URL.createObjectURL(new Blob([src])));const t=setTimeout(()=>{w.terminate();res('Timed out after 6s')},6000);
      w.onmessage=e=>{clearTimeout(t);w.terminate();res(e.data.slice(0,4000)||'(no output)')};w.postMessage(code)})},
  wikipedia:{d:'Look up Wikipedia. args {query}.',
    async run({query}){const r=await(await fetch('https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch='+encodeURIComponent(query)+'&gsrlimit=2&prop=extracts&exintro=1&explaintext=1&exlimit=2&format=json&origin=*')).json();
      return Object.values(r.query?.pages||{}).map(p=>`# ${p.title}\n${(p.extract||'').slice(0,1500)}`).join('\n\n')||'No results'}},
  web_search:{needs:'bridge',d:'Search the web. args {query}.',
    async run({query},env){return (await bridge(env,'/tools/search?q='+encodeURIComponent(query))).map(r=>`${r.title}\n${r.url}\n${r.snippet}`).join('\n\n')||'No results'}},
  fetch_url:{needs:'bridge',d:'Fetch a web page as text. args {url}.',
    async run({url},env){return (await bridge(env,'/tools/fetch?url='+encodeURIComponent(url))).text}},
  write_file:{d:'Create or overwrite a workspace file. args {path, content}. All written files are given to the user as a .zip download.',
    run:({path,content})=>(setFile(path,content),`Wrote ${norm(path)} (${String(content).length} chars)`)},
  read_file:{d:'Read a workspace file (including files from attached zips). args {path}.',
    run:({path})=>FS.has(norm(path))?FS.get(norm(path)).slice(0,6000):'File not found. Use list_files.'},
  list_files:{d:'List workspace files. args {}.',run:()=>[...FS.keys()].join('\n')||'(empty)'},
};
export function toolPrompt(env){
  const ks=Object.keys(TOOLS).filter(k=>!TOOLS[k].needs||env[TOOLS[k].needs]);
  return '\n\nYou can use tools. To call one, reply with ONLY a block like:\n```tool\n{"name":"python","args":{"code":"print(2+2)"}}\n```\nThen wait for the result. One tool per reply. When you have the final answer, reply normally with no tool block. Only use tools when they really help (calculation, code, files, fresh facts).\nTools:\n'+ks.map(k=>`- ${k}: ${TOOLS[k].d}`).join('\n');
}
export function parseCall(t){
  const m=t.match(/```tool\s*([\s\S]*?)```/)||t.match(/<tool_call>\s*([\s\S]*?)<\/tool_call>/)||t.match(/```tool\s*(\{[\s\S]*\})\s*$/);
  if(!m)return null;try{const c=JSON.parse(m[1]);return c&&c.name?{name:c.name,args:c.arguments||c.args||{}}:null}catch{return null}
}
const strip=t=>t.replace(/<think>[\s\S]*?(<\/think>|$)/g,'').replace(/```tool[\s\S]*?(```|$)/g,'').replace(/<tool_call>[\s\S]*?(<\/tool_call>|$)/g,'').trim();
export async function runAgent({messages,gen,max,onText,env,steps=5}){
  let log='',n=0,tps=0;const ms=[...messages];dirty.clear();
  for(let s=0;s<steps;s++){
    const r=await gen(ms,max,x=>onText(log+strip(x)));n+=r.n;tps=r.tps;
    const c=parseCall(r.txt),tool=c&&TOOLS[c.name];
    if(!tool||(tool.needs&&!env[tool.needs])||s===steps-1)return{txt:log+strip(r.txt),n,tps,files:[...dirty].map(p=>[p,FS.get(p)])};
    log+=`**🔧 ${c.name}**\n\n`;onText(log);let out;
    try{out=await tool.run(c.args,env)}catch(e){out='Error: '+e.message}
    log+='```\n'+String(out).slice(0,700)+'\n```\n\n';onText(log);
    ms.push({role:'assistant',content:r.txt},{role:'user',content:'Tool result:\n'+String(out).slice(0,3500)+'\n\nContinue. /no_think'});
  }
}
const TXT=/\.(txt|md|csv|tsv|json|jsonl|py|js|ts|jsx|tsx|html|css|xml|yml|yaml|toml|ini|sh|c|h|cpp|java|go|rs|sql|log|rb|php|swift|kt)$/i;
export async function readAttachment(f){
  const files=[];
  if(/\.zip$/i.test(f.name)){const z=await(await JSZip()).loadAsync(f);for(const[p,e]of Object.entries(z.files)){if(e.dir||/^__MACOSX|\.DS_Store/.test(p))continue;files.push([p,TXT.test(p)?(await e.async('string')).slice(0,CAP):null])}}
  else files.push([f.name,TXT.test(f.name)?(await f.text()).slice(0,CAP):null]);
  let budget=12000,ctx=`[Attached ${f.name}: ${files.length} file(s)]\n`+files.map(([p,c])=>'- '+p+(c==null?' (binary, skipped)':'')).join('\n');
  for(const[p,c]of files){if(c==null||budget<=0)continue;const s=c.slice(0,Math.min(3000,budget));budget-=s.length;ctx+=`\n\n--- ${p} ---\n${s}`}
  const ok=files.filter(x=>x[1]!=null);loadFiles(ok);
  return{name:f.name,ctx:ctx+'\n\n(Full files are in the workspace: use read_file or python.)',files:ok};
}
export async function buildZip(files){const z=new(await JSZip());for(const[p,c]of files)z.file(p,c);return z.generateAsync({type:'blob'})}
