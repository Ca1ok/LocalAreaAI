window.__lai=1;
// Heavy CDN libraries are loaded lazily so a blocked or changed CDN can never stop the login screen working.
let joinRoom,selfId='me-'+Math.random().toString(36).slice(2,8),webllm=null,list=[];
import {toolPrompt,runAgent,readAttachment,buildZip,loadFiles} from './tools.js';

const $=s=>document.querySelector(s),uid=()=>Math.random().toString(36).slice(2,10),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const store={get:(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const clean=t=>t.replace(/<think>[\s\S]*?(<\/think>|$)/g,'').trim();
const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const SYS='You are LocalAreaAI, a helpful assistant running on a pool of private local devices. Be accurate and concise. Use markdown.';

// ---------- device + models ----------
const UA=navigator.userAgent;
const type=(/iPhone|iPad|Android/.test(UA)||(/Mac/.test(UA)&&navigator.maxTouchPoints>1))?'phone':/Mac/.test(UA)?'mac':'pc';
const ICON={phone:'📱',mac:'💻',pc:'🖥️'};
const CUR=['Qwen3-0.6B','Qwen3-1.7B','Qwen3-4B','Qwen3-8B','Llama-3.2-3B-Instruct','Llama-3.1-8B-Instruct','Phi-3.5-mini-instruct','gemma-2-2b-it'].map(n=>n+'-q4f16_1-MLC');
const have=id=>list.find(m=>m.model_id===id),models=CUR;
const DEF={phone:'Qwen3-1.7B',mac:'Qwen3-8B',pc:'Qwen3-4B'}[type]+'-q4f16_1-MLC';
$('#model').innerHTML=models.map(id=>`<option value="${id}">${id.replace('-q4f16_1-MLC','')}</option>`).join('');
$('#model').value=models.includes(DEF)?DEF:models[1]||models[0];
const me={id:selfId,name:'',type,model:'',status:'off',tps:0,tokens:0,queue:0,since:0,cores:navigator.hardwareConcurrency||'?',mem:navigator.deviceMemory?'≥'+navigator.deviceMemory+' GB':''};
if(!navigator.gpu){$('#join').disabled=true;$('#join').textContent='No WebGPU: chat-only device'}

// ---------- state ----------
let rid,tok,room,P=[],cur=null,engine=null,chain=Promise.resolve(),orch={},big=store.get('lai:big',null),toolsOn=true,attach=null;
const peers=new Map(),A={},seedWait={list:null,blobs:{}};
const proj=id=>P.find(p=>p.id===id),curP=()=>proj(cur),findM=(pid,id)=>proj(pid)?.msgs.find(m=>m.id===id);
let st=0;const save=()=>{clearTimeout(st);st=setTimeout(()=>store.set('lai:'+rid,P.map(p=>({...p,msgs:p.msgs.slice(-60)}))),400)};
const newProj=(name,id=uid())=>{const p={id,name,ts:Date.now(),msgs:[]};P.push(p);return p};
const pool=()=>[me,...peers.values()].filter(p=>p.status==='ready'||p.status==='busy');
const best=()=>[...pool()].sort((a,b)=>b.tps/(1+b.queue)-a.tps/(1+a.queue))[0];

['state','proj','chat','hist','task','gen','seed','blob','big'].forEach(n=>{A[n]=()=>{};A['g'+n]=()=>{}});
// ---------- gate ----------
const lg=store.get('lai:login',{});$('#g').value=lg.g||'';$('#pw').value=lg.pw||'';$('#dn').value=lg.n||{phone:'iPhone',mac:'Mac',pc:'PC'}[type]+'-'+Math.floor(Math.random()*90+10);$('#rem').checked=!!lg.pw;
$('#gf').onsubmit=async e=>{
  e.preventDefault();const g=$('#g').value.trim(),pw=$('#pw').value,btn=$('#gf button'),err=$('#gerr');err.textContent='';
  btn.disabled=true;btn.textContent='Joining…';me.name=$('#dn').value.trim()||'Device';
  try{
    if(!crypto?.subtle)throw Error('this page is not running over https. Open the https:// GitHub Pages address');
    store.set('lai:login',{g,n:me.name,...($('#rem').checked?{pw}:{})});
    tok=await sha(g.toLowerCase()+'|'+pw);rid='g'+tok.slice(0,24);
    P=store.get('lai:'+rid,[]);if(!P.length)newProj('General');cur=P[0].id;
  }catch(x){err.textContent='Could not start the group: '+(x.message||x);btn.disabled=false;btn.textContent='Join group';return}
  $('#gate').hidden=true;$('#app').hidden=false;$('#grp').textContent='Group: '+g;
  navigator.gpu?.requestAdapter().then(a=>{me.gpu=a?.info?.description||'WebGPU'}).catch(()=>{});
  renderAll();renderBig();
  $('#netTxt').textContent='Connecting…';
  try{await connect(pw)}catch(x){$('#netTxt').textContent='⚠ Not connected: '+(x.message||x)+' (chat works on this device only)'}
};

// ---------- networking ----------
const pub=()=>({...me}),push=()=>{A.state?.(pub());renderPool()};
async function connect(pw){
  const T=await import('https://esm.run/trystero');joinRoom=T.joinRoom;if(T.selfId)selfId=T.selfId;me.id=selfId;
  room=joinRoom({appId:'localareaai-v2',password:pw},rid);
  ['state','proj','chat','hist','task','gen','seed','blob','big'].forEach(n=>{const[s,g]=room.makeAction(n);A[n]=s;A['g'+n]=g});
  room.onPeerJoin(id=>{A.state(pub(),id);if(big)A.big(enc(big),id);A.hist(P.map(p=>({...p,msgs:p.msgs.slice(-30)})),id);renderPool()});
  room.onPeerLeave(id=>{peers.delete(id);renderPool()});
  A.gstate((s,id)=>{peers.set(id,{...s,id});renderPool()});
  A.gproj(p=>{const q=proj(p.id);if(!q)newProj(p.name,p.id);else if(p.ts>q.ts){q.name=p.name;q.ts=p.ts}save();renderProjects()});
  A.gchat(({pid,m})=>{if(!proj(pid))newProj('Project',pid);const p=proj(pid);if(!p.msgs.find(x=>x.id===m.id)){p.msgs.push(m);save();renderLog()}});
  A.ghist(h=>{h.forEach(r=>{const q=proj(r.id)||newProj(r.name,r.id);r.msgs.forEach(m=>{if(!q.msgs.find(x=>x.id===m.id))q.msgs.push(m)});q.msgs.sort((a,b)=>a.ts-b.ts)});save();renderAll()});
  A.gbig(l=>{const b=dec(l);if(b)setBig(b)});A.gtask(t=>runTask(t));A.ggen(g=>applyGen(g));
  A.gseed(async(d,id)=>{
    if(d.t==='ask')A.seed({t:'list',list:await cachedUrls(d.id)},id);
    else if(d.t==='list')seedWait.list?.(id,d.list);
    else if(d.t==='get'){const r=await(await caches.open(d.n)).match(d.url);if(r)A.blob(await r.arrayBuffer(),id,{url:d.url,n:d.n})}
  });
  A.gblob((buf,id,meta)=>seedWait.blobs[meta.url]?.(buf));
  setInterval(push,3000);push();
}

// ---------- LAN model-cache sharing: copy weights from a peer instead of re-downloading ----------
const CN=['webllm/model','webllm/wasm','webllm/config'];
async function cachedUrls(id){const r=have(id),out=[];if(!r||!self.caches)return out;
  for(const n of CN){try{const c=await caches.open(n);for(const k of await c.keys())if(k.url.startsWith(r.model)||k.url===r.model_lib)out.push([n,k.url])}catch{}}return out}
async function seed(id){
  if(!peers.size||!self.caches)return;
  const lists=[];seedWait.list=(p,l)=>lists.push([p,l]);A.seed({t:'ask',id});await sleep(2000);seedWait.list=null;
  const[pid,l]=lists.sort((a,b)=>b[1].length-a[1].length)[0]||[];if(!l?.length)return;
  let i=0;
  for(const[n,url]of l){
    const c=await caches.open(n);if(await c.match(url)){i++;continue}
    prog(i/l.length,`Copying model from ${peers.get(pid)?.name||'a device'} on your network (${i+1}/${l.length})`);
    const buf=await new Promise((res,rej)=>{const t=setTimeout(rej,120000);seedWait.blobs[url]=b=>{clearTimeout(t);res(b)};A.seed({t:'get',url,n},pid)}).catch(()=>null);
    delete seedWait.blobs[url];if(!buf)return;await c.put(url,new Response(buf));i++;
  }
}
const prog=(f,t)=>{$('#prog').style.width=f*100+'%';$('#progTxt').textContent=t.slice(0,100)};

// ---------- engine ----------
let wl=null;async function keepAwake(){try{wl=await navigator.wakeLock?.request('screen')}catch{}}
document.addEventListener('visibilitychange',()=>{if(me.status!=='off'&&document.visibilityState==='visible')keepAwake()});
$('#join').onclick=async()=>{
  if(me.status!=='off')return location.reload();
  me.model=$('#model').value;me.status='loading';$('#join').disabled=true;$('#join').textContent='Loading…';push();
  try{
    webllm=await import('https://esm.run/@mlc-ai/web-llm');list=webllm.prebuiltAppConfig.model_list;
    if(!have(me.model)){const alt=list.find(m=>/Qwen3-(1\.7|4)B.*q4f16_1/.test(m.model_id))||list.find(m=>/q4f16_1/.test(m.model_id));me.model=alt.model_id}
    await seed(me.model).catch(()=>{});
    const src="import {WebWorkerMLCEngineHandler} from 'https://esm.run/@mlc-ai/web-llm';const h=new WebWorkerMLCEngineHandler();self.onmessage=m=>h.onmessage(m);";
    const w=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})),{type:'module'});
    engine=await webllm.CreateWebWorkerMLCEngine(w,me.model,{initProgressCallback:p=>prog(p.progress,p.text)});
    me.tps=(await gen([{role:'user',content:'Count from 1 to 40. /no_think'}],48)).tps;
    me.status='ready';me.since=Date.now();keepAwake();
    $('#join').textContent='Stop contributing';$('#join').classList.add('off');prog(1,`Benchmark: ${me.tps.toFixed(1)} tokens/s`);
  }catch(e){me.status='off';$('#join').textContent='Retry';prog(0,'Failed: '+(e.message||e))}
  $('#join').disabled=false;push();
};
async function gen(m,max=700,on=()=>{}){
  const t0=performance.now();let txt='',n=0;
  for await(const c of await engine.chat.completions.create({messages:m,stream:true,temperature:.6,max_tokens:max})){const d=c.choices[0]?.delta?.content||'';if(d){txt+=d;n++;on(txt)}}
  return{txt,n,tps:n/Math.max(.001,(performance.now()-t0)/1000)};
}
const MAX={ans:700,sub:450,plan:200,syn:900};
function runTask(t){
  if(!engine||me.status==='off'||me.status==='loading')return;
  me.queue++;
  chain=chain.then(async()=>{
    me.status='busy';push();
    const m=[{role:'system',content:SYS},...t.hist];m[m.length-1]={...m[m.length-1],content:m[m.length-1].content+' /no_think'};
    const key=t.kind==='syn'?'final':t.kind==='plan'?'plan':t.kind==='sub'?t.key:selfId;let last=0;
    const emit=(txt,done,tps,files)=>{const g={pid:t.pid,id:t.id,key,kind:t.kind,title:t.title,name:me.name,text:clean(txt),done,tps,files};applyGen(g);A.gen(g)};
    try{const upd=x=>{if(performance.now()-last>200){last=performance.now();emit(x,false)}};
      const agent=toolsOn&&(t.kind==='ans'||t.kind==='sub');
      if(agent){loadFiles(t.files);m[0]={role:'system',content:SYS+toolPrompt({})}}
      const r=agent?await runAgent({messages:m,gen,max:MAX[t.kind],onText:upd,env:{}}):await gen(m,MAX[t.kind],upd);
      me.tokens+=r.n;if(r.n>20)me.tps=me.tps*.6+r.tps*.4;emit(r.txt,true,r.tps,r.files)}
    catch(e){emit('(error: '+e.message+')',true,0)}
    me.queue--;me.status='ready';push();
  });
}
const dispatch=(t,ids)=>ids.forEach(id=>id===selfId?runTask(t):A.task(t,id));

// ---------- orchestration ("plan → parallel subtasks → merge") ----------
const answerOf=m=>{const p=m.parts||{};return p.final?.text||Object.entries(p).filter(([k])=>!/^(sub:|plan)/.test(k)).map(x=>x[1]).sort((a,b)=>(b.tps||0)-(a.tps||0))[0]?.text||''};
function setPart(g){const m=findM(g.pid,g.id);if(!m)return null;(m.parts??={})[g.key]={name:g.name,title:g.title,text:g.text,done:g.done,tps:g.tps,files:g.files};return m}
function applyGen(g){
  const m=setPart(g);if(!m)return;const o=orch[g.id];
  if(o&&g.done){
    if(o.stage==='plan'&&g.key==='plan'){
      o.stage='run';let arr=[];try{arr=JSON.parse(g.text.match(/\[[\s\S]*\]/)[0])}catch{}
      arr=arr.filter(x=>typeof x==='string'&&x.trim()).slice(0,o.max);
      if(arr.length<2){delete orch[g.id];return dispatch({pid:m.pid,id:m.id,kind:'ans',hist:o.hist,files:o.files},[best().id])}
      const rd=pool().map(p=>({p,load:p.queue||0}));o.pending=new Set();
      arr.forEach((title,i)=>{
        rd.sort((a,b)=>(a.load+1)/(a.p.tps||1)-(b.load+1)/(b.p.tps||1));const d=rd[0];d.load++;const key='sub:'+i;o.pending.add(key);
        const ph={pid:m.pid,id:m.id,key,title,name:d.p.name,text:'',done:false,kind:'ph'};setPart(ph);A.gen(ph);
        dispatch({pid:m.pid,id:m.id,kind:'sub',key,title,files:o.files,hist:[{role:'user',content:`Overall request: ${m.text}\n\nYour subtask: ${title}\n\nComplete only this subtask, concisely, in markdown.`}]},[d.p.id]);
      });
    }else if(o.pending?.has(g.key)&&g.kind!=='syn'){o.pending.delete(g.key);if(!o.pending.size)synth(m)}
  }
  renderLog();
}
function synth(m){
  const o=orch[m.id];if(!o||o.done)return;o.done=true;
  const parts=Object.entries(m.parts).filter(([k])=>k!=='final'&&k!=='plan'&&m.parts[k].text).map(([k,p],i)=>`### ${p.title||'Answer '+(i+1)} (${p.name})\n${p.text}`).join('\n\n');
  dispatch({pid:m.pid,id:m.id,kind:'syn',hist:[{role:'user',content:`Several workers contributed to this request. Combine their work into ONE coherent, well-structured final answer in markdown. Do not mention workers or devices.\n\nRequest: ${m.text}\n\n${parts}`}]},[best().id]);
}
$('#f').onsubmit=e=>{
  e.preventDefault();const text=$('#q').value.trim();if(!text)return;$('#q').value='';$('#q').style.height='auto';
  const p=curP(),ready=pool(),at=attach;attach=null;$('#chip').textContent='';let mode=$('#mode').value;
  if(mode==='auto')mode=ready.length>1&&(text.length>120||/\b(compare|plan|research|analy[sz]e|design|build|write|explain|steps|pros|cons|essay|report)\b/i.test(text))?'orch':'fast';
  const hist=p.msgs.slice(-8).flatMap(x=>[{role:'user',content:x.text+(x.ctx?'\n\n'+x.ctx:'')},...(answerOf(x)?[{role:'assistant',content:answerOf(x)}]:[])]).concat({role:'user',content:text+(at?'\n\n'+at.ctx:'')});
  const m={id:uid(),pid:p.id,role:'user',text,from:me.name,ts:Date.now(),mode,parts:{},files:at?.name,ctx:at?.ctx};
  p.msgs.push(m);A.chat({pid:p.id,m});save();
  if(!ready.length){p.msgs.push({id:uid(),role:'sys',text:'No device is contributing yet. Tap “Contribute this device” on at least one device.',ts:Date.now()});return renderLog()}
  const t={pid:p.id,id:m.id,kind:'ans',hist,files:at?.files};
  if(mode==='fast')dispatch(t,[best().id]);
  else if(mode==='swarm'){orch[m.id]={pending:new Set(ready.map(x=>x.id))};dispatch(t,ready.map(x=>x.id))}
  else{orch[m.id]={stage:'plan',hist,files:at?.files,max:Math.min(5,Math.max(2,ready.length*2))};
    dispatch({pid:p.id,id:m.id,kind:'plan',hist:[{role:'user',content:`Split the request into 2-${orch[m.id].max} independent subtasks that different workers can do in parallel. Reply with ONLY a JSON array of short subtask descriptions. If the request is simple, reply [].\n\nRequest: ${text}`}]},[[...ready].sort((a,b)=>b.tps-a.tps)[0].id])}
  setTimeout(()=>{if(orch[m.id]&&!orch[m.id].done&&orch[m.id].stage!=='plan')synth(m)},150000);
  renderLog();
};
$('#q').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!/iPhone|Android/.test(UA)){e.preventDefault();$('#f').requestSubmit()}});
$('#q').addEventListener('input',e=>{e.target.style.height='auto';e.target.style.height=e.target.scrollHeight+'px'});

// ---------- markdown ----------
function md(s){
  const B=[];s=s.replace(/```\w*\n?([\s\S]*?)(```|$)/g,(_,c)=>{B.push(`<pre><button class="cp" type="button">Copy</button><code>${esc(c.trimEnd())}</code></pre>`);return`\n\u0000${B.length-1}\u0000\n`});
  const inl=t=>t.replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+)\*/g,'$1<i>$2</i>');
  let out='',ls=null,m;const cl=()=>{if(ls){out+=`</${ls}>`;ls=null}};
  for(const ln of esc(s).split('\n')){
    if(m=ln.match(/^\u0000(\d+)\u0000$/)){cl();out+=B[m[1]]}
    else if(m=ln.match(/^(#{1,3})\s+(.*)/)){cl();out+=`<h${m[1].length+2}>${inl(m[2])}</h${m[1].length+2}>`}
    else if(m=ln.match(/^\s*[-*]\s+(.*)/)){if(ls!=='ul'){cl();out+='<ul>';ls='ul'}out+=`<li>${inl(m[1])}</li>`}
    else if(m=ln.match(/^\s*\d+[.)]\s+(.*)/)){if(ls!=='ol'){cl();out+='<ol>';ls='ol'}out+=`<li>${inl(m[1])}</li>`}
    else if(!ln.trim())cl();else{cl();out+=`<p>${inl(ln)}</p>`}
  }cl();return out;
}
$('#log').onclick=async e=>{
  if(e.target.classList.contains('dl')){const m=findM(cur,e.target.dataset.m),f=new Map();Object.values(m.parts).forEach(x=>(x.files||[]).forEach(([p,c])=>f.set(p,c)));
    const a=document.createElement('a');a.href=URL.createObjectURL(await buildZip([...f]));a.download=(curP().name||'files')+'.zip';a.click();return}
  if(e.target.classList.contains('cp')){navigator.clipboard?.writeText(e.target.nextElementSibling.textContent);e.target.textContent='Copied';setTimeout(()=>e.target.textContent='Copy',1200)}};

// ---------- rendering ----------
const pts=p=>Math.round(p.tokens+(p.since?(Date.now()-p.since)/6000:0)+p.tps*10);
function renderAll(){renderProjects();renderLog();renderPool()}
function renderProjects(){
  $('#projs').innerHTML=P.map(p=>`<div class="pj ${p.id===cur?'on':''}" data-id="${p.id}">${esc(p.name)}</div>`).join('');
  $('#ptitle').textContent=curP()?.name||'';
}
$('#projs').onclick=e=>{const d=e.target.dataset.id;if(d){cur=d;renderAll();$('#side').classList.remove('open')}};
$('#projs').ondblclick=e=>{const p=proj(e.target.dataset.id),n=p&&prompt('Rename project',p.name);if(n){p.name=n;p.ts=Date.now();A.proj({id:p.id,name:p.name,ts:p.ts});save();renderProjects()}};
$('#np').onclick=()=>{const n=prompt('Project name');if(!n)return;const p=newProj(n);cur=p.id;A.proj({id:p.id,name:p.name,ts:p.ts});save();renderAll();$('#side').classList.remove('open')};
$('#exp').onclick=()=>{const p=curP(),t=`# ${p.name}\n\n`+p.msgs.map(m=>m.role==='sys'?'':`**${m.from}:** ${m.text}\n\n${answerOf(m)}\n`).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/markdown'}));a.download=p.name+'.md';a.click()};
$('#leave').onclick=()=>{store.set('lai:login',{g:$('#g').value,n:me.name});location.reload()};
$('#tS').onclick=()=>$('#side').classList.toggle('open');$('#tP').onclick=()=>$('#pool').classList.toggle('open');

const card=(p)=>`<div class="card ${p.done?'ok':''}"><b>${esc(p.title||p.name)}</b><small>${esc(p.name)} · ${p.done?'done':p.text?'writing…':'queued'}</small><p>${esc(p.text.slice(0,140))}</p></div>`;
function renderLog(){
  const p=curP();if(!p)return;const log=$('#log'),stick=log.scrollTop+log.clientHeight>log.scrollHeight-100;
  log.innerHTML=p.msgs.map(m=>{
    if(m.role==='sys')return`<div class="col sys">${esc(m.text)}</div>`;
    const pt=m.parts||{},fin=pt.final,subs=Object.entries(pt).filter(([k])=>k.startsWith('sub:')),devs=Object.entries(pt).filter(([k])=>!/^(sub:|plan|final)/.test(k));
    const single=!subs.length&&m.mode!=='swarm'&&devs[0]?.[1],main=fin||single;
    const who=fin?`Merged by ${esc(fin.name)}${fin.done?'':' · writing…'}`:single?`${esc(single.name)}${single.done?' · '+single.tps.toFixed(1)+' tok/s':''}`:pt.plan?.done||subs.length?'Workers are running in parallel…':m.mode==='orch'?'Planning the work…':'Waiting for devices…';
    const board=subs.length?subs:m.mode==='swarm'?devs:[],nf=new Set(Object.values(pt).flatMap(x=>(x.files||[]).map(f=>f[0]))).size;
    return`<div class="col u"><small>${esc(m.from)}${m.files?' · 📎 '+esc(m.files):''}</small>${esc(m.text)}</div><div class="col a"><div class="who">${who}</div>${board.length?`<div class="board">${board.map(([,x])=>card(x)).join('')}</div>`:''}${main?md(main.text):''}${nf?`<button class="dl" data-m="${m.id}" type="button">⬇ Download ${nf} file${nf>1?'s':''} (.zip)</button>`:''}</div>`;
  }).join('')||'<div class="empty">Ask something. Every contributing device in this group works on it.</div>';
  if(stick)log.scrollTop=log.scrollHeight;
}
function renderPool(){
  const all=[me,...peers.values()],act=all.filter(p=>p.status==='ready'||p.status==='busy');
  $('#netTxt').textContent=`${all.length} online · ${act.length} contributing`;
  $('#poolSum').textContent=act.length?`· ${act.reduce((s,p)=>s+p.tps,0).toFixed(0)} tok/s`:'';
  $('#devs').innerHTML=all.map(p=>`<div class="dev"><span class="e">${ICON[p.type]||'🖥️'}</span><b>${esc(p.name)}${p.id===selfId?' (you)':''}</b><span class="tag ${p.status}">${p.status==='off'?'watching':p.status}</span><small>${esc((p.model||'—').replace('-q4f16_1-MLC',''))} · ${p.tps?p.tps.toFixed(1)+' tok/s':'—'}</small><small>${p.cores+' cores '+p.mem}</small></div>`).join('');
  const rk=all.filter(p=>p.since||p.tokens).sort((a,b)=>pts(b)-pts(a));
  $('#rank').innerHTML=rk.length?rk.map((p,i)=>`<div class="rank">${['🥇','🥈','🥉'][i]||i+1+'.'} ${esc(p.name)}<span>${pts(p).toLocaleString()} pts</span></div>`).join(''):'<small>Contribute to get on the board.</small>';
}

// ---------- big-model room (Pooled: browser-only layer splitting across devices) ----------
$('#tl').onchange=e=>toolsOn=e.target.checked;
$('#att').onclick=()=>$('#fi').click();
$('#fi').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{attach=await readAttachment(f);$('#chip').textContent='📎 '+f.name+' ✕'}catch{alert('Could not read that file')}};
$('#chip').onclick=()=>{attach=null;$('#chip').textContent=''};

const BASE=location.href.replace(/[#?].*$/,'').replace(/[^/]*$/,'')+'pooled/p2p.html';
const CODE=/^[A-HJKMNP-TV-Z2-9]{4,6}$/,KEY=/^[A-Za-z0-9_-]{16,64}$/;
const enc=b=>b.code+'|'+b.k,dec=x=>{const[c,k='']=String(x).split('|');return CODE.test(c)&&(!k||KEY.test(k))?{code:c,k}:null};
function parseBig(l){try{const u=new URL(l,location.href),m=/\/(?:r|room)\/([A-Za-z0-9]{4,6})\/?$/.exec(u.pathname),code=((m&&m[1])||u.searchParams.get('code')||'').toUpperCase(),k=(/^#k=([\w-]+)/.exec(u.hash)||[])[1]||'';return dec(code+'|'+k)}catch{return null}}
const bigUrl=b=>BASE+(b?'?code='+b.code+(b.k?'#k='+b.k:''):'');
function setBig(b){if(big&&big.code===b.code&&big.k===b.k)return;big=b;store.set('lai:big',b);renderBig()}
function renderBig(){$('#bigJoin').hidden=!big;$('#bigTxt').textContent=big?'Room '+big.code+' is open in your group.':'No big-model room yet.'}
async function showBig(b){
  if(engine&&confirm('Free this device’s memory for the big model? Your small local model will be unloaded.')){try{await engine.unload()}catch{}engine=null;me.status='off';me.since=0;$('#join').textContent='Contribute this device';$('#join').classList.remove('off');$('#join').disabled=false;push()}
  $('#bigf').src=bigUrl(b);bigView(true);
}
function bigView(on){$('#bigf').hidden=!on;$('#log').hidden=$('#f').hidden=on;$('#tBig').textContent=on?'💬 Back to chat':'🧩 Big model';$('#side').classList.remove('open');$('#pool').classList.remove('open')}
$('#tBig').onclick=()=>{if(!$('#bigf').hidden)return bigView(false);if($('#bigf').getAttribute('src'))bigView(true);else showBig(big)};
$('#bigNew').onclick=()=>showBig(null);
$('#bigJoin').onclick=()=>showBig(big);
$('#bigShare').onclick=()=>{const b=parseBig($('#bigIn').value.trim());if(!b)return alert('Paste a Pooled invite link (…/r/CODE or …?code=CODE).');$('#bigIn').value='';setBig(b);A.big(enc(b))};
// the room page rewrites its own URL to the invite link once a room starts: pick it up and share it with the group
setInterval(()=>{if($('#bigf').hidden)return;try{const b=parseBig($('#bigf').contentWindow.location.href);if(b&&(!big||big.code!==b.code||(b.k&&big.k!==b.k))){setBig(b);A.big?.(enc(b))}}catch{}},2000);
