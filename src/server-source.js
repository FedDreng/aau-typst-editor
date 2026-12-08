// AAU Typst Editor server. Accounts, teams, projects (Yjs real-time sync), assets.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib'),os=require('os');
const WSLIB=require('./wslib.js');
const SVLIB=require('./svlib.js');
const {WebSocketServer}=require('ws');
const Y=require('yjs'),sync=require('y-protocols/sync'),aw=require('y-protocols/awareness');
const git=require('isomorphic-git'),gitHttp=require('isomorphic-git/http/node');
const enc=require('lib0/encoding'),dec=require('lib0/decoding');
const PORT=process.env.PORT||8001;
const HOST=process.env.HOST||process.env.BIND||'0.0.0.0';
const PROD=process.env.NODE_ENV==='production';
const logErr=(w,e)=>console.error(new Date().toISOString(),w+':',e&&e.stack?String(e.stack).split('\n').slice(0,4).join(' | '):String(e));
const ALLOWED_ENV=new Set(String(process.env.ALLOWED_EMAILS||'').toLowerCase().split(/[\s,;]+/).filter(Boolean));
const allowedEmail=e=>ALLOWED_ENV.has(e)||((typeof db!=='undefined'&&db.allowed)||[]).includes(e);
const DOMAIN=(process.env.ALLOWED_DOMAIN===undefined?'student.aau.dk':process.env.ALLOWED_DOMAIN).toLowerCase();
const DIR=process.env.DATA_DIR||__dirname, DB=path.join(DIR,'data.json'), UP=path.join(DIR,'uploads');
const TH=path.join(DIR,'thumbs'),AV=path.join(DIR,'avatars');
const DOCS=path.join(DIR,'docs'),BK=path.join(DIR,'backups'),SV=path.join(DIR,'surveys');
for(const x of [UP,TH,AV,DOCS,BK,SV])fs.mkdirSync(x,{recursive:true,mode:0o700});
let db={users:{},sessions:{},teams:{},docs:{},folders:{},invites:[]};
const docFile=id=>path.join(DOCS,id+'.ystate');
const bkDirs=()=>{try{return fs.readdirSync(BK).filter(f=>/^\d{4}-\d\d-\d\d$/.test(f)).sort()}catch{return[]}};
const bkLegacy=()=>{try{return fs.readdirSync(BK).filter(f=>/^data-\d{4}-\d\d-\d\d\.json$/.test(f)).sort()}catch{return[]}};
const bkList=()=>bkDirs().concat(bkLegacy());
// atomic, serialised file writes (write a temp file, fsync it, rename it over the target)
const wq=new Map();
function writeAtomic(file,data,mode=0o600){
  const prev=wq.get(file)||Promise.resolve();
  const p=prev.catch(()=>{}).then(async()=>{
    const tmp=file+'.'+process.pid+'.tmp',fh=await fs.promises.open(tmp,'w',mode);
    try{await fh.writeFile(data);await fh.sync()}finally{await fh.close()}
    await fs.promises.rename(tmp,file);
  });
  wq.set(file,p);p.catch(()=>{}).finally(()=>{if(wq.get(file)===p)wq.delete(file)});
  return p;
}
function readDb(){
  if(!fs.existsSync(DB))return;
  try{Object.assign(db,JSON.parse(fs.readFileSync(DB,'utf8')));return}
  catch(e){
    const bad=DB+'.corrupt-'+Date.now();
    const cands=bkDirs().reverse().map(d=>({name:d,file:path.join(BK,d,'data.json'),docs:path.join(BK,d,'docs')})).concat(bkLegacy().reverse().map(f=>({name:f,file:path.join(BK,f)})));
    let from=null;
    for(const c of cands){
      try{
        Object.assign(db,JSON.parse(fs.readFileSync(c.file,'utf8')));from=c.name;
        if(c.docs)try{for(const f of fs.readdirSync(c.docs))if(!fs.existsSync(path.join(DOCS,f)))fs.copyFileSync(path.join(c.docs,f),path.join(DOCS,f))}catch{}
        break;
      }catch{}
    }
    if(!from){console.error('data.json could not be read ('+e.message+') and there is no backup to restore from. The file was left exactly as it is. Stopping so nothing gets overwritten. Fix or restore data.json, then start again.');process.exit(1)}
    try{fs.renameSync(DB,bad)}catch{}
    console.error('data.json was damaged. Restored from backups/'+from+' (the damaged file was kept as '+bad+').');
  }
}
readDb();
// older versions kept every project's content inside data.json: move it to docs/<id>.ystate
{let moved=0;
 for(const d of Object.values(db.docs))if(typeof d.state==='string'){
   if(!moved&&fs.existsSync(DB))try{fs.copyFileSync(DB,DB+'.before-split-'+Date.now())}catch{}
   if(!fs.existsSync(docFile(d.id)))fs.writeFileSync(docFile(d.id),Buffer.from(d.state,'base64'),{mode:0o600});
   delete d.state;moved++}
 if(moved){fs.writeFileSync(DB,JSON.stringify(db),{mode:0o600});console.log('Moved '+moved+' project(s) into the docs/ folder (a copy of the old data.json was kept as data.json.before-split-*).')}
 // sessions used to be stored as the raw token: keep only a hash of it, with an expiry
 let ses=0;for(const [k,v] of Object.entries(db.sessions)){if(typeof v==='string'){delete db.sessions[k];db.sessions[crypto.createHash('sha256').update(k).digest('hex')]={e:v,c:Date.now(),l:Date.now()};ses++}}
 if(ses)console.log('Upgraded '+ses+' login session(s) to hashed tokens.');
}
// plain dictionaries without a prototype: a key such as "__proto__" or "constructor" can never reach anything built in
for(const k of ['users','sessions','teams','docs','folders'])db[k]=Object.assign(Object.create(null),db[k]);
if(!Array.isArray(db.invites))db.invites=[];
if(!db.act||typeof db.act!=='object'||Array.isArray(db.act))db.act={};
// ---- activity (for Wrapped and the team heatmap): per person, per project, per day: [characters typed, minutes with typing]
const STATS_TZ=process.env.STATS_TZ||'Europe/Copenhagen';
let dayFmt;try{dayFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:STATS_TZ,year:'numeric',month:'2-digit',day:'2-digit'});dayFmt.format(0)}catch{dayFmt={format:t=>new Date(t).toISOString().slice(0,10)}}
let dayCache=[0,''];
const dayOf=t=>{const k=Math.floor(t/6e4);if(dayCache[0]!==k)dayCache=[k,dayFmt.format(t)];return dayCache[1]};
const lastMin=new Map();let actDirty=false;
function record(email,docId,chars){
  if(!email||!db.users[email]||!(chars>0))return;
  const now=Date.now(),day=dayOf(now),a=db.act[email]||(db.act[email]={}),dd=a[docId]||(a[docId]={}),e=dd[day]||(dd[day]=[0,0]);
  e[0]+=Math.min(chars,2000);
  const k=email+'|'+docId,b=Math.floor(now/6e4);
  if(lastMin.get(k)!==b){lastMin.set(k,b);e[1]++}
  actDirty=true;
}
setInterval(()=>{const cut=dayOf(Date.now()-400*864e5);let ch=false;for(const a of Object.values(db.act))for(const [id,dd] of Object.entries(a)){for(const day of Object.keys(dd))if(day<cut){delete dd[day];ch=true}if(!Object.keys(dd).length)delete a[id]}if(ch)save()},36e5).unref();
setInterval(()=>{lastMin.clear();if(actDirty){actDirty=false;save()}},6e4).unref();
// the language of a project and the packages it uses, found by reading its files (done when the project is saved)
const DA_WORDS=new Set('og det at en til af for på med som er der ikke har den de jeg vi om fra et var kan til denne også eller været skal blev'.split(' ')),EN_WORDS=new Set('the and of to is in that it for with as are this be on was by from or an which have has not can will were'.split(' '));
function analyse(d,doc){
  try{
    const pk=new Set();let lang=null,sample='';
    doc.getMap('files').forEach((t,name)=>{
      if(!(t instanceof Y.Text)||!/\.typ$/i.test(name))return;
      const x=t.toString();
      for(const m of x.matchAll(/@preview\/([a-z0-9][a-z0-9_-]{0,60})/g)){if(pk.size<60)pk.add(m[1])}
      if(!lang){const m=/#set\s+text\s*\([^)]*?\blang\s*:\s*"([a-z]{2,3})(?:-[A-Za-z]+)?"/.exec(x);if(m)lang=m[1]}
      if(sample.length<40000)sample+=' '+x.slice(0,20000);
    });
    if(!lang){let da=0,en=0;for(const w of sample.toLowerCase().match(/[a-zæøå]+/g)||[]){if(DA_WORDS.has(w))da++;if(EN_WORDS.has(w))en++}
      if(da+en>=20)lang=da>en*1.15?'da':en>da*1.15?'en':null}
    const list=[...pk].sort();
    if(d.lang!==(lang||undefined)||(d.pk||[]).join()!==list.join()){if(lang)d.lang=lang;else delete d.lang;d.pk=list;metaDirty=true}
  }catch(e){logErr('reading project languages and packages',e)}
}
const rooms=new Map(); let timer,maxTimer=null,metaDirty=false;
const DOC_LIMIT=64e6;
const schedule=()=>{clearTimeout(timer);timer=setTimeout(flush,800);if(!maxTimer)maxTimer=setTimeout(flush,5000)};
const save=()=>{metaDirty=true;schedule()};
function flush(){
  clearTimeout(timer);clearTimeout(maxTimer);maxTimer=null;
  const jobs=[];
  for(const [id,r] of rooms)if(r.dirty&&db.docs[id]){r.dirty=false;
    const buf=Buffer.from(Y.encodeStateAsUpdate(r.doc));
    if(Date.now()-(r.anAt||0)>6e4){r.anAt=Date.now();analyse(db.docs[id],r.doc)}
    if(buf.length>DOC_LIMIT&&!r.frozen){r.frozen=true;logErr('project '+id,'content is over '+DOC_LIMIT/1e6+' MB, so further edits to it are refused')}
    jobs.push(writeAtomic(docFile(id),buf).catch(e=>{r.dirty=true;logErr('saving project '+id,e);setTimeout(schedule,3000)}))}
  if(metaDirty){metaDirty=false;jobs.push(writeAtomic(DB,JSON.stringify(db)).catch(e=>{metaDirty=true;logErr('saving data.json',e);setTimeout(save,3000)}))}
  return Promise.all(jobs);
}
async function dailyBackup(){
  try{
    const day=new Date().toISOString().slice(0,10),dir=path.join(BK,day);
    if(fs.existsSync(dir))return;
    await flush();
    const tmp=dir+'.partial';await fs.promises.rm(tmp,{recursive:true,force:true});
    await fs.promises.mkdir(path.join(tmp,'docs'),{recursive:true,mode:0o700});
    await fs.promises.writeFile(path.join(tmp,'data.json'),JSON.stringify({...db,sessions:{}}),{mode:0o600});
    for(const f of await fs.promises.readdir(DOCS))if(f.endsWith('.ystate'))await fs.promises.copyFile(path.join(DOCS,f),path.join(tmp,'docs',f));
    try{await fs.promises.cp(SV,path.join(tmp,'surveys'),{recursive:true,filter:f=>!/\.tmp$/.test(f)&&path.basename(f)!=='.key'})}catch(e){logErr('backing up survey answers',e)}
    await fs.promises.rename(tmp,dir);
    const all=bkDirs();for(const x of all.slice(0,Math.max(0,all.length-14)))await fs.promises.rm(path.join(BK,x),{recursive:true,force:true});
    const old=bkLegacy();for(const x of old.slice(0,Math.max(0,old.length-14)))await fs.promises.rm(path.join(BK,x),{force:true});
  }catch(e){logErr('daily backup',e)}
}
setTimeout(dailyBackup,5000);setInterval(dailyBackup,6*36e5).unref();
let closing=false;
async function shutdown(sig){
  if(closing)return;closing=true;console.log('Stopping ('+sig+')...');
  try{server.close();wss.clients.forEach(c=>{try{c.close(1001,'Server restarting')}catch{}})}catch{}
  if(actDirty){actDirty=false;metaDirty=true}
  try{await Promise.race([flush(),new Promise(r=>setTimeout(r,8000))])}catch{}
  process.exit(0);
}
process.on('SIGINT',()=>shutdown('SIGINT'));process.on('SIGTERM',()=>shutdown('SIGTERM'));
process.on('uncaughtException',e=>{logErr('uncaught exception',e);flush().catch(()=>{}).finally(()=>process.exit(1))});
process.on('unhandledRejection',e=>logErr('unhandled rejection',e));
const AL='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code=n=>Array.from({length:n},()=>AL[crypto.randomInt(AL.length)]).join('');
const send=(r,s,o)=>{
  const b=Buffer.from(JSON.stringify(o)),h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',Vary:'Accept-Encoding'};
  if(b.length>1400&&/\bgzip\b/.test((r.req&&r.req.headers['accept-encoding'])||'')){
    return zlib.gzip(b,{level:5},(e,z)=>{if(e||r.headersSent||r.destroyed){if(!r.headersSent&&!r.destroyed){r.writeHead(s,{...h,'Content-Length':b.length});r.end(b)}return}
      r.writeHead(s,{...h,'Content-Encoding':'gzip','Content-Length':z.length});r.end(z)})}
  r.writeHead(s,{...h,'Content-Length':b.length});r.end(b);
};
const httpErr=(status,message)=>Object.assign(new Error(message),{http:status});
const scrub=m=>String(m==null?'':m).split(DIR).join('...').split(__dirname).join('...');

// ---- who is calling (only trust X-Forwarded-For when the connection comes from a reverse proxy on this machine/network)
const TRUST_PROXY=process.env.TRUST_PROXY;
const isLoopback=a=>/^(::1$|127\.|::ffff:127\.)/i.test(a||'');
const clientIp=req=>{
  const a=req.socket.remoteAddress||'';
  if(TRUST_PROXY==='0')return a;
  if(TRUST_PROXY==='1'||isLoopback(a)){const x=String(req.headers['x-forwarded-for']||'').split(',').pop().trim();if(x&&x.length<46)return x}
  return a;
};
// ---- tiny in-memory rate limiter
const buckets=new Map();
function bump(key,windowMs){const now=Date.now();let b=buckets.get(key);if(!b||now-b.t>b.w){b={n:0,t:now,w:windowMs};buckets.set(key,b)}return ++b.n}
const count=key=>{const b=buckets.get(key);return b&&Date.now()-b.t<=b.w?b.n:0};
const limited=(key,max,windowMs)=>bump(key,windowMs)>max;
setInterval(()=>{const now=Date.now();for(const [k,b] of buckets)if(now-b.t>b.w)buckets.delete(k)},60000).unref();
// ---- file names inside projects: never let a name reach the disk unless it is plainly inside the project folder
function safeRel(n){
  if(typeof n!=='string'||!n||n.length>200)return null;
  if(/[\u0000-\u001f\u007f\\:*?"<>|]/.test(n)||n.startsWith('/')||n.endsWith('/')||n.includes('//'))return null;
  const seg=n.split('/');if(seg.length>8)return null;
  for(const x of seg){if(!x||x.length>100||/^\.+$/.test(x)||x!==x.trim()||x.toLowerCase()==='.git')return null}
  return n;
}
function safeJoin(base,rel){const r=safeRel(rel);if(!r)return null;const b=path.resolve(base),f=path.resolve(b,r);return f.startsWith(b+path.sep)?f:null}
const PROJECT_QUOTA=500e6,RESTORE_MAX=250e6; // RESTORE_MAX: a restored version is read into memory, so it has a lower ceiling than the files a project may hold
function dirSize(dir){let n=0;for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory())n+=dirSize(f);else if(e.isFile())n+=fs.statSync(f).size}return n}
const SAMPLE=`#set page(paper: "a4", margin: 2.5cm, numbering: "1")
#set text(font: "New Computer Modern", size: 11pt)
#set heading(numbering: "1.")

= Introduction
Welcome to your project. Write *bold*, _italic_ and math like $a^2 + b^2 = c^2$.
Split big reports into several files and pull them in with
#raw("#include \\"chapter.typ\\"", lang: "typ"). Upload images and use #raw("#image(\\"fig.png\\")", lang: "typ").
`;
const probeBlocked=req=>req&&count('probe:'+clientIp(req))>=120;
const probeMiss=req=>{if(req)bump('probe:'+clientIp(req),600000)};
// project codes -> project, so a lookup does not have to scan every project
const codeIdx=new Map();let idxBuilt=false;
const idxAdd=d=>{codeIdx.set(d.editCode,[d,'edit']);if(d.supCode)codeIdx.set(d.supCode,[d,'comment']);codeIdx.set(d.viewCode,[d,'view'])};
const findDoc=(c,req,me)=>{
  if(probeBlocked(req))throw httpErr(429,'Too many wrong codes. Try again in a few minutes.');
  if(!idxBuilt){for(const d of Object.values(db.docs))idxAdd(d);idxBuilt=true}
  const hit=typeof c==='string'&&c.length<=16?codeIdx.get(c.toUpperCase()):null;
  if(hit&&db.docs[hit[0].id]===hit[0]){
    const d=hit[0];
    // the hidden workspace of a home page or a team opens only for its owner / the team members, whatever code is used
    if(d.ws){if(me&&(d.team?!!(db.teams[d.team]&&(db.teams[d.team].members||[]).includes(me.email)):d.owner===me.email))return[d,true,'edit'];probeMiss(req);return[]}
    // the owner (and the members of the project's team) can always edit, even when they open the project through its view-only or comment code
    if(me&&hit[1]!=='edit'&&(d.owner===me.email||(d.team&&db.teams[d.team]&&(db.teams[d.team].members||[]).includes(me.email))))return[d,true,'edit'];
    return[d,hit[1]==='edit',hit[1]];
  }
  probeMiss(req);return[];
};
const ahash=e=>crypto.createHash('sha256').update(String(e)).digest('hex').slice(0,16);
let ahCache=null;const usersChanged=()=>{ahCache=null};
const userByAh=h=>{if(!ahCache){ahCache=new Map();for(const u of Object.values(db.users))ahCache.set(ahash(u.email),u)}return ahCache.get(h)};

// ---- email verification for new accounts
let MAILCFG=null,MAILNOTE='';
(function(){
  const HC=path.join(require('os').homedir(),'.aau-typst-editor');
  let cfg=null;
  if(process.env.RESEND_API_KEY&&process.env.REQUIRE_VERIFY!=='0'){
    const from=process.env.MAIL_FROM||'';
    if(!/<?[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>?$/.test(from)){MAILNOTE='Email verification is OFF: RESEND_API_KEY is set, but MAIL_FROM is missing. Set MAIL_FROM to an address on a domain you verified in Resend, for example MAIL_FROM=AAU Typst Editor <noreply@typstaau.online>';return}
    MAILCFG={resend:{key:process.env.RESEND_API_KEY.trim(),tpl:process.env.RESEND_TEMPLATE||'verificatin-code',v:(process.env.RESEND_CODE_VAR||'VERIFICATION_CODE').trim()},from};
    MAILNOTE='Email verification is ON (codes are sent with Resend).';return;
  }
  if(process.env.SMTP_URL)cfg={url:process.env.SMTP_URL,from:process.env.MAIL_FROM};
  else if(process.env.SMTP_HOST)cfg={host:process.env.SMTP_HOST,port:+process.env.SMTP_PORT||587,secure:process.env.SMTP_SECURE==='1'||+process.env.SMTP_PORT===465,user:process.env.SMTP_USER,pass:process.env.SMTP_PASS,from:process.env.MAIL_FROM};
  else for(const f of [path.join(DIR,'smtp.json'),path.join(__dirname,'smtp.json'),path.join(HC,'smtp.json'),path.join(DIR,'smtp.json.txt'),path.join(__dirname,'smtp.json.txt')]){
    try{let t=fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'').replace(/[\u201c\u201d]/g,'"');cfg=JSON.parse(t);break}catch{}}
  if(!cfg){MAILNOTE='Email verification is OFF (no SMTP settings found). New accounts are created without a confirmation code. See DEPLOY.md, "4. Email".';return}
  if(process.env.REQUIRE_VERIFY==='0'){MAILNOTE='Email verification is switched off (REQUIRE_VERIFY=0).';return}
  try{
    const nm=require('nodemailer');
    const TO={connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000};
    const t=cfg.url==='json:'?nm.createTransport({jsonTransport:true}):cfg.url?nm.createTransport(cfg.url,TO):nm.createTransport({host:cfg.host,port:cfg.port||587,secure:!!cfg.secure,auth:cfg.user?{user:cfg.user,pass:cfg.pass}:undefined,...TO});
    MAILCFG={t,from:cfg.from||cfg.user||'AAU Typst Editor <no-reply@localhost>',json:cfg.url==='json:'};
    MAILNOTE='Email verification is ON (codes are sent by email).';
  }catch(e){MAILNOTE='Email settings found but could not be used: '+e.message}
})();

// ---- "while you were away" updates
const actCache=new Map();
function activityFor(me){
  const c=actCache.get(me.email);if(c&&Date.now()-c.t<4000)return c.v;
  const v=activityCompute(me);actCache.set(me.email,{t:Date.now(),v});if(actCache.size>500)actCache.delete(actCache.keys().next().value);return v;
}
function activityCompute(me){
  const since0=me.seen||Date.now()-7*864e5,items=[],nm=e=>(db.users[e]||{}).name||e;
  const isM=t=>!!t&&(t.members||[]).includes(me.email);
  for(const d of Object.values(db.docs)){
    if(d.ws||!(d.owner===me.email||(d.team&&isM(db.teams[d.team]))))continue;
    const since=Math.max(since0,(me.seenDoc||{})[d.id]||0),here=present(me.email,d);
    const add=(kind,by,time,text)=>{if(!here&&by!==me.email&&time>since)items.push({kind,who:nm(by),time,text,title:d.title,code:d.editCode})};
    Object.entries(d.edits||{}).forEach(([e,t])=>add('edit',e,t,'edited the project'));
    (d.comments||[]).forEach(c=>{add('comment',c.by,c.time,'commented: '+c.text.slice(0,80));(c.replies||[]).forEach(r=>add('reply',r.by,r.time,'replied: '+r.text.slice(0,80)))});
    (d.chat||[]).forEach(c=>add('chat',c.by,c.time,'in chat: '+c.text.slice(0,80)));
  }
  return items.sort((a,b)=>b.time-a.time).slice(0,60);
}
const pendingReg=new Map(),pendingReset=new Map(),MAIL_CAP=200;
setInterval(()=>{const n=Date.now();for(const m of [pendingReg,pendingReset])for(const [k,v] of m)if(n>v.exp)m.delete(k)},60000).unref();
async function resendSend(to,subject,c,name){
  // same call as resend.emails.send() in the official Node SDK, made directly so no extra package is needed
  const R=MAILCFG.resend;
  const r=await fetch(process.env.RESEND_API_URL||'https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(15000),
    headers:{'Authorization':'Bearer '+R.key,'Content-Type':'application/json','User-Agent':'aau-typst-editor'},
    body:JSON.stringify(/^(none|off)$/i.test(R.tpl)
      // RESEND_TEMPLATE=none: send the plain built-in message instead of a published template
      ?{from:MAILCFG.from,to:[to],subject,text:`Hi ${name},\n\nYour confirmation code is ${c}\n\nIt works for 10 minutes. If you did not try to create an account, you can ignore this email.\n`,
        html:`<p>Hi ${esc0(name)},</p><p>Your confirmation code is</p><p style="font-size:28px;letter-spacing:6px;font-weight:700">${c}</p><p>It works for 10 minutes. If you did not try to create an account, you can ignore this email.</p>`}
      :{from:MAILCFG.from,to:[to],subject,template:{id:R.tpl,variables:{[R.v]:c}}})});
  let j=null;try{j=await r.json()}catch{}
  if(!r.ok)throw new Error('Resend: '+((j&&(j.message||j.error))||('HTTP '+r.status)));
  return j;
}
const sendCode=async(email,name,c)=>{
  if(MAILCFG.resend)return resendSend(email,'Your AAU Typst Editor code: '+c,c,name);
  const info=await MAILCFG.t.sendMail({from:MAILCFG.from,to:email,subject:'Your AAU Typst Editor code: '+c,
    text:`Hi ${name},\n\nYour confirmation code is ${c}\n\nIt works for 10 minutes. If you did not try to create an account, you can ignore this email.\n`,
    html:`<p>Hi ${esc0(name)},</p><p>Your confirmation code is</p><p style="font-size:28px;letter-spacing:6px;font-weight:700">${c}</p><p>It works for 10 minutes. If you did not try to create an account, you can ignore this email.</p>`});
  if(MAILCFG.json)console.log('[mail json] to',email,'code',c);
  return info;
};
const esc0=s=>String(s).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
const pubUser=u=>({ah:ahash(u.email),av:u.avatar||0});
const meta=(d,edit,role)=>{role=edit?'edit':(role||'view');return{id:d.id,title:d.title,canEdit:edit,canComment:role!=='view',role,code:role==='edit'?d.editCode:role==='comment'?d.supCode:d.viewCode,viewCode:d.viewCode,supCode:edit?d.supCode:undefined,supPages:(edit||role==='comment')?(d.supPages||''):undefined,team:d.team,ws:d.ws?1:undefined}};
const TPL=path.join(__dirname,'templates'),TEXT_RE=/\.(typ|bib|yml|yaml|csv|json|txt|md|final)$/i,ASSET_RE=/\.(png|jpe?g|gif|svg|webp|pdf)$/i;
let tplCache=null,tplAt=0;
function listTemplates(){
  if(tplCache&&Date.now()-tplAt<60000)return tplCache;
  try{tplCache=fs.readdirSync(TPL).map(id=>{try{return Object.assign(JSON.parse(fs.readFileSync(path.join(TPL,id,'template.json'),'utf8')),{id})}catch{return null}}).filter(Boolean)}catch{tplCache=[]}
  tplAt=Date.now();return tplCache;
}
function walk(dir,base=''){let o=[];for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name==='.git')continue;const r=base?base+'/'+e.name:e.name;if(e.isDirectory())o=o.concat(walk(path.join(dir,e.name),r));else o.push(r)}return o}
function newDoc(title,team,owner,tplId,src){
  const y=new Y.Doc(),assets=[];
  if(src){for(const [n,t] of src.texts)y.getMap('files').set(n,new Y.Text(t));assets.push(...src.assets);if(src.main&&src.main!=='main.typ')y.getMap('meta').set('main',src.main)}
  else if(tplId){
    const root=path.join(TPL,path.basename(tplId),'files');
    for(const n of walk(root)){if(!safeRel(n))continue;const buf=fs.readFileSync(path.join(root,n));
      if(TEXT_RE.test(n))y.getMap('files').set(n,new Y.Text(buf.toString('utf8')));else assets.push([n,buf])}
  } else y.getMap('files').set('main.typ',new Y.Text(SAMPLE));
  const d={id:code(10),title:clean1(title||'Untitled',80)||'Untitled',team,owner,editCode:code(8),viewCode:code(8),supCode:code(8),comments:[],updated:Date.now()};
  if(assets.length){fs.mkdirSync(path.join(UP,d.id),{recursive:true,mode:0o700});
    for(const [n,buf] of assets){const f=safeJoin(path.join(UP,d.id),n);if(!f)continue;fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,buf,{mode:0o600});y.getMap('assets').set(n,{size:buf.length,v:Date.now()})}}
  fs.writeFileSync(docFile(d.id),Buffer.from(Y.encodeStateAsUpdate(y)),{mode:0o600});
  db.docs[d.id]=d;idxAdd(d);save();return d;
}

// ---- importing a project from a .zip (for example one exported from typst.app)
const inflateRawA=require('util').promisify(zlib.inflateRaw);
const IMP={zip:60e6,total:150e6,file:25e6,text:3e6,entries:3000};
const IMP_ASSET=/\.(png|jpe?g|gif|svg|webp|pdf|csv|json|txt|bib|yml|yaml)$/i;
const IMP_NAME=/^[\w\- .]+(\/[\w\- .]+)*\.(typ|bib|yml|yaml|csv|json|txt|md|final|png|jpe?g|gif|svg|webp|pdf)$/i;
function zipEntries(buf){
  const bad=m=>httpErr(400,m);
  let e=-1;for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--)if(buf.readUInt32LE(i)===0x06054b50){e=i;break}
  if(e<0)throw bad('That does not look like a zip file.');
  const n=buf.readUInt16LE(e+10);let off=buf.readUInt32LE(e+16);
  if(n===0xffff||off===0xffffffff)throw bad('Zip64 archives are not supported. Make the zip again with a normal zip tool.');
  if(n>IMP.entries)throw bad('The zip has too many files ('+n+'). The limit is '+IMP.entries+'.');
  const out=[];
  for(let k=0;k<n;k++){
    if(off+46>buf.length||buf.readUInt32LE(off)!==0x02014b50)throw bad('The zip file is damaged.');
    const flags=buf.readUInt16LE(off+8),method=buf.readUInt16LE(off+10),csize=buf.readUInt32LE(off+20),usize=buf.readUInt32LE(off+24),nl=buf.readUInt16LE(off+28),xl=buf.readUInt16LE(off+30),cl=buf.readUInt16LE(off+32),lo=buf.readUInt32LE(off+42);
    const nb=buf.subarray(off+46,off+46+nl);off+=46+nl+xl+cl;
    let name;try{name=new TextDecoder('utf-8',{fatal:true}).decode(nb)}catch{name=nb.toString('latin1')}
    if(flags&1)throw bad('This zip is password protected. Remove the password and try again.');
    if(/\/$/.test(name))continue;
    out.push({name,method,csize,usize,lo});
  }
  return out;
}
async function zipData(buf,en){
  if(en.usize===0)return Buffer.alloc(0);
  const lo=en.lo;if(lo+30>buf.length||buf.readUInt32LE(lo)!==0x04034b50)throw new Error('damaged');
  const st=lo+30+buf.readUInt16LE(lo+26)+buf.readUInt16LE(lo+28),raw=buf.subarray(st,st+en.csize);
  if(raw.length!==en.csize)throw new Error('damaged');
  let data;
  if(en.method===0)data=Buffer.from(raw);
  else if(en.method===8)data=await inflateRawA(raw,{maxOutputLength:en.usize+1});
  else throw new Error('method');
  if(data.length!==en.usize)throw new Error('damaged');
  return data;
}
const TRANSLIT={'æ':'ae','Æ':'Ae','ø':'oe','Ø':'Oe','å':'aa','Å':'Aa','ß':'ss','œ':'oe','Œ':'Oe','đ':'d','ł':'l','Ł':'L'};
function cleanSeg(s,isFile){
  let ext='';if(isFile){const m=/^(.*?)(\.[A-Za-z0-9]{1,5})$/.exec(s);if(m){s=m[1];ext=m[2]}}
  let t=s.replace(/[æÆøØåÅßœŒđłŁ]/g,c=>TRANSLIT[c]).normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w\- .]/g,'_').replace(/^[ .]+/,'').replace(/ +$/,'');
  return t?t+ext:'';
}
function pickMain(texts){
  const typ=[...texts.keys()].filter(n=>/\.typ$/i.test(n));if(!typ.length)return null;
  if(texts.has('main.typ'))return 'main.typ';
  const norm=p=>{const o=[];for(const x of p.split('/')){if(x==='..')o.pop();else if(x&&x!=='.')o.push(x)}return o.join('/')};
  const used=new Set();
  for(const n of typ){const dir=n.includes('/')?n.slice(0,n.lastIndexOf('/')):'';
    for(const m of texts.get(n).matchAll(/\b(?:include|import)\s+"([^"\n]+\.typ)"/g))used.add(m[1].startsWith('/')?norm(m[1]):norm(dir+'/'+m[1]))}
  let pool=typ.filter(n=>!used.has(n));if(!pool.length)pool=typ;
  const pref=['main','report','thesis','paper','document','index','project','rapport','opgave'],base=n=>n.slice(n.lastIndexOf('/')+1).replace(/\.typ$/i,'').toLowerCase();
  const rank=n=>{const i=pref.indexOf(base(n));return i<0?99:i};
  pool.sort((a,b)=>(a.split('/').length-b.split('/').length)||(rank(a)-rank(b))||(texts.get(b).length-texts.get(a).length)||(a<b?-1:1));
  return pool[0];
}
async function importZip(zip){
  const entries=zipEntries(zip),skipped=[],items=[];
  for(const en of entries){
    let parts=en.name.replace(/\\/g,'/').replace(/^(\.\/)+/,'').split('/').filter(x=>x&&x!=='.');
    if(!parts.length||parts.includes('..'))continue;
    if(parts[0]==='__MACOSX'||parts.some(x=>x.startsWith('.')||/^(thumbs\.db|desktop\.ini)$/i.test(x)))continue; // hidden and system files are left out without a word
    items.push({parts,en});
  }
  for(let k=0;k<3&&items.length&&items.every(i=>i.parts.length>1&&i.parts[0]===items[0].parts[0]);k++)items.forEach(i=>i.parts.shift()); // everything sits in one folder: use its contents
  let declared=0;const good=[];
  for(const it of items){
    const orig=it.parts.join('/'),isText=TEXT_RE.test(orig);
    if(!isText&&!IMP_ASSET.test(orig)){skipped.push(orig);continue}
    if(it.en.usize>IMP.file||(isText&&it.en.usize>IMP.text&&!IMP_ASSET.test(orig))){skipped.push(orig+' (too large)');continue}
    declared+=it.en.usize;it.orig=orig;it.isText=isText&&it.en.usize<=IMP.text;good.push(it);
  }
  if(declared>IMP.total)throw httpErr(413,'The files in this zip are too large together (over '+IMP.total/1e6+' MB).');
  const used=new Set(),renamed=[],texts=new Map(),assets=[],converted=[],fixed=[];
  for(const it of good){
    let name=it.parts.map((p,i)=>cleanSeg(p,i===it.parts.length-1)).join('/');
    if(it.parts.some((p,i)=>!cleanSeg(p,i===it.parts.length-1))||name.length>120||!IMP_NAME.test(name)||!safeRel(name)){skipped.push(it.orig+' (unsupported name)');continue}
    if(used.has(name.toLowerCase())){const m=/^(.*?)(\.[^./]+)$/.exec(name);let k=2,t;do{t=m[1]+'_'+k++ +m[2]}while(used.has(t.toLowerCase()));name=t}
    used.add(name.toLowerCase());if(name!==it.orig)renamed.push([it.orig,name]);it.name=name;
  }
  const ok=good.filter(i=>i.name);
  for(const it of ok){
    let data;try{data=await zipData(zip,it.en)}catch{skipped.push(it.orig+' (damaged)');it.name=null;continue}
    if(it.isText){
      let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(data)}catch{try{s=new TextDecoder('windows-1252').decode(data)}catch{s=data.toString('latin1')}converted.push(it.name)}
      texts.set(it.name,s.replace(/^﻿/,'').replace(/\r\n?/g,'\n'));
    }else assets.push([it.name,data]);
  }
  if(![...texts.keys()].some(n=>/\.typ$/i.test(n)))throw httpErr(400,'There are no Typst files (.typ) in this zip.');
  // files that had to be renamed: keep the references in the documents pointing at them
  const esc=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  for(const [o,nw] of renamed){
    const ob=o.slice(o.lastIndexOf('/')+1),nb=nw.slice(nw.lastIndexOf('/')+1),re=new RegExp('(["\'/])'+esc(ob)+'(?=["\'])','g');
    for(const [n,t] of texts){if(!/\.typ$/i.test(n))continue;const t2=t.split(o).join(nw).replace(re,(_,c)=>c+nb);if(t2!==t){texts.set(n,t2);if(!fixed.includes(n))fixed.push(n)}}
  }
  const main=pickMain(texts);
  const cap=a=>a.slice(0,30);
  return{src:{texts,assets,main},summary:{files:texts.size+assets.length,main,skipped:cap(skipped),skippedCount:skipped.length,renamed:cap(renamed),renamedCount:renamed.length,converted:cap(converted)}};
}
// deleting a project: its live room, files, pictures, git copy and thumbnail
function removeDoc(d){
  if(d.calToken){calIdx.delete(d.calToken);calCache.delete(d.calToken)}
  svForget(d);
  delete db.docs[d.id];
  const rm=rooms.get(d.id);if(rm){rooms.delete(d.id);for(const c of rm.conns.keys()){try{c.close(1008,'This project was deleted')}catch{}}try{rm.awareness.destroy();rm.doc.destroy()}catch{}}
  for(const x of [path.join(UP,d.id),repoDir(d.id)])fs.rm(x,{recursive:true,force:true},()=>{});
  for(const x of [path.join(TH,d.id+'.png'),docFile(d.id)])fs.rm(x,{force:true},()=>{});
}
// ---- auth
// passwords: scrypt (kv 2 = N 32768; older accounts have the weaker default and are upgraded when they next log in).
// At most two run at the same time so a flood of logins cannot freeze the server.
let kdfActive=0;const kdfQ=[];
const kdf=(pw,salt,kv)=>new Promise((res,rej)=>{
  const run=()=>{kdfActive++;crypto.scrypt(pw,salt,32,kv===2?{N:32768,r:8,p:1,maxmem:96*1024*1024}:{},(e,k)=>{kdfActive--;const n=kdfQ.shift();if(n)n();e?rej(e):res(k)})};
  if(kdfActive<2)run();else if(kdfQ.length>40)rej(httpErr(503,'The server is busy. Try again in a moment.'));else kdfQ.push(run);
});
async function setPw(u,pw){u.salt=crypto.randomBytes(16).toString('hex');u.kv=2;u.hash=(await kdf(pw,u.salt,2)).toString('hex')}
async function newCred(pw){const c={};await setPw(c,pw);return{salt:c.salt,hash:c.hash,kv:2}}
const DUMMY_SALT=crypto.randomBytes(16).toString('hex');
async function checkPw(u,pw){
  const k=await kdf(pw,u?u.salt:DUMMY_SALT,u?u.kv:2);   // same work whether or not the account exists
  if(!u)return false;
  const h=Buffer.from(u.hash,'hex');return h.length===k.length&&crypto.timingSafeEqual(h,k);
}
const sameCode=(a,b)=>{a=Buffer.from(String(a));b=Buffer.from(String(b));return a.length===b.length&&crypto.timingSafeEqual(a,b)};
const cleanPw=v=>String(v==null?'':v).slice(0,256);
// short text from a user: no control characters, trimmed, length-limited
const clean1=(v,n)=>String(v==null?'':v).replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n);
const decUri=x=>{try{return decodeURIComponent(String(x||''))}catch{return ''}};
const okDomain=e=>{const m=/^[^@\s]+@([^@\s]+)$/.exec(e);if(!m)return false;if(!DOMAIN||allowedEmail(e))return true;const d=m[1];return d===DOMAIN||d.endsWith('.'+DOMAIN)};
// Admin alert: someone uploading a lot of large files in a short time (tunable: UPLOAD_ALERT_FILE_MB, UPLOAD_ALERT_COUNT, UPLOAD_ALERT_TOTAL_MB, UPLOAD_ALERT_MINUTES)
const UPA={big:Math.max(.1,Number(process.env.UPLOAD_ALERT_FILE_MB)||2)*1e6,n:Math.max(2,Number(process.env.UPLOAD_ALERT_COUNT)||5),total:Math.max(5,Number(process.env.UPLOAD_ALERT_TOTAL_MB)||40)*1e6,win:Math.max(1,Number(process.env.UPLOAD_ALERT_MINUTES)||10)*6e4};
const upLog=new Map(),upAlerted=new Map();
function trackUpload(me,size,project){
  const now=Date.now(),a=(upLog.get(me.email)||[]).filter(x=>now-x.t<UPA.win);a.push({t:now,size});upLog.set(me.email,a);
  if(upLog.size>5000){for(const [k,v] of upLog)if(!v.length||now-v[v.length-1].t>UPA.win)upLog.delete(k)}
  const big=a.filter(x=>x.size>=UPA.big).length,total=a.reduce((t,x)=>t+x.size,0);
  if(big<UPA.n&&total<UPA.total)return;
  if(now-(upAlerted.get(me.email)||0)<36e5)return;                       // one alert per person per hour
  upAlerted.set(me.email,now);
  const mb=x=>(x/1e6).toFixed(1),mins=Math.max(1,Math.round((now-a[0].t)/6e4));
  const text=me.email+' uploaded '+a.length+' files ('+mb(total)+' MB, '+big+' of them over '+mb(UPA.big)+' MB) in '+mins+' minute'+(mins===1?'':'s')+'. Latest project: '+project+'.';
  let n=0;for(const e of ADMINS){const u=db.users[e];if(u&&isAdmin(u)&&e!==me.email){notify(e,{kind:'alert',from:me.email,title:'Suspicious uploads from '+me.name,text});n++}}
  console.warn('[alert] '+text);if(n)save();
}
// is this person looking at the project right now? (an open editor connection)
const present=(email,d)=>{const r=rooms.get(d.id);if(!r)return false;for(const c of r.conns.keys())if(c.email===email)return true;return false};
// opening (or leaving) a project clears its updates: mark its notifications read and remember when they last saw it
function seenDoc(email,d){const u=db.users[email];if(!u)return;u.seenDoc=u.seenDoc||{};u.seenDoc[d.id]=Date.now();
  const ks=Object.keys(u.seenDoc);if(ks.length>300)for(const k of ks.sort((a,b)=>u.seenDoc[a]-u.seenDoc[b]).slice(0,ks.length-300))delete u.seenDoc[k];
  let ch=false;for(const n of u.notes||[])if(!n.read&&n.doc&&n.doc===d.editCode){n.read=true;ch=true}
  actCache.delete(email);return ch}
const notify=(email,o)=>{const u=db.users[email];if(!u||!o)return;u.notes=u.notes||[];u.notes.unshift({id:code(8),time:Date.now(),read:false,...o});if(u.notes.length>60)u.notes.length=60};
const ADMINS=(process.env.ADMIN_EMAILS||'').toLowerCase().split(/[\s,;]+/).filter(Boolean);
// New accounts at student.aau.dk need the public-facing student mail: letters followed by a two-digit year (name26@student.aau.dk, abcd25@student.aau.dk).
// Administrators listed in ADMIN_EMAILS are always allowed, and EMAIL_FORMAT=off switches the check off.
const okFormat=e=>process.env.EMAIL_FORMAT==='off'||DOMAIN!=='student.aau.dk'||ADMINS.includes(e)||allowedEmail(e)||/^[a-z]{2,12}\d{2}@student\.aau\.dk$/.test(e);
// Without email verification anybody could register the admin's address first, so on a public server the admin tools stay off until verification (SMTP) is set up
const ADMIN_BLOCKED=()=>!MAILCFG&&process.env.ADMIN_WITHOUT_VERIFY!=='1'&&(PROD||/^https:/i.test(String(process.env.PUBLIC_URL||'')));
const isAdmin=u=>!!u&&ADMINS.includes(String(u.email).toLowerCase())&&!ADMIN_BLOCKED();
// sessions: only a hash of the token is stored, tokens expire after 30 days without use
const SESS_TTL=30*864e5,sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const userOf=tok=>{
  if(!tok||typeof tok!=='string'||tok.length>200)return null;
  const k=sha(tok),s=db.sessions[k];if(!s)return null;
  const now=Date.now();if(now-s.l>SESS_TTL){delete db.sessions[k];save();return null}
  const u=db.users[s.e];if(!u)return null;
  if(now-s.l>36e5){s.l=now;save()}
  return u;
};
const bearer=req=>(req.headers.authorization||'').replace(/^Bearer /,'');
function session(email){
  const t=crypto.randomBytes(32).toString('hex'),mine=Object.entries(db.sessions).filter(([,v])=>v.e===email).sort((a,b)=>a[1].l-b[1].l);
  while(mine.length>=12){delete db.sessions[mine.shift()[0]]}
  db.sessions[sha(t)]={e:email,c:Date.now(),l:Date.now()};save();return t;
}
const killSessions=email=>{for(const [k,v] of Object.entries(db.sessions))if(v.e===email)delete db.sessions[k]};
setInterval(()=>{const now=Date.now();let n=0;for(const [k,v] of Object.entries(db.sessions))if(now-v.l>SESS_TTL){delete db.sessions[k];n++}if(n)save()},36e5).unref();
// ---- yjs rooms
// reads a project's saved state without changing anything on disk (falls back to the newest backup that has it)
function readDocFile(id){
  let buf=null,damaged=false;
  try{buf=fs.readFileSync(docFile(id))}catch(e){if(e.code!=='ENOENT')throw e}
  if(buf){try{const doc=new Y.Doc();Y.applyUpdate(doc,new Uint8Array(buf));return{doc,restored:false,damaged:false}}catch(e){damaged=true;logErr('project '+id+' is damaged',e)}}
  for(const day of bkDirs().reverse()){
    try{const doc=new Y.Doc();Y.applyUpdate(doc,new Uint8Array(fs.readFileSync(path.join(BK,day,'docs',id+'.ystate'))));return{doc,restored:day,damaged}}catch{}
  }
  return{doc:new Y.Doc(),restored:false,damaged};
}
function loadDoc(id){
  const r=readDocFile(id);
  if(r.damaged){try{fs.renameSync(docFile(id),docFile(id)+'.damaged-'+Date.now())}catch{}}
  if(r.restored)console.error('Project '+id+': the saved file was missing or damaged, restored from the backup of '+r.restored+'.');
  return r;
}
// run fn on a project's content without keeping it in memory afterwards (used by search)
function withDoc(d,fn){
  const r=rooms.get(d.id);if(r){r.touch=Date.now();return fn(r.doc)}
  const x=readDocFile(d.id);try{return fn(x.doc)}finally{x.doc.destroy()}
}
function room(d){
  let r=rooms.get(d.id); if(r){r.touch=Date.now();return r}
  const x=loadDoc(d.id),doc=x.doc;
  r={doc,awareness:new aw.Awareness(doc),conns:new Map(),dirty:!!(x.restored||x.damaged),touch:Date.now(),metaAt:0,frozen:false}; r.awareness.setLocalState(null);
  doc.on('update',(u,origin)=>{
    r.dirty=true;const now=r.touch=Date.now();if(d.calToken)calCache.delete(d.calToken);if(d.svTokens)for(const k in d.svTokens)svDefCache.delete(d.id+'/'+k);
    if(now-r.metaAt>15000){r.metaAt=now;d.updated=now;if(origin&&origin.email){d.edits=d.edits||{};d.edits[origin.email]=now}save()}else schedule();
    const e=enc.createEncoder();enc.writeVarUint(e,0);sync.writeUpdate(e,u);const m=enc.toUint8Array(e);
    r.conns.forEach((_,c)=>c!==origin&&wsend(c,m));
  });
  r.awareness.on('update',({added,updated,removed},origin)=>{
    const ch=added.concat(updated,removed);
    if(origin&&r.conns.has(origin)){const s=r.conns.get(origin);added.forEach(i=>s.add(i));removed.forEach(i=>s.delete(i))}
    const e=enc.createEncoder();enc.writeVarUint(e,1);enc.writeVarUint8Array(e,aw.encodeAwarenessUpdate(r.awareness,ch));
    const m=enc.toUint8Array(e);r.conns.forEach((_,c)=>wsend(c,m));
  });
  doc.getMap('files').observeDeep((events,tr)=>{
    const o=tr.origin;if(!o||!o.email)return;let n=0;
    for(const ev of events)if(ev.target instanceof Y.Text&&ev.delta)for(const op of ev.delta)if(typeof op.insert==='string')n+=op.insert.length;
    if(n)record(o.email,d.id,n);
  });
  rooms.set(d.id,r);return r;
}
// projects nobody has open for ten minutes leave memory (their file on disk is the source of truth)
setInterval(()=>{
  const now=Date.now();
  for(const [id,r] of rooms){
    if(r.conns.size||now-r.touch<10*60000)continue;
    if(r.dirty||wq.has(docFile(id))){schedule();continue}
    rooms.delete(id);try{r.awareness.destroy();r.doc.destroy()}catch{}
  }
},60000).unref();
const wsend=(ws,m)=>{if(ws.readyState!==1)return;if(ws.bufferedAmount>16e6){try{ws.terminate()}catch{}return}ws.send(m,()=>{})};
function notifyComments(d,t){const r=rooms.get(d.id);if(!r)return;const e=enc.createEncoder();enc.writeVarUint(e,t||4);const m=enc.toUint8Array(e);r.conns.forEach((_,c)=>wsend(c,m))}
function connect(ws,d,canEdit){
  const r=room(d);r.conns.set(ws,new Set());ws.isAlive=true;
  ws.on('pong',()=>{ws.isAlive=true});
  ws.on('error',()=>{});
  let win=Date.now(),wn=0,wb=0;
  ws.on('message',(raw,isBinary)=>{
    try{
      if(isBinary===false)return;
      const now=Date.now();if(now-win>10000){win=now;wn=0;wb=0}
      wn++;wb+=raw.length;if(wn>3000||wb>48e6){ws.close(1008,'Too many messages');return}
      r.touch=now;
      const u8=new Uint8Array(raw);const dd=dec.createDecoder(u8);const type=dec.readVarUint(dd);
      if(type===0){
        const pk=dec.createDecoder(u8);dec.readVarUint(pk);
        if((!canEdit||r.frozen)&&dec.readVarUint(pk)!==0) return; // view-only: ignore writes
        const e=enc.createEncoder();enc.writeVarUint(e,0);
        sync.readSyncMessage(dd,e,r.doc,ws);
        if(enc.length(e)>1) wsend(ws,enc.toUint8Array(e));
      } else if(type===1) aw.applyAwarenessUpdate(r.awareness,dec.readVarUint8Array(dd),ws);
    }catch(e){}
  });
  ws.on('close',()=>{const ids=r.conns.get(ws);r.conns.delete(ws);aw.removeAwarenessStates(r.awareness,Array.from(ids||[]),null);r.touch=Date.now()});
  let e=enc.createEncoder();enc.writeVarUint(e,0);sync.writeSyncStep1(e,r.doc);wsend(ws,enc.toUint8Array(e));
  const st=r.awareness.getStates();
  if(st.size){e=enc.createEncoder();enc.writeVarUint(e,1);enc.writeVarUint8Array(e,aw.encodeAwarenessUpdate(r.awareness,Array.from(st.keys())));wsend(ws,enc.toUint8Array(e))}
}
// ---- git (real repositories via isomorphic-git, one per project, stored in DATA_DIR/repos/<id>)
const repoDir=id=>path.join(DIR,'repos',id), MANIFEST='.aau-manifest.json', OID=/^[0-9a-f]{40}$/, queue=new Map();
const locked=(id,fn)=>{const p=(queue.get(id)||Promise.resolve()).then(fn),t=p.catch(()=>{});queue.set(id,t);t.then(()=>{if(queue.get(id)===t)queue.delete(id)});return p};
async function snapshot(d,me,message){
  const dir=repoDir(d.id);fs.mkdirSync(dir,{recursive:true,mode:0o700});
  await git.init({fs,dir,defaultBranch:'main'});
  // clear the project's own files, but leave anything else in the repository alone (README, LICENSE, .gitignore, ...)
  for(const f of walk(dir))if(TEXT_RE.test(f)||ASSET_RE.test(f)||f===MANIFEST)fs.rmSync(path.join(dir,f),{force:true});
  const r=room(d);
  // file names come from the shared document, so every one is checked before it is allowed to touch the disk
  r.doc.getMap('files').forEach((t,n)=>{const f=safeJoin(dir,n);if(!f)return;fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,String(t&&t.toString?t.toString():''))});
  r.doc.getMap('assets').forEach((_,n)=>{const src=safeJoin(path.join(UP,d.id),n),f=safeJoin(dir,n);if(src&&f&&fs.existsSync(src)){fs.mkdirSync(path.dirname(f),{recursive:true});fs.copyFileSync(src,f)}});
  for(const [f,,w] of await git.statusMatrix({fs,dir})){if(w===0)await git.remove({fs,dir,filepath:f});else await git.add({fs,dir,filepath:f})}
  const changed=(await git.statusMatrix({fs,dir})).some(([,h,w,st])=>!(h===1&&w===1&&st===1));
  if(!changed)throw new Error('Nothing to commit: no changes since the last commit');
  return git.commit({fs,dir,message,author:{name:me.name,email:me.email}});
}
async function readCommit(dir,oid){
  if(!OID.test(String(oid)))throw new Error('Bad commit id');
  const all=(await git.listFiles({fs,dir,ref:oid})).filter(f=>f!==MANIFEST&&safeRel(f));
  if(all.length>600)throw new Error('This repository has too many files for the editor (more than 600)');
  const rd=async f=>Buffer.from((await git.readBlob({fs,dir,oid,filepath:f})).blob);
  return{man:{files:all.filter(f=>TEXT_RE.test(f)),assets:all.filter(f=>ASSET_RE.test(f))},rd};
}
async function restore(d,oid,only){
  const dir=repoDir(d.id),{man,rd}=await readCommit(dir,oid),r=room(d);
  const files=r.doc.getMap('files'),assets=r.doc.getMap('assets');
  const tNames=only?man.files.filter(n=>n===only):man.files, aNames=only?man.assets.filter(n=>n===only):man.assets;
  const texts={},blobs={};let total=0;
  const tooBig=()=>new Error('This version is too large to restore here (more than '+RESTORE_MAX/1e6+' MB of files)');
  for(const n of tNames){texts[n]=(await rd(n)).toString();total+=texts[n].length;if(total>RESTORE_MAX)throw tooBig()}
  for(const n of aNames){blobs[n]=await rd(n);total+=blobs[n].length;if(total>RESTORE_MAX)throw tooBig()}
  const ud=path.join(UP,d.id),uf=n=>safeJoin(ud,n);
  const gone=only?((man.files.includes(only)||man.assets.includes(only))?[]:[only]):[...files.keys()].concat([...assets.keys()]).filter(n=>!man.files.includes(n)&&!man.assets.includes(n));
  fs.mkdirSync(ud,{recursive:true,mode:0o700});
  r.doc.transact(()=>{
    for(const n of tNames){if(assets.has(n)){assets.delete(n);const p=uf(n);if(p)fs.rmSync(p,{force:true})}const t=files.get(n);if(t){t.delete(0,t.length);t.insert(0,texts[n])}else files.set(n,new Y.Text(texts[n]))}
    for(const n of aNames){if(files.has(n)&&n!=='main.typ')files.delete(n);const p=uf(n);if(!p)continue;fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,blobs[n]);assets.set(n,{size:blobs[n].length,v:Date.now()})}
    for(const n of gone){if(files.has(n)&&n!=='main.typ')files.delete(n);if(assets.has(n)){assets.delete(n);const p=uf(n);if(p)fs.rmSync(p,{force:true})}}
  });
}
/* ---- GitHub App (user-to-server authorization) ---- */
let GHF={},GHNOTE='';
{const tried=[];
 const HOMECFG=path.join(require('os').homedir(),'.aau-typst-editor');
 for(const f of [path.join(DIR,'github-app.json'),path.join(__dirname,'github-app.json'),path.join(HOMECFG,'github-app.json'),path.join(DIR,'github-app.json.txt'),path.join(__dirname,'github-app.json.txt')]){
  tried.push(f);let t;try{t=fs.readFileSync(f,'utf8')}catch{continue}
  try{GHF=JSON.parse(t.replace(/^\uFEFF/,'').replace(/[\u201C\u201D]/g,'"'));GHNOTE='Read '+f;break}
  catch(e){GHNOTE='Found '+f+' but it is not valid JSON ('+e.message+'). Check the quotes, commas and braces.';break}
 }
 if(!GHNOTE){
   let near=[];try{near=fs.readdirSync(__dirname).filter(n=>/git|app|secret/i.test(n)&&!/^server|^collab|^typst|\.html$/.test(n))}catch{}
   GHNOTE='No github-app.json found. Looked in: '+[...new Set(tried.filter(x=>!x.endsWith('.txt')))].join(', ')+'.'+(near.length?' Files in the server folder with similar names: '+near.map(n=>'"'+n+'"').join(', ')+'.':' The server folder has no file with a similar name, so the file is probably in a different folder (for example from an older download). The server folder is '+__dirname+'.')}}
const GH={slug:process.env.GITHUB_APP_SLUG||GHF.slug||'',clientId:process.env.GITHUB_CLIENT_ID||GHF.clientId||'',clientSecret:process.env.GITHUB_CLIENT_SECRET||GHF.clientSecret||'',
  publicUrl:String(process.env.PUBLIC_URL||GHF.publicUrl||'http://localhost:'+PORT).replace(/\/+$/,''),
  web:String(process.env.GITHUB_WEB_URL||'https://github.com').replace(/\/+$/,''),api:String(process.env.GITHUB_API_URL||'https://api.github.com').replace(/\/+$/,'')};
// people sometimes paste the whole address (https://github.com/apps/aau-typst) instead of just the name: keep only the name
{const raw=String(GH.slug||'').trim().replace(/^["']|["']$/g,'').split(/[?#]/)[0],m=/\/apps\/([^\/]+)/.exec(raw);GH.slug=m?m[1]:raw.split('/').filter(Boolean).pop()||''}
GH.clientId=String(GH.clientId||'').trim();GH.clientSecret=String(GH.clientSecret||'').trim();
GH.configured=!!(GH.slug&&GH.clientId&&GH.clientSecret);
const GHMISSING=[['slug',GH.slug],['clientId',GH.clientId],['clientSecret',GH.clientSecret]].filter(x=>!x[1]).map(x=>x[0]);
if(!GH.configured&&GHMISSING.length<3&&!/not valid JSON|No github-app/.test(GHNOTE))GHNOTE+='. Missing values: '+GHMISSING.join(', ');
const ghStates=new Map(),ghRefreshing=new Map();
const ghInstallUrl=email=>{for(const [k,v] of ghStates)if(v.exp<Date.now())ghStates.delete(k);
  const state=crypto.randomBytes(18).toString('hex');ghStates.set(state,{email,exp:Date.now()+15*60000});
  return GH.web+'/apps/'+GH.slug+'/installations/new?state='+state};
async function ghTokenRequest(params){
  const r=await fetch(GH.web+'/login/oauth/access_token',{method:'POST',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json',Accept:'application/json','User-Agent':'aau-typst-editor'},body:JSON.stringify({client_id:GH.clientId,client_secret:GH.clientSecret,...params})});
  const t=await r.json().catch(()=>({}));
  if(!r.ok||t.error||!t.access_token)throw new Error(t.error_description||t.error||'GitHub did not accept the request');
  return {access:t.access_token,exp:t.expires_in?Date.now()+t.expires_in*1000:0,refresh:t.refresh_token||''};
}
async function ghApi(p,tok){
  const r=await fetch(GH.api+p,{signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+tok,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'aau-typst-editor'}});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){const e=new Error(j.message||('GitHub answered '+r.status));e.status=r.status;throw e}
  return j;
}
async function ghAccess(me){
  if(!me.gh||typeof me.gh!=='object')throw new Error('Connect GitHub first');
  if(me.gh.exp&&me.gh.exp<Date.now()+60000){
    let pr=ghRefreshing.get(me.email);
    if(!pr){
      pr=(async()=>{
        if(!me.gh.refresh||!GH.configured){delete me.gh;save();throw new Error('Your GitHub connection expired. Connect GitHub again.')}
        try{const t=await ghTokenRequest({grant_type:'refresh_token',refresh_token:me.gh.refresh});me.gh={...me.gh,...t};save()}
        catch{delete me.gh;save();throw new Error('Your GitHub connection expired. Connect GitHub again.')}
      })().finally(()=>ghRefreshing.delete(me.email));
      ghRefreshing.set(me.email,pr);
    }
    await pr;
  }
  return me.gh.access;
}
const GH_CLOSE='setTimeout(function(){window.close()},1200)';
const GH_CSP="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-"+crypto.createHash('sha256').update(GH_CLOSE).digest('base64')+"'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
async function ghCallback(req,res){
  const q=new URL(req.url,'http://x').searchParams;
  const page=(ok,msg)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':GH_CSP});
    res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GitHub</title><body style="font:16px system-ui,sans-serif;max-width:460px;margin:12vh auto;padding:0 20px;text-align:center"><h2>${ok?'GitHub connected':'Could not connect GitHub'}</h2><p>${esc0(String(msg).slice(0,300))}</p><p><a href="${esc0(GH.publicUrl)}/">Back to the editor</a></p>${ok?'<script>'+GH_CLOSE+'</script>':''}</body></html>`)};
  try{
    if(!GH.configured)return page(false,'The GitHub App is not set up on this server.');
    if(q.get('error'))return page(false,q.get('error_description')||q.get('error'));
    const st=ghStates.get(q.get('state')||'');ghStates.delete(q.get('state')||'');
    if(!st||st.exp<Date.now())return page(false,'This link has expired. Go back to the editor and press Connect GitHub again.');
    if(!q.get('code'))return page(false,'GitHub did not send an authorization code.');
    const t=await ghTokenRequest({code:q.get('code'),redirect_uri:GH.publicUrl+'/api/github/callback'});
    const u=await ghApi('/user',t.access),user=db.users[st.email];if(!user)return page(false,'Account not found.');
    user.gh={...t,login:u.login};save();
    let n=1;try{n=((await ghApi('/user/installations?per_page=1',t.access)).installations||[]).length}catch{}
    if(!n){res.writeHead(302,{Location:ghInstallUrl(st.email),'Cache-Control':'no-store'});return res.end()}
    page(true,'You are connected as '+u.login+'. You can close this tab and go back to the editor.');
  }catch(e){page(false,scrub(e.message))}
}
async function ghRoute(req,res,parts,me){
  const act=parts[3],m=req.method;
  try{
    if(act==='status'&&m==='GET')return send(res,200,{configured:GH.configured,slug:GH.slug,connected:!!(me.gh&&typeof me.gh==='object'),login:me.gh&&me.gh.login||'',installUrl:GH.configured?GH.web+'/apps/'+GH.slug+'/installations/new':''});
    if(!GH.configured)return send(res,400,{error:'The GitHub App is not set up on this server yet.'});
    if(act==='connect'&&m==='POST'){
      for(const [k,v] of ghStates)if(v.exp<Date.now())ghStates.delete(k);
      const state=crypto.randomBytes(18).toString('hex');ghStates.set(state,{email:me.email,exp:Date.now()+10*60000});
      const url=GH.web+'/login/oauth/authorize?'+new URLSearchParams({client_id:GH.clientId,redirect_uri:GH.publicUrl+'/api/github/callback',state});
      return send(res,200,{url});
    }
    if(act==='install'&&m==='POST')return send(res,200,{url:ghInstallUrl(me.email)});
    if(act==='disconnect'&&m==='POST'){
      const g=me.gh;delete me.gh;save();
      if(g&&g.access)fetch(GH.api+'/applications/'+GH.clientId+'/grant',{method:'DELETE',signal:AbortSignal.timeout(20000),headers:{Authorization:'Basic '+Buffer.from(GH.clientId+':'+GH.clientSecret).toString('base64'),Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'aau-typst-editor'},body:JSON.stringify({access_token:g.access})}).catch(()=>{});
      return send(res,200,{ok:true});
    }
    if(act==='repos'&&m==='GET'){
      const tok=await ghAccess(me);let inst;
      try{inst=await ghApi('/user/installations?per_page=100',tok)}catch(e){if(e.status===401){delete me.gh;save();throw new Error('Your GitHub connection is no longer valid. Connect GitHub again.')}throw e}
      const repos=[],manage=[];
      for(const i of inst.installations||[]){
        manage.push({account:i.account&&i.account.login,url:i.html_url});
        const r=await ghApi('/user/installations/'+i.id+'/repositories?per_page=100',tok);
        for(const x of r.repositories||[])repos.push({full:x.full_name,url:x.html_url,private:!!x.private,branch:x.default_branch||'main',account:i.account&&i.account.login});
      }
      repos.sort((a,b)=>a.full.localeCompare(b.full));
      return send(res,200,{repos,manage,installUrl:GH.web+'/apps/'+GH.slug+'/installations/new'});
    }
    return send(res,404,{error:'Not found'});
  }catch(e){return send(res,400,{error:scrub(e.message)})}
}
let pkgCache=null,pkgAt=0;
const GIT_HOSTS=(process.env.GIT_HOSTS||'github.com').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
function parseRepoUrl(u){
  let x;try{x=new URL(String(u).trim())}catch{throw new Error('That does not look like a repository address. Use https://github.com/owner/repo')}
  const local=/^(localhost|127\.)/.test(x.hostname);
  if(!(x.protocol==='https:'||(x.protocol==='http:'&&local)))throw new Error('Use an https:// repository address');
  if(!GIT_HOSTS.includes(x.host.toLowerCase()))throw new Error('Only these hosts are allowed: '+GIT_HOSTS.join(', '));
  const m=/^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(x.pathname);
  if(!m)throw new Error('Use the form https://'+x.host+'/owner/repository');
  return x.protocol+'//'+x.host+'/'+m[1]+'/'+m[2];
}
const gitErr=e=>{
  const m=String(e&&e.message||e),code=e&&e.code;
  if(code==='PushRejectedError'||/not a simple fast-forward/i.test(m))return 'The repository has changes this project does not have yet. Pull first, then push again (or force push to overwrite them).';
  if(code==='HttpError'||/HTTP Error: (401|403|404)/i.test(m)){
    if(/401|403/.test(m))return 'GitHub refused access. Make sure the GitHub App is installed on this repository with Contents read and write, and that your GitHub account can write to it. You can also disconnect and connect GitHub again.';
    if(/404/.test(m))return 'Repository not found, or the GitHub App is not installed on it. Install the app on the repository (Version control, "Install on more repositories"), then try again.';
  }
  if(code==='MergeConflictError'||/conflict/i.test(m)){const f=e&&e.data&&e.data.filepaths;return 'Both sides changed the same lines'+(f?' in '+f.join(', '):'')+', so they cannot be merged automatically. Nothing was changed. Copy the parts you want to keep, then use "Replace with the repository version" and paste them back in.'}
  if(/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed/i.test(m))return 'Could not reach the repository host. Check the server\'s internet connection.';
  return scrub(m);
};
async function gitSync(d,me,act,j){
  const rm=d.remote;if(!rm)throw new Error('Link a repository first');
  const owner=rm.by&&db.users[rm.by],has=u=>u&&u.gh&&typeof u.gh==='object';
  const src=has(owner)?owner:has(me)?me:null;
  if(!src)throw new Error(owner&&owner.name?owner.name+' linked this repository and needs to connect GitHub again before anyone can push or pull.':'Connect GitHub first.');
  const tok=await ghAccess(src);
  const dir=repoDir(d.id),onAuth=()=>({username:'x-access-token',password:tok});
  fs.mkdirSync(dir,{recursive:true});await git.init({fs,dir,defaultBranch:'main'});
  await git.addRemote({fs,dir,remote:'origin',url:rm.url,force:true});
  const author={name:me.name,email:me.email};
  const quiet=async msg=>{try{await snapshot(d,me,msg)}catch(e){if(!/Nothing to commit/.test(e.message))throw e}};
  if(act==='push'){
    await quiet(String(j.message||'Update').slice(0,200));
    const local=await git.resolveRef({fs,dir,ref:'main'}).catch(()=>null);if(!local)throw new Error('Nothing to push yet');
    const force=j.force===true;
    try{await git.push({fs,http:gitHttp,dir,remote:'origin',url:rm.url,ref:'main',remoteRef:rm.branch,onAuth,force})}
    catch(e){
      if(!force&&(e&&e.code==='PushRejectedError'||/not a simple fast-forward/i.test(String(e&&e.message)))){const x=new Error('GitHub has changes this project does not have yet (or the two histories are unrelated).');x.need='force';throw x}
      throw e;
    }
    return {result:force?'forced':'pushed',oid:local};
  }
  // pull
  try{await git.fetch({fs,http:gitHttp,dir,remote:'origin',url:rm.url,ref:rm.branch,singleBranch:true,tags:false,onAuth})}
  catch(e){if(/Could not find|not find/i.test(String(e.message)))throw new Error('The branch "'+rm.branch+'" does not exist in the repository yet. Push to create it.');throw e}
  const remote=await git.resolveRef({fs,dir,ref:'refs/remotes/origin/'+rm.branch});
  let local=await git.resolveRef({fs,dir,ref:'main'}).catch(()=>null);
  const replace=async()=>{await git.writeRef({fs,dir,ref:'refs/heads/main',value:remote,force:true});await restore(d,remote,null);return {result:'replaced',oid:remote}};
  if(!local){if(!j.force){const e=new Error('Pulling replaces this project\'s files with the repository version.');e.need='replace';throw e}return replace()}
  await quiet('Save before pull');local=await git.resolveRef({fs,dir,ref:'main'});
  if(local===remote)return {result:'uptodate'};
  const base=await git.findMergeBase({fs,dir,oids:[local,remote]}).catch(()=>[]);
  if(!base.length){if(!j.force){const e=new Error('This project and the repository do not share any history. Pulling replaces this project\'s files with the repository version.');e.need='replace';throw e}return replace()}
  if(j.force)return replace();
  if(await git.isDescendent({fs,dir,oid:local,ancestor:remote}))return {result:'uptodate'};
  if(await git.isDescendent({fs,dir,oid:remote,ancestor:local})){await git.writeRef({fs,dir,ref:'refs/heads/main',value:remote,force:true});await restore(d,remote,null);return {result:'fastforward',oid:remote}}
  const mg=await git.merge({fs,dir,ours:'main',theirs:remote,author,message:'Merge '+rm.branch+' from the repository',abortOnConflict:true});
  const head=await git.resolveRef({fs,dir,ref:'main'});await restore(d,head,null);return {result:'merged',oid:head};
}
const hasGh=u=>!!(u&&u.gh&&typeof u.gh==='object');
function remoteInfo(d,me,edit){
  const r=d.remote||null,owner=r&&r.by&&db.users[r.by];
  return {remote:r?{url:r.url,branch:r.branch}:null,hasToken:hasGh(me),canSync:!!(r&&(hasGh(owner)||hasGh(me))),
    linkedBy:owner?(owner.name||owner.email):'',linkedByMe:!!(r&&r.by===me.email),linkedByConnected:hasGh(owner),canEdit:edit};
}
async function gitRoute(req,res,parts,j,me){
  const [d,edit]=findDoc(parts[3],req,me);if(!d)return send(res,404,{error:'Project not found'});
  const act=parts[4],dir=repoDir(d.id),m=req.method;
  try{
    if(act==='log'&&m==='GET'){
      let l=[];try{l=await git.log({fs,dir,depth:200})}catch{}
      return send(res,200,l.map(c=>({oid:c.oid,message:c.commit.message.trim(),author:c.commit.author.name,time:c.commit.author.timestamp})));
    }
    if(act==='remote'&&m==='GET')return send(res,200,remoteInfo(d,me,edit));
    if(act==='show'&&m==='GET'){
      const {man,rd}=await readCommit(dir,parts[5]),files={};
      for(const n of man.files)files[n]=(await rd(n)).toString();
      return send(res,200,{files,assets:man.assets});
    }
    if(!edit)return send(res,403,{error:'View-only code'});
    if(m!=='GET'&&limited('git:'+me.email,60,60000))return send(res,429,{error:'Slow down a little and try again in a minute.'});
    if(act==='remote'&&m==='PUT'){
      const url=parseRepoUrl(j.url),branch=String(j.branch||'main').trim();
      if(!/^[\w][\w./-]{0,100}$/.test(branch)||branch.includes('..'))return send(res,400,{error:'Invalid branch name'});
      if(!hasGh(me))return send(res,400,{error:'Connect GitHub first'});
      const o=d.remote&&d.remote.by&&d.remote.by!==me.email&&db.users[d.remote.by];
      if(hasGh(o))return send(res,403,{error:(o.name||o.email)+' linked this repository, so only they can change it.'});
      d.remote={url,branch,by:me.email};save();return send(res,200,remoteInfo(d,me,edit));
    }
    if(act==='remote'&&m==='DELETE'){const o=d.remote&&d.remote.by&&d.remote.by!==me.email&&db.users[d.remote.by];
      if(hasGh(o))return send(res,403,{error:(o.name||o.email)+' linked this repository, so only they can unlink it.'});
      delete d.remote;save();return send(res,200,remoteInfo(d,me,edit))}
    if((act==='push'||act==='pull')&&m==='POST'){
      try{const r=await locked(d.id,()=>gitSync(d,me,act,j));return send(res,200,r)}
      catch(e){return send(res,e.need?409:400,{error:gitErr(e),need:e.need})}
    }
    if(act==='commit'&&m==='POST'){
      const oid=await locked(d.id,()=>snapshot(d,me,String(j.message||'Update').slice(0,200)));
      return send(res,200,{oid});
    }
    if(act==='restore'&&m==='POST'){
      await locked(d.id,()=>restore(d,j.oid,j.file?String(j.file):null));return send(res,200,{ok:true});
    }
    send(res,404,{error:'Not found'});
  }catch(e){if(e&&e.http)return send(res,e.http,{error:e.message});send(res,400,{error:scrub(e&&e.message||e)})}
}
// ---- full backup as one .tar.gz (data, every project, uploads, pictures, version history). Secrets such as smtp.json are never included.
let backupBusy=false;
function tarHeader(name,size,mtime,type){
  const h=Buffer.alloc(512),put=(s,o,l)=>{h.write(s,o,Math.min(l,Buffer.byteLength(s)),'utf8')},oct=(n,l)=>n.toString(8).padStart(l-1,'0')+'\0';
  let nm=name,prefix='';
  if(Buffer.byteLength(nm)>100){const i=nm.lastIndexOf('/',nm.length-1);prefix=nm.slice(0,i);nm=nm.slice(i+1)}
  put(nm,0,100);put(oct(type==='5'?0o755:0o644,8),100,8);put(oct(0,8),108,8);put(oct(0,8),116,8);put(oct(size,12),124,12);put(oct(Math.floor(mtime/1000),12),136,12);
  h.fill(0x20,148,156);h[156]=type.charCodeAt(0);put('ustar\0',257,6);put('00',263,2);put(prefix,345,155);
  let sum=0;for(let i=0;i<512;i++)sum+=h[i];put(sum.toString(8).padStart(6,'0')+'\0 ',148,8);return h;
}
function paxRecord(key,val){const body=' '+key+'='+val+'\n';let len=Buffer.byteLength(body)+1;while(String(len).length+Buffer.byteLength(body)!==len)len=String(len).length+Buffer.byteLength(body);return Buffer.from(len+body)}
async function* tarEntries(list){
  const pad=n=>Buffer.alloc((512-(n%512))%512);
  for(const e of list){
    const nameBytes=Buffer.byteLength(e.name);let name=e.name;
    if(nameBytes>100&&(nameBytes>255||(()=>{const i=e.name.lastIndexOf('/');return i<0||Buffer.byteLength(e.name.slice(0,i))>155||Buffer.byteLength(e.name.slice(i+1))>100})())){
      const px=paxRecord('path',e.name);yield tarHeader('PaxHeader/'+crypto.createHash('md5').update(e.name).digest('hex').slice(0,8),px.length,e.mtime,'x');yield px;yield pad(px.length);name=e.name.slice(-90)}
    if(e.data){const b=e.data;yield tarHeader(name,b.length,e.mtime,'0');yield b;yield pad(b.length);continue}
    let fh;try{fh=await fs.promises.open(e.file,'r')}catch{continue}
    try{
      yield tarHeader(name,e.size,e.mtime,'0');
      let left=e.size;const buf=Buffer.alloc(256*1024);
      while(left>0){const {bytesRead}=await fh.read(buf,0,Math.min(buf.length,left),null);if(!bytesRead){yield Buffer.alloc(left);left=0;break}yield Buffer.from(buf.subarray(0,bytesRead));left-=bytesRead}
      yield pad(e.size);
    }finally{await fh.close().catch(()=>{})}
  }
  yield Buffer.alloc(1024);
}
async function streamBackup(res){
  const list=[],now=Date.now();
  list.push({name:'data.json',data:Buffer.from(JSON.stringify({...db,sessions:{}})),mtime:now});
  const addDir=async(dir,base)=>{let ents;try{ents=await fs.promises.readdir(dir,{withFileTypes:true})}catch{return}
    for(const e of ents){const f=path.join(dir,e.name),n=base+'/'+e.name;
      if(e.isDirectory())await addDir(f,n);
      else if(e.isFile()&&!/\.(tmp|damaged-\d+|corrupt-\d+)$/.test(e.name)){try{const st=await fs.promises.stat(f);list.push({name:n,file:f,size:st.size,mtime:st.mtimeMs})}catch{}}}};
  for(const d of ['docs','uploads','thumbs','avatars','repos','surveys'])await addDir(path.join(DIR,d),d);
  const gz=zlib.createGzip({level:6}),{Readable}=require('stream'),{pipeline}=require('stream/promises');
  await pipeline(Readable.from(tarEntries(list)),gz,res);
}
// ---- pictures (avatars, team pictures, thumbnails): only real PNG or JPEG files are accepted and served
const imgKind=b=>b&&b.length>8&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47&&b[4]===0x0d&&b[5]===0x0a&&b[6]===0x1a&&b[7]===0x0a?'png':b&&b.length>3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff?'jpg':null;
const IMG_LONG='private, max-age=31536000, immutable',IMG_SHORT='private, max-age=60, must-revalidate';
function sendImage(req,res,file,cc){
  fs.readFile(file,(e,b)=>{
    const k=e?null:imgKind(b);if(!k)return send(res,404,{error:'No picture'});
    res.writeHead(200,{'Content-Type':k==='png'?'image/png':'image/jpeg','Content-Length':b.length,'Cache-Control':cc});res.end(b);
  });
}
// ---- http
const {pipeline}=require('stream');
// security headers on every response
const SEC={
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Cross-Origin-Opener-Policy':'same-origin-allow-popups','Cross-Origin-Resource-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()',
  'X-Robots-Tag':'noindex, nofollow'
};
const proxyTrusted=req=>TRUST_PROXY!=='0'&&(TRUST_PROXY==='1'||isLoopback(req.socket.remoteAddress));
const isHttps=req=>!!req.socket.encrypted||/^https:/i.test(GH.publicUrl)||(proxyTrusted(req)&&String(req.headers['x-forwarded-proto']||'').split(',').pop().trim().toLowerCase()==='https');
const IMMUTABLE='public, max-age=31536000, immutable';
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.ttf':'font/ttf','.otf':'font/otf','.png':'image/png','.ico':'image/x-icon','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.aff':'text/plain; charset=utf-8','.dic':'text/plain; charset=utf-8','.json':'application/json; charset=utf-8','.md':'text/markdown; charset=utf-8','.gz':'application/octet-stream'};
const COMPRESSIBLE=new Set(['.html','.js','.css','.wasm','.ttf','.otf','.svg','.json','.txt','.aff','.dic','.md']);
const CACHE=path.join(DIR,'cache');
try{fs.mkdirSync(CACHE,{recursive:true,mode:0o700});for(const f of fs.readdirSync(CACHE)){const x=path.join(CACHE,f);try{if(Date.now()-fs.statSync(x).mtimeMs>30*864e5)fs.rmSync(x,{force:true})}catch{}}}catch{}

// fingerprint of a file's content (used in ?v= so browsers can keep it forever until it changes)
const verCache=new Map();
function fileVer(file){
  let st;try{st=fs.statSync(file)}catch{return'0'}
  const k=st.size+'-'+st.mtimeMs,c=verCache.get(file);if(c&&c.k===k)return c.v;
  const v=crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0,10);
  verCache.set(file,{k,v});return v;
}
const notModified=(req,etag)=>{
  const inm=req.headers['if-none-match'];if(!inm)return false;
  const strip=t=>t.trim().replace(/^W\//,'');
  return inm.split(',').some(t=>t.trim()==='*'||strip(t)===strip(etag));
};
// ---- the web page itself: scripts get a fingerprint, and the Content-Security-Policy lists exactly the inline scripts it contains
let htmlRec=null,htmlChecked=0;
function loadHtml(){
  const now=Date.now();if(htmlRec&&now-htmlChecked<2000)return htmlRec;htmlChecked=now;
  let names=[];try{names=fs.readdirSync(__dirname).filter(n=>/^aau-typst-editor(-v\d+)?\.html$/.test(n))}catch{}
  if(!names.length)return null;
  const vn=n=>+((/-v(\d+)\.html$/.exec(n)||[0,0])[1]);names.sort((a,b)=>vn(b)-vn(a));
  const file=path.join(__dirname,names[0]),st=fs.statSync(file),cj=path.join(__dirname,'collab.js'),tj=path.join(__dirname,'typst-all-in-one.js');
  const key=[file,st.size,st.mtimeMs,fileVer(cj),fileVer(tj)].join('|');
  if(htmlRec&&htmlRec.key===key)return htmlRec;
  let html=fs.readFileSync(file,'utf8');
  html=html.replace(/(["'])\.\/(collab\.js|typst-all-in-one\.js)\1/g,(m0,q,f)=>q+'./'+f+'?v='+fileVer(path.join(__dirname,f))+q);
  const hashes=[];html.replace(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi,(m0,body)=>{if(body.trim())hashes.push(crypto.createHash('sha256').update(body).digest('base64'));return m0});
  const body=Buffer.from(html);
  htmlRec={key,body,hashes,etag:'"'+crypto.createHash('sha1').update(body).digest('base64url').slice(0,22),
    br:zlib.brotliCompressSync(body,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:11,[zlib.constants.BROTLI_PARAM_SIZE_HINT]:body.length}}),gz:zlib.gzipSync(body,{level:9})};
  return htmlRec;
}
const cspCache=new Map();
function cspFor(req,hashes){
  const host=String(req.headers.host||'').toLowerCase(),ok=/^([a-z0-9.-]+|\[[0-9a-f:]+\])(:\d{1,5})?$/.test(host),https=isHttps(req);
  const k=(ok?host:'')+'|'+https+'|'+hashes.join(',');let v=cspCache.get(k);if(v)return v;
  v=["default-src 'self'","script-src 'self' 'wasm-unsafe-eval'"+hashes.map(h=>" 'sha256-"+h+"'").join(''),"style-src 'self' 'unsafe-inline'","img-src 'self' data: blob:","font-src 'self' data:",
    "connect-src 'self'"+(ok?' '+(https?'wss://':'ws://')+host:''),"worker-src 'self' blob:","frame-src blob:","object-src 'self' blob:","media-src 'self' blob:","manifest-src 'self'","base-uri 'none'","form-action 'self'","frame-ancestors 'none'"].join('; ');
  if(cspCache.size>50)cspCache.clear();cspCache.set(k,v);return v;
}
function serveHtml(req,res){
  const h=loadHtml();if(!h){res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});return res.end('The editor page is missing from the server folder.')}
  const ae=String(req.headers['accept-encoding']||''),enc=/\bbr\b/.test(ae)?'br':/\bgzip\b/.test(ae)?'gzip':null,buf=enc==='br'?h.br:enc==='gzip'?h.gz:h.body;
  const etag=h.etag+(enc?'-'+enc:'')+'"',csp=cspFor(req,h.hashes);
  if(notModified(req,etag)){res.writeHead(304,{ETag:etag,'Cache-Control':'no-cache','Content-Security-Policy':csp,Vary:'Accept-Encoding'});return res.end()}
  const hd={'Content-Type':MIME['.html'],'Content-Length':buf.length,'Cache-Control':'no-cache',ETag:etag,Vary:'Accept-Encoding','Content-Security-Policy':csp};
  if(enc)hd['Content-Encoding']=enc;
  res.writeHead(200,hd);res.end(req.method==='HEAD'?undefined:buf);
}
// ---- compressed copies of big files: shipped as file.br next to the original, or made once on first use and kept in DATA_DIR/cache
const inflight=new Set();
function pickVariant(file,st,kind){
  const sib=file+'.'+kind;
  try{const s=fs.statSync(sib);if(s.isFile()&&s.mtimeMs+3000>=st.mtimeMs)return{file:sib,size:s.size}}catch{}
  const key=crypto.createHash('sha1').update(file+'|'+st.size+'|'+st.mtimeMs+'|'+kind).digest('hex'),out=path.join(CACHE,key+'.'+kind);
  try{const s=fs.statSync(out);return{file:out,size:s.size}}catch{}
  if(!inflight.has(key)&&inflight.size<3){
    inflight.add(key);
    (async()=>{try{
      const buf=await fs.promises.readFile(file),big=buf.length>4e6;
      const z=await new Promise((ok,no)=>{const cb=(e,r)=>e?no(e):ok(r);
        if(kind==='br')zlib.brotliCompress(buf,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:big?7:11,[zlib.constants.BROTLI_PARAM_SIZE_HINT]:buf.length}},cb);else zlib.gzip(buf,{level:big?6:9},cb)});
      await writeAtomic(out,z,0o644);
    }catch(e){logErr('compressing '+path.basename(file),e)}finally{inflight.delete(key)}})();
  }
  return null;
}
function sendStaticFile(req,res,file,cc){
  fs.stat(file,(e,st)=>{
    if(e||!st.isFile()){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Not found')}
    const ext=path.extname(file).toLowerCase(),type=MIME[ext]||'application/octet-stream',ae=String(req.headers['accept-encoding']||'');
    let enc=null,vf=file,size=st.size;
    if(COMPRESSIBLE.has(ext)&&st.size>=1024){
      for(const [want,kind] of [['br','br'],['gzip','gz']]){
        if(!new RegExp('\\b'+want+'\\b').test(ae))continue;
        const v=pickVariant(file,st,kind);if(v){enc=want;vf=v.file;size=v.size;break}
      }
    }
    const etag='W/"'+st.size.toString(36)+'-'+Math.floor(st.mtimeMs).toString(36)+(enc?'-'+enc:'')+'"';
    if(notModified(req,etag)){res.writeHead(304,{ETag:etag,'Cache-Control':cc,Vary:'Accept-Encoding'});return res.end()}
    const hd={'Content-Type':type,'Content-Length':size,'Cache-Control':cc,ETag:etag,Vary:'Accept-Encoding'};if(enc)hd['Content-Encoding']=enc;
    res.writeHead(200,hd);
    if(req.method==='HEAD')return res.end();
    pipeline(fs.createReadStream(vf),res,()=>{});
  });
}
// a user's own file (project uploads): streamed, with an ETag so unchanged files are not sent again
function streamPlain(req,res,file,type,cc){
  fs.stat(file,(e,st)=>{
    if(e||!st.isFile())return send(res,404,{error:'No such file'});
    const etag='W/"'+st.size.toString(36)+'-'+Math.floor(st.mtimeMs).toString(36)+'"';
    if(notModified(req,etag)){res.writeHead(304,{ETag:etag,'Cache-Control':cc});return res.end()}
    res.writeHead(200,{'Content-Type':type,'Content-Length':st.size,'Cache-Control':cc,ETag:etag});
    pipeline(fs.createReadStream(file),res,()=>{});
  });
}
// ---- Typst packages that are not bundled in pkg/: signed-in users trigger one download from the official registry, then everybody gets the kept copy
const PKG_REGISTRY=String(process.env.PACKAGE_REGISTRY_URL||'https://packages.typst.org/preview').replace(/\/+$/,'');
const PKGCACHE=path.join(DIR,'pkgcache'),PKG_MAX_FILE=60e6,PKG_MAX_TOTAL=500e6;
const PKG_RE=/^(?=.{1,64}-\d)[a-z0-9]+(?:[-_][a-z0-9]+)*-\d{1,5}\.\d{1,5}\.\d{1,5}\.tar\.gz$/;
const pkgBusy=new Map(),pkgGone=new Map();
try{fs.mkdirSync(PKGCACHE,{recursive:true,mode:0o700})}catch{}
async function pkgDownload(name){
  const r=await fetch(PKG_REGISTRY+'/'+name,{signal:AbortSignal.timeout(30000),headers:{'User-Agent':'aau-typst-editor'}});
  if(r.status===404||r.status===403||r.status===410){const e=new Error('no such package');e.gone=true;throw e}
  if(!r.ok)throw new Error('the registry answered '+r.status);
  if(+r.headers.get('content-length')>PKG_MAX_FILE)throw new Error('package too large');
  const chunks=[];let n=0;
  for await(const c of r.body){n+=c.length;if(n>PKG_MAX_FILE)throw new Error('package too large');chunks.push(c)}
  const buf=Buffer.concat(chunks);
  if(buf.length<20||buf[0]!==0x1f||buf[1]!==0x8b)throw new Error('not a package file');
  // keep the folder below its limit: the files written longest ago go first
  let files=[];try{files=fs.readdirSync(PKGCACHE).map(f=>{try{const st=fs.statSync(path.join(PKGCACHE,f));return{f,size:st.size,t:st.mtimeMs}}catch{return null}}).filter(Boolean)}catch{}
  let total=files.reduce((a,x)=>a+x.size,0)+buf.length;files.sort((a,b)=>a.t-b.t);
  while(total>PKG_MAX_TOTAL&&files.length){const x=files.shift();try{fs.rmSync(path.join(PKGCACHE,x.f),{force:true})}catch{}total-=x.size}
  await writeAtomic(path.join(PKGCACHE,name),buf,0o644);
}
async function servePkg(req,res,name){
  const nf=(code,msg)=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(msg)};
  if(name.length>110||!PKG_RE.test(name))return nf(404,'Not found');
  const cached=path.join(PKGCACHE,name);
  if(fs.existsSync(cached))return sendStaticFile(req,res,cached,'public, max-age=86400');
  if(!userOf(bearer(req)))return nf(401,'Sign in first');
  if(limited('pkg:'+clientIp(req),30,60000))return nf(429,'Too many requests');
  const gone=pkgGone.get(name);if(gone&&gone>Date.now())return nf(404,'No such package');
  let job=pkgBusy.get(name);
  if(!job){
    if(pkgBusy.size>=4)return nf(503,'Busy, try again in a moment');
    job=pkgDownload(name).finally(()=>pkgBusy.delete(name));pkgBusy.set(name,job);
  }
  try{await job}catch(e){
    if(pkgGone.size>500)pkgGone.clear();
    if(e&&e.gone){pkgGone.set(name,Date.now()+5*60000);return nf(404,'No such package')}
    logErr('package '+name,e);pkgGone.set(name,Date.now()+30000);return nf(502,'The package registry could not be reached');
  }
  return sendStaticFile(req,res,cached,'public, max-age=86400');
}
// only these places are ever served; nothing else in the server folder (data, settings, source) can be requested
// ---- calendar feed: every project can have one secret, read-only .ics address that Google Calendar, Apple Calendar or Outlook can subscribe to.
// The address contains a random token (192 bits); whoever has it can read titles and dates of the planned items, nothing else. It can be changed or switched off at any time.
const calIdx=new Map(),calCache=new Map();let calIdxAt=0;
const calReindex=()=>{calIdx.clear();for(const d of Object.values(db.docs))if(d.calToken)calIdx.set(d.calToken,d.id);calIdxAt=Date.now()};
function calSource(d){
  return withDoc(d,doc=>{
    const items=[];
    try{doc.getMap('wsItems').forEach((m,id)=>{try{const o=m&&typeof m.toJSON==='function'?m.toJSON():null;if(o&&typeof o==='object'){o.id=String(id);items.push(o)}}catch{}})}catch{}
    let cfg={};try{cfg=doc.getMap('wsCfg').toJSON()||{}}catch{}
    return{items,cfg};
  });
}
function serveCal(req,res,token){
  const text=(c,b,h)=>{res.writeHead(c,Object.assign({'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'},h||{}));res.end(req.method==='HEAD'?undefined:b)};
  if(probeBlocked(req))return text(429,'Too many requests');
  let id=calIdx.get(token),d=id&&db.docs[id];
  if(!d||d.calToken!==token){if(Date.now()-calIdxAt>30000){calReindex();id=calIdx.get(token);d=id&&db.docs[id]}}
  if(!d||d.calToken!==token){probeMiss(req);return text(404,'Not found')}
  if(limited('cal:'+token,720,3600e3))return text(429,'Too many requests',{'Retry-After':'600'});
  let hit=calCache.get(token);
  if(!hit||Date.now()-hit.at>60000){
    let body;
    try{
      const {items,cfg}=calSource(d),base=String(process.env.PUBLIC_URL||'').replace(/\/+$/,'');
      body=WSLIB.buildIcs({name:d.title||'Workspace',tz:cfg.tz||'UTC',items,cols:Array.isArray(cfg.cols)?cfg.cols:[],host:d.id+'.aau-typst-editor',link:base?base+'/':''});
    }catch(e){console.error('calendar feed:',e&&e.message);return text(500,'The calendar could not be built right now')}
    hit={at:Date.now(),body};calCache.set(token,hit);if(calCache.size>300)calCache.delete(calCache.keys().next().value);
  }
  res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="workspace.ics"','Cache-Control':'private, max-age=60','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'});
  res.end(req.method==='HEAD'?undefined:hit.body);
}
// ---- surveys: the questions live inside the project (so the team edits them together); the answers of respondents are kept here, one file per survey.
// A survey has a secret public address (/s/<token>) that anybody can open without an account. The token only allows answering; reading the answers needs the project's edit code.
let SVKEY=null;
try{const kf=path.join(SV,'.key');try{SVKEY=fs.readFileSync(kf)}catch{SVKEY=crypto.randomBytes(32);fs.writeFileSync(kf,SVKEY,{mode:0o600})}}catch(e){SVKEY=crypto.randomBytes(32)}
const svIdx=new Map(),svDefCache=new Map(),svCounts=new Map();let svIdxAt=0;
const SV_MAX_BYTES=50e6;
const svReindex=()=>{svIdx.clear();for(const d of Object.values(db.docs))for(const [sid,t] of Object.entries(d.svTokens||{}))svIdx.set(t,{id:d.id,sid});svIdxAt=Date.now()};
function svForget(d){
  for(const t of Object.values(d.svTokens||{}))svIdx.delete(t);
  for(const k of [...svCounts.keys()])if(k.startsWith(d.id+'/'))svCounts.delete(k);
  for(const k of [...svDefCache.keys()])if(k.startsWith(d.id+'/'))svDefCache.delete(k);
  fs.rm(path.join(SV,d.id),{recursive:true,force:true},()=>{});
}
const svFile=(pid,sid)=>path.join(SV,pid,sid+'.jsonl');
function svRead(pid,sid){
  let txt='';try{txt=fs.readFileSync(svFile(pid,sid),'utf8')}catch{return[]}
  const out=[];for(const ln of txt.split('\n')){if(!ln)continue;try{const r=JSON.parse(ln);if(r&&typeof r==='object'&&typeof r.id==='string'&&r.a&&typeof r.a==='object')out.push(r)}catch{}}
  return out;
}
function svState(pid,sid){
  const k=pid+'/'+sid;let s=svCounts.get(k);
  if(!s){const rs=svRead(pid,sid);let bytes=0;try{bytes=fs.statSync(svFile(pid,sid)).size}catch{}
    s={n:rs.length,bytes,users:new Set(rs.map(r=>r.u).filter(Boolean)),last:rs.length?rs[rs.length-1].t:0};svCounts.set(k,s);if(svCounts.size>2000)svCounts.delete(svCounts.keys().next().value)}
  return s;
}
function svAppend(pid,sid,rec){
  const s=svState(pid,sid),f=svFile(pid,sid),line=JSON.stringify(rec)+'\n';
  fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});fs.appendFileSync(f,line,{mode:0o600});
  s.n++;s.last=rec.t;s.bytes+=Buffer.byteLength(line);if(rec.u)s.users.add(rec.u);
}
function svRewrite(pid,sid,rs){
  const f=svFile(pid,sid);
  if(!rs.length){try{fs.rmSync(f,{force:true})}catch{}}
  else{const tmp=f+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,rs.map(r=>JSON.stringify(r)).join('\n')+'\n',{mode:0o600});fs.renameSync(tmp,f)}
  svCounts.delete(pid+'/'+sid);
}
const svExists=(d,sid)=>withDoc(d,doc=>{const m=doc.getMap('wsSv').get(sid);return !!(m&&typeof m.toJSON==='function')});
const svIds=d=>withDoc(d,doc=>[...doc.getMap('wsSv').keys()].filter(SVLIB.isId));
/* the survey as it is in the project right now: settings and clean questions (kept for a few seconds so a busy survey does not read the project file for every visitor) */
function svDefinition(d,sid){
  const key=d.id+'/'+sid,hit=svDefCache.get(key);
  if(hit&&Date.now()-hit.at<15000)return hit.v;
  let v=null;
  try{
    v=withDoc(d,doc=>{
      const m=doc.getMap('wsSv').get(sid);if(!m||typeof m.toJSON!=='function')return null;
      const recs=[];doc.getMap('wsQs').forEach((q,id)=>{try{const o=q.toJSON();o.id=String(id);if(o.sv===sid)recs.push(o)}catch{}});
      return{sv:SVLIB.cleanSv(m.toJSON(),sid),qs:SVLIB.questionsOf(sid,recs)};
    });
  }catch(e){logErr('reading survey',e)}
  svDefCache.set(key,{at:Date.now(),v});if(svDefCache.size>500)svDefCache.delete(svDefCache.keys().next().value);
  return v;
}
function svFind(req,token){
  if(probeBlocked(req))throw httpErr(429,'Too many requests. Try again in a few minutes.');
  let e=svIdx.get(token),d=e&&db.docs[e.id];
  if(!d||(d.svTokens||{})[e.sid]!==token){if(Date.now()-svIdxAt>30000){svReindex();e=svIdx.get(token);d=e&&db.docs[e.id]}}
  if(!d||!e||(d.svTokens||{})[e.sid]!==token){probeMiss(req);return null}
  return{d,sid:e.sid};
}
const svWho=(sid,email)=>crypto.createHmac('sha256',SVKEY).update(sid+':'+email).digest('base64url').slice(0,22);
const svPubQ=q=>{const o={id:q.id,type:q.type,title:q.title,desc:q.desc,req:q.req};
  for(const k of ['opts','other','shuffle','maxsel','lo','hi','lmin','lmax','nmin','nmax','int'])if(q[k]!==undefined&&q[k]!==null)o[k]=q[k];return o};
function svPublic(req,res,token,j){
  try{
    if(!/^[A-Za-z0-9_-]{16,64}$/.test(token))return send(res,404,{error:'This survey does not exist, or its link was switched off.'});
    const ip=clientIp(req);
    const ent=svFind(req,token);
    if(!ent)return send(res,404,{error:'This survey does not exist, or its link was switched off.'});
    const def=svDefinition(ent.d,ent.sid);
    if(!def)return send(res,404,{error:'This survey does not exist, or its link was switched off.'});
    const st=svState(ent.d.id,ent.sid);
    let os=SVLIB.openState(def.sv,st.n);if(os.open&&st.bytes>=SV_MAX_BYTES)os={open:false,why:'This survey cannot take more answers.'};
    const me=def.sv.login?userOf(bearer(req)):null;
    const who=me?svWho(ent.sid,me.email):null;
    if(req.method==='GET'){
      if(limited('svget:'+ip,3000,3600e3))return send(res,429,{error:'Too many requests. Try again in a little while.'});
      const sv=def.sv;
      return send(res,200,{title:sv.title,desc:sv.desc,thanks:sv.thanks,hue:sv.hue,again:sv.again&&!sv.once,once:sv.once,login:sv.login,signedIn:!!me,done:!!(who&&st.users.has(who)),
        open:os.open,why:os.why||'',questions:def.qs.map(svPubQ)});
    }
    // an answer
    if(limited('svpost:'+ip,300,3600e3)||limited('svtok:'+token,3000,3600e3))return send(res,429,{error:'Too many answers were sent just now. Try again in a little while.'});
    if(j.w)return send(res,200,{ok:true});                                   // hidden field that only a bot fills in: act as if it worked
    if(!os.open)return send(res,403,{error:os.why,closed:true});
    if(def.sv.login){
      if(!me)return send(res,401,{error:'Sign in with your AAU account to answer this survey.',login:true});
      if(st.users.has(who))return send(res,409,{error:'You have already answered this survey.',done:true});
    }
    const chk=SVLIB.checkAnswers(def.qs,j.a);
    if(!chk.ok)return send(res,400,{error:chk.error,qid:chk.qid});
    if(!Object.keys(chk.a).length)return send(res,400,{error:'Please answer at least one question.'});
    const rec={id:'r'+crypto.randomBytes(6).toString('base64url'),t:Date.now(),a:chk.a};if(who)rec.u=who;
    svAppend(ent.d.id,ent.sid,rec);
    return send(res,200,{ok:true});
  }catch(e){if(e&&e.http)return send(res,e.http,{error:e.message});logErr('survey',e);return send(res,500,{error:'Something went wrong. Try again in a moment.'})}
}
const SV_PAGE=Buffer.from('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="light dark"><title>Survey</title><link rel="stylesheet" href="/survey.css"></head><body><main id="app" aria-live="polite"><p class="load">Loading…</p></main><script src="/survey.js"></script></body></html>');
const SV_CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function serveSurveyPage(req,res){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':SV_PAGE.length,'Cache-Control':'no-cache','Content-Security-Policy':SV_CSP,'Referrer-Policy':'no-referrer'});
  res.end(req.method==='HEAD'?undefined:SV_PAGE);
}
// the documentation pages: docs.js renders FEATURES.md, GUIDE.md and DEPLOY.md in the browser, so they always match the files here
const HELP_PAGE=Buffer.from('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="light dark"><title>Docs · AAU Typst Editor</title><link rel="icon" href="/favicon.ico"><link rel="stylesheet" href="/docs.css"></head><body><div id="app"></div><script src="/docs.js"></script></body></html>');
function serveHelpPage(req,res){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':HELP_PAGE.length,'Cache-Control':'no-cache','Content-Security-Policy':SV_CSP,'Referrer-Policy':'no-referrer'});
  res.end(req.method==='HEAD'?undefined:HELP_PAGE);
}
/* for people who can edit the project: the survey list with links and counts, answers, and switching links on and off */

/* ---------- survey data inside reports: the survey lives in a home/team workspace, the data file is written into a project ---------- */
const svAccessibleWs=me=>Object.values(db.docs).filter(w=>w.ws&&(w.team?!!(db.teams[w.team]&&(db.teams[w.team].members||[]).includes(me.email)):w.owner===me.email));
function svYSet(t,next){                      // replace the text of a Y.Text with the smallest edit (so other people's cursors stay put)
  const cur=t.toString();if(cur===next)return false;
  const hi=c=>c>=0xd800&&c<=0xdbff,lo=c=>c>=0xdc00&&c<=0xdfff,m=Math.min(cur.length,next.length);
  let a=0;while(a<m&&cur.charCodeAt(a)===next.charCodeAt(a))a++;
  if(a>0&&hi(cur.charCodeAt(a-1)))a--;
  let b=0;while(b<m-a&&cur.charCodeAt(cur.length-1-b)===next.charCodeAt(next.length-1-b))b++;
  if(b>0&&lo(cur.charCodeAt(cur.length-b)))b--;
  if(cur.length-a-b>0)t.delete(a,cur.length-a-b);
  if(next.length-a-b>0)t.insert(a,next.slice(a,next.length-b));
  return true;
}
const svClock=(ms,tz)=>{const d=new Date(ms-(Number.isFinite(tz)?tz:0)*60000);return d.toISOString().replace('T',' ').slice(0,16)};
function svDataText(w,sid,tz){
  svDefCache.delete(w.id+'/'+sid);
  const def=svDefinition(w,sid);if(!def)return null;
  const rs=svRead(w.id,sid),now=Date.now(),clock=ms=>svClock(ms,tz);
  const sv=def.sv;
  return{text:SVLIB.typstFile(sv,def.qs,rs,{at:now,when:clock(now),raw:sv.raw,fmtTime:clock}),n:rs.length,sv};
}
const svTzOf=j=>{const v=Number(j&&j.tz);return Number.isFinite(v)&&Math.abs(v)<=900?Math.round(v):0};
/* the survey data files of a project: [{file,id,n,at}] */
function svScan(target){
  return withDoc(target,doc=>{
    const out=[];doc.getMap('files').forEach((t,n)=>{if(!/\.typ$/i.test(n))return;let h=null;try{h=SVLIB.readHeader(t.toString())}catch{}if(h)out.push({file:n,id:h.id,n:h.n,at:h.at})});
    return out;
  });
}
function svOwnerOf(me,sid){for(const w of svAccessibleWs(me))if(svExists(w,sid))return w;return null}
/* writes (or creates) the data file of one survey in a project */
function svWriteInto(target,w,sid,tz,mayCreate){
  const gen=svDataText(w,sid,tz);if(!gen)throw httpErr(404,'That survey no longer exists');
  const r=room(target),doc=r.doc,files=doc.getMap('files');
  let name=null;
  files.forEach((t,n)=>{if(name||!/\.typ$/i.test(n))return;try{const h=SVLIB.readHeader(t.toString());if(h&&h.id===sid)name=n}catch{}});
  let created=false,changed=false;
  doc.transact(()=>{
    if(!name){
      if(!mayCreate)return;
      const base=SVLIB.dataFileName(gen.sv);name=base;let i=2;const assets=doc.getMap('assets');
      while(files.has(name)||assets.has(name))name=base.replace(/\.typ$/,'-'+(i++)+'.typ');
      files.set(name,new Y.Text(gen.text));created=true;changed=true;
    }else changed=svYSet(files.get(name),gen.text);
  },'svpush');
  if(changed){r.dirty=true;target.updated=Date.now();save()}
  return{file:name,n:gen.n,created,changed,title:gen.sv.title};
}
function svLinkAdd(w,sid,target){w.svLinks=w.svLinks||{};const a=w.svLinks[sid]=w.svLinks[sid]||[];if(!a.includes(target.id)){a.push(target.id);if(a.length>40)a.shift();save()}}
/* the projects that contain this survey's data file, checked against the projects themselves */
function svLinksOf(w,sid,me){
  const out=[],keep=[];
  for(const id of (w.svLinks&&w.svLinks[sid])||[]){
    const t=db.docs[id];if(!t||t.ws)continue;
    if(!(t.owner===me.email||(t.team&&db.teams[t.team]&&(db.teams[t.team].members||[]).includes(me.email))))continue;
    let h=null;try{h=svScan(t).find(x=>x.id===sid)}catch{}
    if(!h)continue;keep.push(id);out.push({id:t.id,code:t.editCode,title:t.title,file:h.file,n:h.n,at:h.at});
  }
  if(w.svLinks&&JSON.stringify(keep)!==JSON.stringify(w.svLinks[sid]||[])){if(keep.length)w.svLinks[sid]=keep;else delete w.svLinks[sid];save()}
  return out;
}
function svSyncRoute(req,res,parts,j,me){
  const m=req.method,[t,edit]=findDoc(parts[3],req,me);
  if(!t||t.ws)return send(res,404,{error:'Project not found'});
  if(m==='GET'){
    const items=[];
    for(const h of svScan(t)){
      const w=svOwnerOf(me,h.id);
      if(!w){items.push({file:h.file,sid:h.id,had:h.n,at:h.at,found:false});continue}
      const def=svDefinition(w,h.id);
      items.push({file:h.file,sid:h.id,had:h.n,at:h.at,found:true,title:def?def.sv.title:'',now:svState(w.id,h.id).n,where:w.team?(db.teams[w.team]||{}).name||'Team':'Your workspace'});
    }
    return send(res,200,{items});
  }
  if(m!=='POST')return send(res,405,{error:'Method not allowed'});
  if(!edit)return send(res,403,{error:'You need edit access to the project'});
  if(limited('svsync:'+me.email,600,3600e3))return send(res,429,{error:'Too many reloads. Try again in a little while.'});
  const only=j.sid?String(j.sid):'',tz=svTzOf(j),out=[];
  for(const h of svScan(t)){
    if(only&&h.id!==only)continue;
    const w=svOwnerOf(me,h.id);
    if(!w){out.push({file:h.file,sid:h.id,ok:false,why:'This survey is in a workspace you cannot open'});continue}
    try{const r=svWriteInto(t,w,h.id,tz,false);svLinkAdd(w,h.id,t);out.push({file:r.file,sid:h.id,ok:true,n:r.n,changed:r.changed,title:r.title})}
    catch(e){out.push({file:h.file,sid:h.id,ok:false,why:e.message||'Failed'})}
  }
  return send(res,200,{results:out});
}
function svEditor(req,res,parts,j,me){
  const m=req.method,[d,edit]=findDoc(parts[3],req,me);
  if(!d)return send(res,404,{error:'Project not found'});
  if(!edit)return send(res,403,{error:'Only people who can edit the project can manage its surveys'});
  const base=String(process.env.PUBLIC_URL||'').replace(/\/+$/,'');
  const info=sid=>{const t=(d.svTokens||{})[sid],s=svState(d.id,sid);return{on:!!t,path:t?'/s/'+t:null,n:s.n,last:s.last}};
  const sid=parts[4]?String(parts[4]):'';
  if(sid&&!SVLIB.isId(sid))return send(res,400,{error:'Unknown survey'});
  if(m==='GET'&&!sid){
    const out={};for(const id of svIds(d))out[id]=info(id);
    return send(res,200,{base,surveys:out});
  }
  if(m==='GET'){
    return send(res,200,{base,info:info(sid),links:svLinksOf(d,sid,me),responses:svRead(d.id,sid).map(r=>({id:r.id,t:r.t,a:r.a}))});
  }
  if(m!=='POST')return send(res,405,{error:'Method not allowed'});
  if(limited('svmk:'+me.email,300,3600e3))return send(res,429,{error:'Too many changes. Try again later.'});
  const a=String(j.action||''),id=String(j.sid||'');
  if(!SVLIB.isId(id))return send(res,400,{error:'Unknown survey'});
  if(a==='enable'||a==='regen'){
    if(!svExists(d,id))return send(res,404,{error:'That survey is not in this project'});
    d.svTokens=d.svTokens||{};
    if(!d.svTokens[id]&&Object.keys(d.svTokens).length>=SVLIB.LIM.perProject)return send(res,400,{error:'A project can have at most '+SVLIB.LIM.perProject+' public survey links.'});
    if(d.svTokens[id]&&a==='regen'){svIdx.delete(d.svTokens[id]);delete d.svTokens[id]}
    if(!d.svTokens[id]){d.svTokens[id]=crypto.randomBytes(18).toString('base64url');svIdx.set(d.svTokens[id],{id:d.id,sid:id})}
    save();return send(res,200,{base,info:info(id)});
  }
  if(a==='off'){
    if(d.svTokens&&d.svTokens[id]){svIdx.delete(d.svTokens[id]);delete d.svTokens[id];if(!Object.keys(d.svTokens).length)delete d.svTokens;save()}
    return send(res,200,{base,info:info(id)});
  }
  if(a==='push'){
    const [t,te]=findDoc(String(j.project||''),req,me);
    if(!t||t.ws)return send(res,404,{error:'Project not found'});
    if(!te)return send(res,403,{error:'You need edit access to that project'});
    if(!svExists(d,id))return send(res,404,{error:'That survey no longer exists'});
    if(!(t.owner===me.email||(t.team&&db.teams[t.team]&&(db.teams[t.team].members||[]).includes(me.email))))return send(res,403,{error:'You can only add survey data to your own projects and your teams\' projects'});
    const r=svWriteInto(t,d,id,svTzOf(j),true);svLinkAdd(d,id,t);
    return send(res,200,{base,info:info(id),result:Object.assign({project:t.title,code:t.editCode},r),links:svLinksOf(d,id,me)});
  }
  if(a==='reloadall'){
    const out=[];
    for(const l of svLinksOf(d,id,me)){const t=db.docs[l.id];try{const r=svWriteInto(t,d,id,svTzOf(j),false);out.push({project:t.title,file:r.file,n:r.n,changed:r.changed,ok:true})}catch(e){out.push({project:t.title,ok:false,why:e.message})}}
    return send(res,200,{base,info:info(id),results:out,links:svLinksOf(d,id,me)});
  }
  if(a==='delete'){
    const rid=String(j.rid||'');const rs=svRead(d.id,id),keep=rs.filter(r=>r.id!==rid);
    if(keep.length!==rs.length)svRewrite(d.id,id,keep);
    return send(res,200,{base,info:info(id)});
  }
  if(a==='clear'){svRewrite(d.id,id,[]);return send(res,200,{base,info:info(id)})}
  if(a==='drop'){                          // the survey itself was deleted in the project: its link and answers go too
    if(d.svTokens&&d.svTokens[id]){svIdx.delete(d.svTokens[id]);delete d.svTokens[id];if(!Object.keys(d.svTokens).length)delete d.svTokens;save()}
    svRewrite(d.id,id,[]);svDefCache.delete(d.id+'/'+id);if(d.svLinks&&d.svLinks[id]){delete d.svLinks[id];save()}
    return send(res,200,{ok:true});
  }
  return send(res,400,{error:'Unknown action'});
}
function serveStatic(req,res,p,u){
  if(p==='/healthz'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(req.method==='HEAD'?undefined:'{"ok":true}')}
  if(p==='/robots.txt'){res.writeHead(200,{'Content-Type':MIME['.txt'],'Cache-Control':'public, max-age=86400'});return res.end(req.method==='HEAD'?undefined:'User-agent: *\nDisallow: /\n')}
  if(p==='/'||p==='/index.html'||/^\/aau-typst-editor(-v\d+)?\.html$/.test(p))return serveHtml(req,res);
  let m,file,cc;
  if((m=/^\/cal\/([A-Za-z0-9_-]{20,64})\.ics$/.exec(p)))return serveCal(req,res,m[1]);
  if((m=/^\/s\/([A-Za-z0-9_-]{16,64})$/.exec(p)))return serveSurveyPage(req,res);
  if(p==='/docs'||p==='/docs/'||p==='/docs/guide'||p==='/docs/hosting')return serveHelpPage(req,res);
  if(p==='/survey.js'||p==='/survey.css'||p==='/docs.js'||p==='/docs.css'){file=path.join(__dirname,p.slice(1));cc='no-cache'}
  else if(p==='/docs/features.md'||p==='/docs/guide.md'||p==='/docs/hosting.md'){file=path.join(__dirname,{'/docs/features.md':'FEATURES.md','/docs/guide.md':'GUIDE.md','/docs/hosting.md':'DEPLOY.md'}[p]);cc='no-cache'}
  else if(p==='/spell-worker.js'){file=path.join(__dirname,'spell-worker.js');cc='no-cache'}
  else if((m=/^\/dict\/([a-z]{2}(?:-[a-z]{2})?\.(?:aff|dic))$/.exec(p))){file=path.join(__dirname,'dict',m[1]);cc='public, max-age=604800'}
  else if(p==='/collab.js'||p==='/typst-all-in-one.js'){file=path.join(__dirname,p.slice(1));const v=u.searchParams.get('v');cc=v&&v===fileVer(file)?IMMUTABLE:'no-cache'}
  else if((m=/^\/typst\/([\w.-]+\.wasm)$/.exec(p))){file=path.join(__dirname,'typst',m[1]);cc=IMMUTABLE}
  else if((m=/^\/fonts\/typst\/([\w.-]+\.(?:ttf|otf))$/.exec(p))){file=path.join(__dirname,'fonts','typst',m[1]);cc=IMMUTABLE}
  else if((m=/^\/fonts\/([\w.-]+\.(?:ttf|otf))$/.exec(p))){file=path.join(__dirname,'fonts',m[1]);cc='public, max-age=604800'}
  else if((m=/^\/pkg\/([\w.+-]+\.tar\.gz)$/.exec(p))){file=path.join(__dirname,'pkg',m[1]);cc='public, max-age=86400';if(!fs.existsSync(file))return servePkg(req,res,m[1])}
  else if((m=/^\/icons\/([\w.-]+\.(?:png|ico|svg))$/.exec(p))){file=path.join(__dirname,'icons',m[1]);cc='public, max-age=604800'}
  else if(p==='/favicon.ico'){file=path.join(__dirname,'icons','favicon.ico');cc='public, max-age=604800'}
  else{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Not found')}
  return sendStaticFile(req,res,file,cc);
}
// ---- request bodies: each kind of request has its own size limit
const BODY_LIMIT={import:60e6,asset:12e6,avatar:4e5,teamavatar:4e5,thumb:5e5,s:64e3,sv:2e5};
let importsActive=0;
function readBody(req,res,limit){
  return new Promise(resolve=>{
    const refuse=()=>{if(!res.headersSent){res.setHeader('Connection','close');send(res,413,{error:'That is too large to upload.'});res.once('finish',()=>req.destroy())}resolve(null)};
    const cl=+req.headers['content-length'];if(cl>limit)return refuse();
    const chunks=[];let size=0,done=false;
    req.on('data',c=>{if(done)return;size+=c.length;if(size>limit){done=true;chunks.length=0;refuse();return}chunks.push(c)});
    req.on('end',()=>{if(!done){done=true;resolve(Buffer.concat(chunks))}});
    req.on('error',()=>{if(!done){done=true;resolve(null)}});
    req.on('close',()=>{if(!done){done=true;resolve(null)}});
  });
}
const server=http.createServer((req,res)=>{
  for(const k in SEC)res.setHeader(k,SEC[k]);
  if(isHttps(req))res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  req.on('error',()=>{});res.on('error',()=>{});
  let u;try{u=new URL(req.url,'http://x')}catch{res.writeHead(400,{Connection:'close'});return res.end('Bad request')}
  const p=u.pathname;
  if(!p.startsWith('/api/')){
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'});return res.end()}
    return serveStatic(req,res,p,u);
  }
  if(!['GET','POST','PUT','DELETE'].includes(req.method)){res.writeHead(405,{Allow:'GET, POST, PUT, DELETE'});return res.end()}
  const limit=BODY_LIMIT[p.split('/')[2]]||1e6;
  const big=p==='/api/import';
  if(big){
    if(!userOf(bearer(req))){res.setHeader('Connection','close');return send(res,401,{error:'Not logged in'})}
    if(importsActive>=2){res.setHeader('Connection','close');return send(res,503,{error:'The server is busy importing other projects. Try again in a moment.'})}
    importsActive++;
  }
  readBody(req,res,req.method==='GET'||req.method==='DELETE'?1e5:limit).then(raw=>{
    if(raw===null)return;
    return route(req,res,p,raw);
  }).finally(()=>{if(big)importsActive--}).catch(e=>{
    if(res.headersSent||res.destroyed){try{res.end()}catch{}return}
    if(e&&e.http)return send(res,e.http,{error:e.message});
    logErr(req.method+' '+p.replace(/\/[A-Z0-9]{8}(?=\/|$)/g,'/<code>'),e);send(res,500,{error:'Server error'});
  });
});
server.headersTimeout=70000;server.requestTimeout=120000;server.keepAliveTimeout=65000;server.maxConnections=3000;
server.on('clientError',(e,sock)=>{try{if(sock.writable)sock.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');else sock.destroy()}catch{}});
async function route(req,res,p,raw){
  const parts=p.split('/'),kind=parts[2],key=parts[3],m=req.method;
  const isAsset=kind==='asset';
  const rawBody=isAsset||kind==='import'||kind==='thumb'||kind==='avatar'||kind==='teamavatar';
  let j={};if(!rawBody&&raw.length){try{j=JSON.parse(raw.toString())}catch{return send(res,400,{error:'Bad JSON'})}if(!j||typeof j!=='object'||Array.isArray(j))j={}}
  if(kind==='github'&&key==='callback'&&m==='GET')return ghCallback(req,res);
  if(kind==='s'&&key&&(m==='GET'||m==='POST'))return svPublic(req,res,key,j);
  if((kind==='register'||kind==='reset'||kind==='verify')&&m==='POST'&&limited('auth:'+kind+':'+clientIp(req),kind==='verify'?150:kind==='register'?60:30,36e5))return send(res,429,{error:'Too many tries from this network. Try again in an hour.'});
  if(kind==='register'&&m==='POST'){
    const email=String(j.email||'').trim().toLowerCase().slice(0,120),name=String(j.name||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,40),pw=cleanPw(j.password);
    if(!okDomain(email)) return send(res,400,{error:DOMAIN?`Use your @${DOMAIN} school email`:'Invalid email'});
    if(!okFormat(email)) return send(res,400,{error:'Use your public-facing student mail, in the format name + year, for example name26@student.aau.dk'});
    if(!name) return send(res,400,{error:'Name required'});
    if(pw.length<8) return send(res,400,{error:'Password must be at least 8 characters'});
    if(db.users[email]) return send(res,400,{error:'Account already exists'});
    if(Object.keys(db.users).length>=5000)return send(res,400,{error:'This server is full'});
    const cred=await newCred(pw);
    if(!MAILCFG){if(db.users[email])return send(res,400,{error:'Account already exists'});db.users[email]={email,name,...cred};usersChanged();return send(res,200,{token:session(email),email,name})}
    if(pendingReg.size>=2000)return send(res,429,{error:'Many sign-ups are waiting right now. Try again in a few minutes.'});
    const prev=pendingReg.get(email);
    if(prev&&Date.now()-prev.sent<60000)return send(res,429,{error:'A code was just sent. Wait a minute before asking for a new one.'});
    // one ceiling for all codes the server sends: protects the email account's daily quota (and its reputation) from being used up
    if(limited('mail:all',MAIL_CAP,36e5))return send(res,429,{error:'A lot of codes were sent in the last hour. Please try again a little later.'});
    const c=String(crypto.randomInt(0,1000000)).padStart(6,'0');
    try{await sendCode(email,name,c)}catch(e){console.error('Mail error:',e.message);return send(res,500,{error:'Could not send the email. Tell the server owner to check the email settings.'})}
    pendingReg.set(email,{name,...cred,code:c,sent:Date.now(),exp:Date.now()+600000,tries:0});
    return send(res,200,{verify:true,email});
  }
  if(kind==='reset'&&m==='POST'){
    const email=String(j.email||'').trim().toLowerCase();
    if(!MAILCFG)return send(res,400,{error:'Password reset by email is not set up on this server. Ask the server admin to reset your password.'});
    if(key==='confirm'){
      const p=pendingReset.get(email);
      if(!p||Date.now()>p.exp){pendingReset.delete(email);return send(res,400,{error:'The code has expired. Ask for a new one.'})}
      if(++p.tries>5){pendingReset.delete(email);return send(res,429,{error:'Too many wrong codes. Ask for a new one.'})}
      if(!sameCode(String(j.code||'').replace(/\s/g,''),p.code))return send(res,400,{error:'That code is not right ('+(6-p.tries)+' tries left)'});
      const pw=cleanPw(j.password);if(pw.length<8)return send(res,400,{error:'Password must be at least 8 characters'});
      const u=db.users[email];if(!u)return send(res,400,{error:'Account not found'});
      pendingReset.delete(email);await setPw(u,pw);
      killSessions(email);save();
      return send(res,200,{token:session(email),email,name:u.name});
    }
    // always answer the same way so the form does not reveal which emails have accounts
    const u=db.users[email],prev=pendingReset.get(email);
    if(u&&!(prev&&Date.now()-prev.sent<60000)&&pendingReset.size<2000&&!limited('mail:all',MAIL_CAP,36e5)){
      const c=String(crypto.randomInt(0,1000000)).padStart(6,'0');
      try{await sendCode(email,u.name,c);pendingReset.set(email,{code:c,sent:Date.now(),exp:Date.now()+600000,tries:0})}catch(e){console.error('Mail error:',e.message)}
    }
    return send(res,200,{sent:true});
  }
  if(kind==='verify'&&m==='POST'){
    const email=String(j.email||'').trim().toLowerCase(),p=pendingReg.get(email);
    if(!p||Date.now()>p.exp){pendingReg.delete(email);return send(res,400,{error:'The code has expired. Go back and create the account again.'})}
    if(++p.tries>5){pendingReg.delete(email);return send(res,429,{error:'Too many wrong codes. Create the account again to get a new one.'})}
    if(!sameCode(String(j.code||'').replace(/\s/g,''),p.code))return send(res,400,{error:'That code is not right ('+(6-p.tries)+' tries left)'});
    pendingReg.delete(email);if(db.users[email])return send(res,400,{error:'Account already exists'});
    db.users[email]={email,name:p.name,salt:p.salt,hash:p.hash,kv:p.kv};usersChanged();return send(res,200,{token:session(email),email,name:p.name});
  }
  if(kind==='login'&&m==='POST'){
    const ip=clientIp(req),email=String(j.email||'').trim().toLowerCase().slice(0,120),fk='lf:'+email+'|'+ip;
    if(limited('lip:'+ip,600,600000)||count('lipf:'+ip)>=120||count(fk)>=8||count('lfe:'+email)>=80)return send(res,429,{error:'Too many attempts. Wait a few minutes and try again.'});
    const u=db.users[email];
    let good=false;try{good=await checkPw(u,cleanPw(j.password))}catch(e){return send(res,e.http||500,{error:e.http?e.message:'Server error'})}
    if(!good){bump(fk,900000);bump('lfe:'+email,3600000);bump('lipf:'+ip,600000);return send(res,401,{error:'Wrong email or password'})}
    if(u.kv!==2){try{await setPw(u,cleanPw(j.password));save()}catch{}}
    buckets.delete(fk);return send(res,200,{token:session(email),email,name:u.name});
  }
  const me=userOf(bearer(req)); if(!me) return send(res,401,{error:'Not logged in'});
  if(kind==='logout'&&m==='POST'){delete db.sessions[sha(bearer(req))];save();return send(res,200,{ok:true})}
  if(kind==='github')return ghRoute(req,res,parts,me);
  if(kind==='me'){
    if(m==='PUT'&&j.name){me.name=clean1(j.name,40)||me.name;save()}
    if(m==='PUT'&&typeof j.noPoke==='boolean'){if(j.noPoke)me.noPoke=1;else delete me.noPoke;save()}
    return send(res,200,{noPoke:!!me.noPoke,email:me.email,name:me.name,admin:isAdmin(me),unread:(me.notes||[]).filter(n=>!n.read).length,hasGithub:!!(me.gh&&typeof me.gh==='object'),...pubUser(me)});
  }
  if(kind==='avatar'){
    if(m==='GET'){
      const u=/^[0-9a-f]{16}$/.test(String(key))?userByAh(String(key)):null;
      if(!u||!u.avatar)return send(res,404,{error:'No picture'});
      return sendImage(req,res,path.join(AV,ahash(u.email)),req.url.includes('v=')?IMG_LONG:IMG_SHORT);
    }
    if(m==='POST'){
      if(limited('av:'+me.email,30,3600e3))return send(res,429,{error:'Too many changes. Try again later.'});
      if(raw.length<100||raw.length>300000||!imgKind(raw))return send(res,400,{error:'The picture must be a PNG or JPEG under 300 KB'});
      await writeAtomic(path.join(AV,ahash(me.email)),raw);me.avatar=Date.now();save();return send(res,200,pubUser(me));
    }
    if(m==='DELETE'){fs.rmSync(path.join(AV,ahash(me.email)),{force:true});delete me.avatar;save();return send(res,200,pubUser(me))}
  }
  if(kind==='teamavatar'){
    const tc=String(key||'').toUpperCase(),t=/^[A-Z0-9]{4,12}$/.test(tc)?db.teams[tc]:null;if(!t)return send(res,404,{error:'Team not found'});
    const f=path.join(AV,'team-'+tc);
    if(m==='GET'){
      if(!t.avatar)return send(res,404,{error:'No picture'});
      return sendImage(req,res,f,req.url.includes('v=')?IMG_LONG:IMG_SHORT);
    }
    if(t.owner!==me.email)return send(res,403,{error:'Only the team owner can change the picture'});
    if(m==='POST'){
      if(limited('av:'+me.email,30,3600e3))return send(res,429,{error:'Too many changes. Try again later.'});
      if(raw.length<100||raw.length>300000||!imgKind(raw))return send(res,400,{error:'The picture must be a PNG or JPEG under 300 KB'});
      await writeAtomic(f,raw);t.avatar=Date.now();save();return send(res,200,{av:t.avatar});
    }
    if(m==='DELETE'){fs.rmSync(f,{force:true});delete t.avatar;save();return send(res,200,{av:0})}
  }
  if(kind==='comments'){
    const [d,edit,role]=findDoc(key,req,me);if(!d)return send(res,404,{error:'Project not found'});
    if(role==='view')return send(res,403,{error:'Comments are not available with the view-only code'});
    d.comments=d.comments||[];
    const out=c=>{const u=db.users[c.by]||{email:c.by};const w=x=>{const v=db.users[x.by]||{email:x.by};return{id:x.id,by:x.by,name:v.name||x.by,...pubUser(v),time:x.time,text:x.text,mine:x.by===me.email,canDelete:x.by===me.email||edit}};
      return{id:c.id,by:c.by,name:u.name||c.by,...pubUser(u),time:c.time,file:c.file,from:c.from,to:c.to,quote:c.quote,text:c.text,resolved:!!c.resolved,mine:c.by===me.email,canDelete:c.by===me.email||edit,canResolve:c.by===me.email||edit,
        replies:(c.replies||[]).map(w)}};
    const clean=(v,n)=>String(v==null?'':v).trim().slice(0,n);
    const cid=parts[4],act=parts[5];
    if(!cid&&m==='GET')return send(res,200,d.comments.map(out));
    if(!cid&&m==='POST'){
      const text=clean(j.text,2000),file=clean(j.file,120),from=clean(j.from,300),to=clean(j.to,300);
      if(!text)return send(res,400,{error:'Write a comment first'});if(!file||!from||!to)return send(res,400,{error:'Select some text to comment on'});
      const c={id:code(10),by:me.email,time:Date.now(),file,from,to,quote:clean(j.quote,300),text,resolved:false,replies:[]};
      d.comments.push(c);if(d.comments.length>2000)d.comments.shift();notify(d.owner,me.email!==d.owner&&!present(d.owner,d)?{kind:'comment',title:me.name+' commented on '+d.title,text:text.slice(0,120),doc:d.editCode}:null)||0;save();notifyComments(d);return send(res,200,out(c));
    }
    const c=d.comments.find(x=>x.id===cid);if(!c)return send(res,404,{error:'Comment not found'});
    if(m==='POST'&&act==='reply'){
      const text=clean(j.text,2000);if(!text)return send(res,400,{error:'Write a reply first'});
      c.replies=c.replies||[];c.replies.push({id:code(10),by:me.email,time:Date.now(),text});new Set([c.by,d.owner,...c.replies.map(r=>r.by)]).forEach(e=>{if(e!==me.email&&!present(e,d))notify(e,{kind:'reply',title:me.name+' replied in '+d.title,text:text.slice(0,120),doc:d.editCode})});save();notifyComments(d);return send(res,200,out(c));
    }
    if(m==='PUT'){
      if(typeof j.resolved==='boolean'){if(!(edit||c.by===me.email))return send(res,403,{error:'Only the author or an editor can resolve this'});c.resolved=j.resolved}
      if(typeof j.text==='string'){if(c.by!==me.email)return send(res,403,{error:'You can only edit your own comments'});const t=clean(j.text,2000);if(!t)return send(res,400,{error:'The comment cannot be empty'});c.text=t}
      save();notifyComments(d);return send(res,200,out(c));
    }
    if(m==='DELETE'){
      const rid=new URL(req.url,'http://x').searchParams.get('reply');
      if(rid){const r=(c.replies||[]).find(x=>x.id===rid);if(!r)return send(res,404,{error:'Reply not found'});if(!(edit||r.by===me.email))return send(res,403,{error:'Not allowed'});c.replies=c.replies.filter(x=>x!==r)}
      else{if(!(edit||c.by===me.email))return send(res,403,{error:'Not allowed'});d.comments=d.comments.filter(x=>x!==c)}
      save();notifyComments(d);return send(res,200,{ok:true});
    }
  }
  if(kind==='mine') return send(res,200,Object.values(db.docs).filter(d=>d.owner===me.email&&!d.ws).sort((a,b)=>b.updated-a.updated).map(d=>({id:d.id,title:d.title,code:d.editCode})));
  if(kind==='git')return gitRoute(req,res,parts,j,me);
  if(kind==='templates'&&m==='GET')return send(res,200,listTemplates());
  if(kind==='activity'){
    if(m==='POST'){me.seen=Date.now();actCache.delete(me.email);save();return send(res,200,{ok:true})}
    return send(res,200,activityFor(me));
  }

  // ---- poke: a friendly nudge between people who share a team
  if(kind==='poke'&&m==='POST'){
    let to=String(j.to||'').trim().toLowerCase();if(!to&&j.ah)to=Object.keys(db.users).find(e=>ahash(e)===String(j.ah))||'';
    const u=db.users[to];
    if(!u||to===me.email)return send(res,400,{error:'Pick somebody else to poke'});
    if(!Object.values(db.teams).some(t=>(t.members||[]).includes(me.email)&&(t.members||[]).includes(to)))return send(res,403,{error:'You can poke people you share a team with'});
    if(limited('poke:'+me.email,30,3600e3))return send(res,429,{error:'That is a lot of pokes. Try again later.'});
    if(limited('pokep:'+me.email+'>'+to,1,6e5))return send(res,429,{error:'You poked them a moment ago. Give them a few minutes.'});
    if(!u.noPoke){
      u.notes=u.notes||[];
      const old=u.notes.find(n=>n.kind==='poke'&&n.from===me.email&&!n.read);
      if(old){old.n=(old.n||1)+1;old.time=Date.now();old.title=me.name+' poked you ('+old.n+' times)'}
      else notify(to,{kind:'poke',from:me.email,title:me.name+' poked you',text:'Poke them back?'});
      save();
    }
    return send(res,200,{ok:true,name:u.name});
  }
  // ---- Wrapped: your half year (January-June or July-December) in numbers
  const halfNow=()=>{const d=dayOf(Date.now());return d.slice(0,4)+'H'+(+d.slice(5,7)<=6?1:2)};
  const halfInfo=id=>{const x=/^(\d{4})H([12])$/.exec(id);if(!x)return null;const y=x[1],h=x[2];return{id,start:y+(h==='1'?'-01-01':'-07-01'),end:y+(h==='1'?'-06-30':'-12-31'),label:(h==='1'?'January-June ':'July-December ')+y}};
  if(kind==='wrapped'&&m==='GET'){
    const cur=halfNow(),info=halfInfo(String(key||cur));if(!info)return send(res,400,{error:'Unknown period'});
    const per=(email)=>{ // everything one person did in the period
      const a=db.act[email]||{},out={docs:{},days:{},chars:0,mins:0};
      for(const [id,dd] of Object.entries(a))for(const [day,v] of Object.entries(dd)){
        if(day<info.start||day>info.end)continue;
        const p=out.docs[id]||(out.docs[id]={c:0,m:0});p.c+=v[0];p.m+=v[1];
        const q=out.days[day]||(out.days[day]=[0,0]);q[0]+=v[0];q[1]+=v[1];out.chars+=v[0];out.mins+=v[1];
      }
      return out;
    };
    const mine=per(me.email),everyone=Object.keys(db.act).filter(e=>db.users[e]).map(e=>[e,per(e)]).filter(([,p])=>p.chars>0);
    // packages: how many of the projects you worked on use it; the ranking is among everybody who used it
    const pkScore=p=>{const o={};for(const [id,v] of Object.entries(p.docs)){for(const n of ((db.docs[id]||{}).pk||[])){const x=o[n]||(o[n]={docs:0,c:0});x.docs++;x.c+=v.c}}return o};
    const mineP=pkScore(mine),all={};
    for(const [e,p] of everyone){for(const [n,x] of Object.entries(pkScore(p)))(all[n]||(all[n]=[])).push(x.docs*1e9+x.c)}
    const packages=Object.entries(mineP).map(([name,x])=>{const sc=x.docs*1e9+x.c,list=all[name]||[sc];return{name,docs:x.docs,rank:1+list.filter(v=>v>sc).length,of:list.length}})
      .sort((a,b)=>a.rank-b.rank||b.docs-a.docs||a.name.localeCompare(b.name)).slice(0,5);
    const projects=Object.entries(mine.docs).map(([id,v])=>({title:(db.docs[id]||{}).title||'A deleted project',minutes:v.m,chars:v.c})).sort((a,b)=>b.minutes-a.minutes||b.chars-a.chars).slice(0,5);
    const langs={};for(const [id,v] of Object.entries(mine.docs)){const l=(db.docs[id]||{}).lang;if(l)langs[l]=(langs[l]||0)+v.c}
    const lt=Object.values(langs).reduce((x,y)=>x+y,0),languages=Object.entries(langs).map(([lang,chars])=>({lang,chars,pct:Math.round(100*chars/lt)})).sort((a,b)=>b.chars-a.chars).slice(0,4);
    const dayList=Object.keys(mine.days).sort();let streak=0,run=0,prev=null;
    for(const d of dayList){const t=Date.parse(d+'T12:00:00Z');run=prev!==null&&Math.round((t-prev)/864e5)===1?run+1:1;prev=t;if(run>streak)streak=run}
    let busiest=null;for(const d of dayList){const v=mine.days[d];if(!busiest||v[0]>busiest.chars)busiest={day:d,chars:v[0],minutes:v[1]}}
    const weekday=[0,0,0,0,0,0,0];for(const d of dayList)weekday[new Date(d+'T12:00:00Z').getUTCDay()]+=mine.days[d][1];
    const fewer=everyone.filter(([,p])=>p.chars<mine.chars).length;
    const halves=new Set([cur]);for(const dd of Object.values(db.act[me.email]||{}))for(const day of Object.keys(dd))halves.add(day.slice(0,4)+'H'+(+day.slice(5,7)<=6?1:2));
    return send(res,200,{half:info.id,label:info.label,start:info.start,end:info.end,final:dayOf(Date.now())>info.end,halves:[...halves].sort().reverse(),
      total:{chars:mine.chars,words:Math.round(mine.chars/6),minutes:mine.mins,days:dayList.length},busiest,streak,weekday,projects,languages,packages,
      users:everyone.length,percentile:everyone.length>=5&&mine.chars>0?Math.round(100*fewer/everyone.length):null});
  }
  if(kind==='notes'){
    me.notes=me.notes||[];
    if(m==='GET')return send(res,200,me.notes);
    if(m==='POST'&&key==='read'){me.notes.forEach(n=>n.read=true);save();return send(res,200,me.notes)}
    if(m==='DELETE'){me.notes=[];save();return send(res,200,[])}
  }
  if(kind==='chat'){
    const [d,edit,role]=findDoc(key,req,me);if(!d)return send(res,404,{error:'Project not found'});
    if(role==='view')return send(res,403,{error:'Chat is not available with the view-only code'});
    d.chat=d.chat||[];
    const out=c=>{const u=db.users[c.by]||{email:c.by};return{id:c.id,by:c.by,name:u.name||c.by,...pubUser(u),time:c.time,text:c.text,mine:c.by===me.email}};
    if(m==='GET')return send(res,200,d.chat.slice(-200).map(out));
    if(m==='POST'){const text=String(j.text==null?'':j.text).trim().slice(0,1500);if(!text)return send(res,400,{error:'Write a message first'});
      const c={id:code(10),by:me.email,time:Date.now(),text};d.chat.push(c);if(d.chat.length>1000)d.chat.shift();save();notifyComments(d,5);return send(res,200,out(c))}
    if(m==='DELETE'&&parts[4]){const c=d.chat.find(x=>x.id===parts[4]);if(!c)return send(res,404,{error:'Not found'});if(!(c.by===me.email||edit))return send(res,403,{error:'Not allowed'});d.chat=d.chat.filter(x=>x!==c);save();notifyComments(d,5);return send(res,200,{ok:true})}
  }
  if(kind==='packages'&&m==='GET'){
    if(!pkgCache||Date.now()-pkgAt>20000){let list=[];try{list=fs.readdirSync(path.join(__dirname,'pkg')).filter(f=>f.endsWith('.tar.gz')).map(f=>{const x=/^(.+)-(\d+\.\d+\.\d+)\.tar\.gz$/.exec(f);return x?{name:x[1],version:x[2]}:null}).filter(Boolean)}catch{}pkgCache=list;pkgAt=Date.now()}
    return send(res,200,pkgCache);
  }
  if(kind==='admin'){
    if(!isAdmin(me))return send(res,403,{error:ADMINS.includes(me.email)&&ADMIN_BLOCKED()?'The admin tools are switched off while email verification is not set up (anyone could have registered your address first). Set up SMTP, see the README.':'Admin only. Set ADMIN_EMAILS on the server to enable this.'});
    if(m==='GET'&&key==='users')return send(res,200,{users:Object.values(db.users).map(u=>({email:u.email,name:u.name,projects:Object.values(db.docs).filter(d=>d.owner===u.email).length,gh:!!(u.gh&&typeof u.gh==='object')})),projects:Object.keys(db.docs).length,teams:Object.keys(db.teams).length,size:(()=>{try{return fs.statSync(DB).size}catch{return 0}})(),backups:bkList().length,mail:!!MAILCFG});
    if(m==='GET'&&key==='allowed')return send(res,200,{env:[...ALLOWED_ENV],list:db.allowed||[],domain:DOMAIN});
    if(m==='POST'&&key==='allowed'){const em=String(j.email||'').trim().toLowerCase().slice(0,120);if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em))return send(res,400,{error:'That does not look like an email address'});db.allowed=db.allowed||[];if(!db.allowed.includes(em))db.allowed.push(em);save();return send(res,200,{env:[...ALLOWED_ENV],list:db.allowed,domain:DOMAIN})}
    if(m==='DELETE'&&key==='allowed'){const em=decUri(parts[4]).toLowerCase();db.allowed=(db.allowed||[]).filter(x=>x!==em);save();return send(res,200,{env:[...ALLOWED_ENV],list:db.allowed,domain:DOMAIN})}
    if(m==='POST'&&key==='resetpw'){const em=decUri(parts[4]).toLowerCase(),u=db.users[em];if(!u)return send(res,404,{error:'No such user'});
      const tmp=code(12);await setPw(u,tmp);killSessions(em);save();return send(res,200,{password:tmp})}
    if(m==='GET'&&key==='backup'){
      if(backupBusy)return send(res,429,{error:'A backup is already being prepared. Try again in a minute.'});
      backupBusy=true;
      try{await flush();res.writeHead(200,{'Content-Type':'application/gzip','Content-Disposition':'attachment; filename="aau-typst-backup-'+new Date().toISOString().slice(0,10)+'.tar.gz"','Cache-Control':'no-store'});
        await streamBackup(res)}catch(e){logErr('backup',e);try{res.destroy()}catch{}}finally{backupBusy=false}
      return;
    }
    if(m==='GET'&&key==='export'){flush();const safe=JSON.stringify({users:Object.values(db.users).map(u=>({email:u.email,name:u.name})),teams:db.teams,docs:Object.values(db.docs).map(d=>({id:d.id,title:d.title,owner:d.owner,team:d.team,updated:d.updated}))},null,1);
      res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="aau-typst-overview.json"'});return res.end(safe)}
    if(m==='DELETE'&&key==='user'){const em=decUri(parts[4]).toLowerCase();if(em===me.email)return send(res,400,{error:'You cannot delete yourself'});if(!db.users[em])return send(res,404,{error:'No such user'});
      delete db.users[em];delete db.act[em];usersChanged();killSessions(em);save();return send(res,200,{ok:true})}
  }
  if(kind==='inbox'){
    const mine=db.invites.filter(i=>i.email===me.email);
    if(m==='GET')return send(res,200,mine.map(i=>({id:i.id,team:i.team,teamName:(db.teams[i.team]||{}).name||'(deleted team)',by:(db.users[i.by]||{}).name||i.by,time:i.time})));
    const inv=mine.find(i=>i.id===key);if(!inv)return send(res,404,{error:'Invitation not found'});
    const t=db.teams[inv.team];db.invites=db.invites.filter(i=>i!==inv);
    if(m==='POST'&&parts[4]==='accept'){
      if(!t){save();return send(res,404,{error:'That team no longer exists'})}
      t.members=t.members||[];if(!t.members.includes(me.email))t.members.push(me.email);save();return send(res,200,{code:inv.team,name:t.name});
    }
    if(m==='POST'&&parts[4]==='decline'){save();return send(res,200,{ok:true})}
    return send(res,404,{error:'Not found'});
  }
  const isMember=t=>!!t&&(t.members||[]).includes(me.email);
  if(kind==='teamorder'&&m==='PUT'){
    const a=Array.isArray(j.order)?j.order.slice(0,300).map(x=>String(x).toUpperCase()):[];
    me.teamOrder=[...new Set(a)].filter(x=>db.teams[x]&&isMember(db.teams[x]));save();return send(res,200,{ok:true,order:me.teamOrder});
  }
  if(kind==='team'){
    if(m==='POST'&&!key){const name=clean1(j.name,60);if(!name)return send(res,400,{error:'Team name required'});
      if(Object.values(db.teams).filter(t=>t.owner===me.email).length>=40||limited('mkteam:'+me.email,20,3600e3))return send(res,429,{error:'You have created a lot of teams. Delete unused ones or try again later.'});
      const c=code(8);db.teams[c]={name,owner:me.email,members:[me.email]};save();return send(res,200,{code:c,name})}
    if(probeBlocked(req))return send(res,429,{error:'Too many wrong codes. Try again in a few minutes.'});
    const c=String(key).toUpperCase(),t=/^[A-Z0-9]{4,12}$/.test(c)?db.teams[c]:null;if(!t){probeMiss(req);return send(res,404,{error:'Team not found'})}
    t.members=t.members||[];
    if(m==='POST'&&parts[4]==='join'){if(!t.members.includes(me.email)){if(t.members.length>=300)return send(res,400,{error:'This team is full'});t.members.push(me.email)}db.invites=db.invites.filter(i=>!(i.team===c&&i.email===me.email));save();return send(res,200,{code:c,name:t.name})}
    if(m==='GET'&&parts[4]==='activity'){
      if(!isMember(t))return send(res,403,{error:'Only team members can see this'});
      const nd=Math.max(7,Math.min(400,+new URL(req.url,'http://x').searchParams.get('days')||182)),since=dayOf(Date.now()-(nd-1)*864e5);
      const ids=new Set(Object.values(db.docs).filter(d=>d.team===c).map(d=>d.id));
      const members=t.members.map(e=>{
        const u=db.users[e]||{email:e},days={};let c1=0,m1=0;
        for(const [id,dd] of Object.entries(db.act[e]||{})){if(!ids.has(id))continue;for(const [day,v] of Object.entries(dd)){if(day<since)continue;const x=days[day]||(days[day]=[0,0]);x[0]+=v[0];x[1]+=v[1];c1+=v[0];m1+=v[1]}}
        return{email:e,name:u.name||e,...pubUser(u),days,chars:c1,minutes:m1,me:e===me.email};
      });
      return send(res,200,{since,today:dayOf(Date.now()),members});
    }
    if(parts[4]==='invite'){
      if(!isMember(t))return send(res,403,{error:'Only team members can invite people'});
      const who=String(j.email||new URL(req.url,'http://x').searchParams.get('email')||'').trim().toLowerCase();
      if(m==='POST'){
        if(!okDomain(who))return send(res,400,{error:DOMAIN?`Invite someone with an @${DOMAIN} email`:'Invalid email'});
        if(t.members.includes(who))return send(res,400,{error:'That person is already in the team'});
        if(limited('inv:'+me.email,60,3600e3)||db.invites.filter(i=>i.team===c).length>=200)return send(res,429,{error:'Too many invitations. Try again later.'});
        if(!db.invites.some(i=>i.team===c&&i.email===who)){db.invites.push({id:code(10),team:c,email:who,by:me.email,time:Date.now()});notify(who,{kind:'invite',title:me.name+' invited you to '+t.name,text:'Open Invitations on the home page to accept.'})}
        save();return send(res,200,{ok:true});
      }
      if(m==='DELETE'){db.invites=db.invites.filter(i=>!(i.team===c&&i.email===who));save();return send(res,200,{ok:true})}
    }
    if(m==='POST'&&parts[4]==='remove'){
      if(t.owner!==me.email)return send(res,403,{error:'Only the team owner can remove members'});
      const who=String(j.email||'').toLowerCase();if(who===t.owner)return send(res,400,{error:'The owner cannot be removed'});
      t.members=t.members.filter(e=>e!==who);save();return send(res,200,{ok:true});
    }
    if(m==='POST'&&parts[4]==='leave'){if(t.owner===me.email)return send(res,400,{error:'The owner cannot leave. Make someone else the owner first.'});t.members=t.members.filter(e=>e!==me.email);save();return send(res,200,{ok:true})}
    if(m==='POST'&&parts[4]==='owner'){
      if(t.owner!==me.email)return send(res,403,{error:'Only the team owner can do that'});
      const who=String(j.email||'').toLowerCase();if(!t.members.includes(who))return send(res,400,{error:'That person is not in the team'});
      t.owner=who;save();return send(res,200,{ok:true});
    }
    if(m==='DELETE'&&!parts[4]){
      if(t.owner!==me.email)return send(res,403,{error:'Only the team owner can delete the team'});
      const wipe=new URL(req.url,'http://x').searchParams.get('projects')==='delete',docs=Object.values(db.docs).filter(d=>d.team===c);
      for(const d of docs){
        if(wipe||d.ws)removeDoc(d);
        else{delete d.team;delete d.folder}                       // the project goes to the personal projects of the person who made it
      }
      for(const [id,f] of Object.entries(db.folders))if(f.team===c)delete db.folders[id];
      db.invites=db.invites.filter(i=>i.team!==c);
      if(t.avatar)fs.rm(path.join(AV,'team-'+c),{force:true},()=>{});
      delete db.teams[c];actCache.clear();save();
      return send(res,200,{ok:true,projects:docs.length,deleted:wipe});
    }
    if(m==='PUT'&&!parts[4]){
      if(t.owner!==me.email)return send(res,403,{error:'Only the team owner can rename the team'});
      const name=clean1(j.name,60);if(!name)return send(res,400,{error:'Team name required'});
      t.name=name;save();return send(res,200,{name});
    }
    return send(res,200,{name:t.name});
  }
  const scopeOk=x=>x.team?isMember(db.teams[x.team]):x.owner===me.email;
  if(kind==='search'&&m==='GET'){
    const q=String(new URL(req.url,'http://x').searchParams.get('q')||'').trim().toLowerCase().slice(0,100);if(q.length<2)return send(res,200,[]);
    if(limited('search:'+me.email,60,60000))return send(res,429,{error:'Searching too fast. Wait a moment.'});
    const out=[];let scanned=0;
    for(const d of Object.values(db.docs).sort((a,b)=>b.updated-a.updated)){
      if(d.ws||!(d.owner===me.email||(d.team&&isMember(db.teams[d.team]))))continue;
      if(++scanned>600)break;
      const hits=[];let more=0;
      try{withDoc(d,doc=>doc.getMap('files').forEach((t,n)=>{const txt=t.toString(),low=txt.toLowerCase();let i=low.indexOf(q);
        while(i>=0){if(hits.length<4){const ls=txt.lastIndexOf('\n',i-1)+1,le=txt.indexOf('\n',i);hits.push({file:n,line:txt.slice(0,i).split('\n').length,text:txt.slice(Math.max(ls,i-30),Math.min(le<0?txt.length:le,i+q.length+60)),at:i-Math.max(ls,i-30),len:q.length})}else more++;
          i=low.indexOf(q,i+q.length)}}))}catch{}
      if(hits.length)out.push({id:d.id,title:d.title,code:d.editCode,team:d.team?(db.teams[d.team]||{}).name:null,hits,more});
      if(out.length>=30)break;
    }
    return send(res,200,out);
  }
  // ---- favourites (at most MAX_FAVS per person) and per-person bookmarks
  const MAX_FAVS=5;
  const liveFavs=()=>(me.favs||[]).filter(id=>db.docs[id]&&scopeOk(db.docs[id]));
  if(kind==='fav'&&m==='POST'){
    const [d]=findDoc(key,req,me);if(!d||!scopeOk(d))return send(res,404,{error:'Project not found'});
    if(limited('fav:'+me.email,200,3600e3))return send(res,429,{error:'Slow down a little and try again.'});
    let f=liveFavs();const on=j.on!==undefined?!!j.on:!f.includes(d.id);
    if(on&&!f.includes(d.id)){if(f.length>=MAX_FAVS)return send(res,400,{error:'You can have up to '+MAX_FAVS+' favourites. Remove one first.'});f.push(d.id)}
    if(!on)f=f.filter(id=>id!==d.id);
    me.favs=f;save();return send(res,200,{favs:f});
  }
  if(kind==='bm'&&(m==='GET'||m==='PUT')){
    const [d]=findDoc(key,req,me);if(!d)return send(res,404,{error:'Project not found'});
    me.bm=me.bm||{};
    if(m==='GET')return send(res,200,me.bm[d.id]||[]);
    if(!Array.isArray(j.list))return send(res,400,{error:'Bookmarks must be a list'});
    if(limited('bm:'+me.email,600,3600e3))return send(res,429,{error:'Too many bookmark changes. Try again shortly.'});
    me.bm[d.id]=j.list.slice(0,100).map(b=>({id:clean1(b&&b.id,24)||code(8),file:clean1(b&&b.file,200),line:Math.max(1,Math.min(1e7,(b&&b.line)|0)),text:clean1(b&&b.text,120),label:clean1(b&&b.label,80)})).filter(b=>b.file);
    const ids=Object.keys(me.bm);if(ids.length>400)for(const id of ids.slice(0,ids.length-400))delete me.bm[id];
    save();return send(res,200,{ok:true});
  }
  // ---- BibTeX helper: look a DOI up at Crossref (fixed host, DOI is URL-encoded)
  if(kind==='cite'&&m==='GET'){
    const doi=clean1(String(new URL(req.url,'http://x').searchParams.get('doi')||'').replace(/^https?:\/\/(dx\.)?doi\.org\//i,''),200);
    if(!/^10\.\d{4,9}\/\S+$/.test(doi))return send(res,400,{error:'That does not look like a DOI (it starts with 10.)'});
    if(limited('cite:'+me.email,40,3600e3))return send(res,429,{error:'Too many lookups. Try again later.'});
    try{
      const r=await fetch('https://api.crossref.org/works/'+encodeURIComponent(doi),{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'aau-typst-editor (student project)',Accept:'application/json'}});
      if(r.status===404)return send(res,404,{error:'No entry found for that DOI'});
      if(!r.ok)return send(res,502,{error:'The DOI service did not answer. Try again later.'});
      const w=((await r.json())||{}).message||{},one=a=>Array.isArray(a)?a[0]:a,yr=((w.issued||{})['date-parts']||[[]])[0][0]||((w.published||{})['date-parts']||[[]])[0][0]||'';
      const type={'journal-article':'article','proceedings-article':'inproceedings','book':'book','monograph':'book','book-chapter':'incollection','report':'techreport','posted-content':'misc','dissertation':'phdthesis'}[w.type]||'misc';
      return send(res,200,{type,doi:w.DOI||doi,title:clean1(one(w.title),400),year:String(yr),
        author:(w.author||[]).slice(0,30).map(a=>a.family?(clean1(a.family,80)+(a.given?', '+clean1(a.given,80):'')):clean1(a.name,120)).filter(Boolean).join(' and '),
        journal:type==='article'?clean1(one(w['container-title']),200):'',booktitle:type==='inproceedings'||type==='incollection'?clean1(one(w['container-title']),200):'',
        volume:clean1(w.volume,30),number:clean1(w.issue,30),pages:clean1(w.page,40).replace('-','--'),publisher:clean1(w.publisher,160),url:clean1(w.URL,300)});
    }catch{return send(res,502,{error:'Could not reach the DOI service right now.'})}
  }
  if(kind==='dash'&&m==='GET'){
    const tc=(new URL(req.url,'http://x').searchParams.get('team')||'').toUpperCase()||null;
    const ord=me.teamOrder||[],teams=Object.entries(db.teams).filter(([,t])=>isMember(t)).map(([c,t],i)=>({code:c,name:t.name,av:t.avatar||0,k:ord.indexOf(c)<0?1e6+i:ord.indexOf(c)})).sort((a,b)=>a.k-b.k).map(({k,...x})=>x);
    const t=tc?db.teams[tc]:null;
    if(tc&&!isMember(t))return send(res,403,{error:'You are not a member of this team'});
    const inScope=x=>!x.ws&&(tc?x.team===tc:(!x.team&&x.owner===me.email));
    let dueTasks=[];
    try{const wd=Object.values(db.docs).find(x=>x.ws&&(tc?x.team===tc:(!x.team&&x.owner===me.email)));if(wd)dueTasks=calSource(wd).items.filter(o=>o.k==='task'&&!o.done&&o.due).map(o=>String(o.due).slice(0,10)).slice(0,500)}catch{}
    return send(res,200,{teams,dueTasks,
      team:t?{code:tc,name:t.name,av:t.avatar||0,owner:t.owner===me.email,members:t.members.map(e=>({email:e,name:(db.users[e]||{}).name||e,isOwner:e===t.owner,...pubUser(db.users[e]||{email:e})})),pending:db.invites.filter(i=>i.team===tc).map(i=>i.email)}:null,
      updates:activityFor(me).length,
      favIds:liveFavs(),
      favs:liveFavs().map(id=>db.docs[id]).map(d=>({id:d.id,title:d.title,code:d.editCode,folder:d.folder||null,updated:d.updated,thumb:d.thumb||0,owner:(db.users[d.owner]||{}).name||'',team:d.team?(db.teams[d.team]||{}).name||'':''})),
      inbox:db.invites.filter(i=>i.email===me.email).length+(me.notes||[]).filter(n=>!n.read).length,
      folders:Object.values(db.folders).filter(inScope).map(f=>({id:f.id,name:f.name,parent:f.parent||null})),
      docs:Object.values(db.docs).filter(inScope).sort((a,b)=>b.updated-a.updated)
        .map(d=>({id:d.id,title:d.title,code:d.editCode,folder:d.folder||null,updated:d.updated,thumb:d.thumb||0,owner:(db.users[d.owner]||{}).name||''}))});
  }
  const sameScope=(f,team,owner)=>!!f&&(f.team||null)===(team||null)&&(!!team||f.owner===owner);
  if(kind==='folder'){
    if(m==='POST'){
      const name=clean1(j.name,60);if(!name)return send(res,400,{error:'Folder name required'});
      if(Object.values(db.folders).filter(f=>f.owner===me.email).length>=600||limited('mkfolder:'+me.email,200,3600e3))return send(res,429,{error:'Too many folders. Delete unused ones or try again later.'});
      const team=j.team?String(j.team).toUpperCase():null;
      if(team&&!isMember(db.teams[team]))return send(res,403,{error:'You are not a member of this team'});
      const parent=j.parent||null;if(parent&&!sameScope(db.folders[parent],team,me.email))return send(res,404,{error:'Parent folder not found'});
      const f={id:code(10),name,team,parent,owner:me.email};db.folders[f.id]=f;save();return send(res,200,{id:f.id,name});
    }
    const f=db.folders[key];if(!f||!scopeOk(f))return send(res,404,{error:'Folder not found'});
    if(m==='PUT'){const name=clean1(j.name,60);if(!name)return send(res,400,{error:'Folder name required'});f.name=name;save();return send(res,200,{ok:true})}
    if(m==='DELETE'){
      if(Object.values(db.folders).some(x=>x.parent===f.id)||Object.values(db.docs).some(x=>x.folder===f.id))return send(res,400,{error:'Folder is not empty. Move or delete what is inside it first.'});
      delete db.folders[f.id];save();return send(res,200,{ok:true});
    }
  }
  if(kind==='thumb'){
    if(m==='GET'){
      const d=db.docs[key];if(!d||!scopeOk(d))return send(res,404,{error:'No thumbnail'});
      return sendImage(req,res,path.join(TH,d.id+'.png'),req.url.includes('v=')?IMG_LONG:IMG_SHORT);
    }
    if(m==='POST'){
      const [d,edit]=findDoc(key,req,me);if(!d)return send(res,404,{error:'Project not found'});
      if(!edit)return send(res,403,{error:'View-only code'});
      if(raw.length<100||raw.length>400000||imgKind(raw)!=='png')return send(res,400,{error:'Thumbnail must be a PNG under 400 KB'});
      if(limited('th:'+me.email,120,3600e3))return send(res,429,{error:'Too many thumbnails. Try again later.'});
      await writeAtomic(path.join(TH,d.id+'.png'),raw);d.thumb=Date.now();save();return send(res,200,{thumb:d.thumb});
    }
  }
  if(kind==='import'&&m==='POST'){
    const q=new URL(req.url,'http://x').searchParams,team=q.get('team')?String(q.get('team')).toUpperCase():null;
    if(team&&!db.teams[team])return send(res,404,{error:'Team not found'});
    if(team&&!isMember(db.teams[team]))return send(res,403,{error:'You are not a member of this team'});
    const folder=q.get('folder')||null;if(folder&&!sameScope(db.folders[folder],team,me.email))return send(res,404,{error:'Folder not found'});
    if(Object.values(db.docs).filter(x=>x.owner===me.email&&!x.ws).length>=600||limited('import:'+me.email,30,3600e3))return send(res,429,{error:'You have created a lot of projects. Delete unused ones or try again later.'});
    if(!raw||raw.length<22)return send(res,400,{error:'That does not look like a zip file.'});
    const r=await importZip(raw);
    const nd=newDoc(q.get('title')||'Imported project',team,me.email,null,r.src);if(folder){nd.folder=folder;save()}
    try{trackUpload(me,raw.length,nd.id)}catch(e){console.error('upload alert',e.message)}
    return send(res,200,Object.assign(meta(nd,true),{import:r.summary}));
  }
  if(kind==='sv')return svEditor(req,res,parts,j,me);
  if(kind==='svsync')return svSyncRoute(req,res,parts,j,me);
  if(kind==='cal'){
    const [d,edit]=findDoc(key,req,me);if(!d)return send(res,404,{error:'Project not found'});
    if(!edit)return send(res,403,{error:'Only people who can edit the project can manage its calendar feed'});
    const out=()=>({on:!!d.calToken,path:d.calToken?'/cal/'+d.calToken+'.ics':null,base:String(process.env.PUBLIC_URL||'').replace(/\/+$/,'')});
    if(m==='GET')return send(res,200,out());
    if(m==='POST'){
      const a=String(j.action||'');
      if(!['enable','regen','off'].includes(a))return send(res,400,{error:'Unknown action'});
      if(limited('calmk:'+me.email,60,3600e3))return send(res,429,{error:'Too many changes. Try again later.'});
      if(d.calToken&&(a==='regen'||a==='off')){calIdx.delete(d.calToken);calCache.delete(d.calToken);delete d.calToken}
      if((a==='enable'||a==='regen')&&!d.calToken){d.calToken=crypto.randomBytes(24).toString('base64url');calIdx.set(d.calToken,d.id)}
      save();return send(res,200,out());
    }
    return send(res,405,{error:'Method not allowed'});
  }
  if(kind==='ws'&&m==='GET'){
    // the hidden workspace (Canvas, Tasks, Timeline, Calendar, Surveys) of the home page ("me") or of a team; made on first use
    const tc=String(key||'').toUpperCase(),team=tc&&tc!=='ME'?tc:null;
    if(team){if(!db.teams[team])return send(res,404,{error:'Team not found'});if(!isMember(db.teams[team]))return send(res,403,{error:'You are not a member of this team'})}
    let d=Object.values(db.docs).find(x=>x.ws&&(team?x.team===team:(!x.team&&x.owner===me.email)));
    if(!d){
      if(limited('wsmk:'+me.email,30,3600e3))return send(res,429,{error:'Slow down a little and try again.'});
      d=newDoc('Workspace',team,me.email,null,{texts:new Map(),assets:[],main:null});d.ws=team?'team':'home';save();
    }
    return send(res,200,meta(d,true));
  }
  if(kind==='doc'){
    if(m==='POST'){
      const team=j.team?String(j.team).toUpperCase():null;if(team&&!db.teams[team])return send(res,404,{error:'Team not found'});
      if(team&&!isMember(db.teams[team]))return send(res,403,{error:'You are not a member of this team'});
      const folder=j.folder||null;if(folder&&!sameScope(db.folders[folder],team,me.email))return send(res,404,{error:'Folder not found'});
      const tid=j.template?String(j.template):null;if(tid&&!listTemplates().some(t=>t.id===tid))return send(res,404,{error:'Template not found'});
      if(Object.values(db.docs).filter(x=>x.owner===me.email&&!x.ws).length>=600||limited('mkdoc:'+me.email,120,3600e3))return send(res,429,{error:'You have created a lot of projects. Delete unused ones or try again later.'});
      const nd=newDoc(j.title,team,me.email,tid);if(folder){nd.folder=folder;save()}
      return send(res,200,meta(nd,true));
    }
    const [d,edit,role]=findDoc(key,req,me);if(!d)return send(res,404,{error:'Project not found'});
    if(m==='GET')return send(res,200,meta(d,edit,role));
    if(d.ws)return send(res,403,{error:'A workspace cannot be changed this way'});
    if(!edit)return send(res,403,{error:'View-only code'});
    if(m==='PUT'){
      if(typeof j.title==='string')d.title=clean1(j.title,80)||'Untitled';
      if(j.supPages!==undefined){const v=String(j.supPages||'').replace(/\s+/g,'');if(v&&!/^\d{1,4}(-\d{1,4})?$/.test(v))return send(res,400,{error:'Use a page number or a range like 3-7'});if(v)d.supPages=v;else delete d.supPages}
      if(j.folder!==undefined){
        if(j.folder===null)delete d.folder;
        else if(sameScope(db.folders[j.folder],d.team,d.owner))d.folder=j.folder;
        else return send(res,404,{error:'Folder not found'});
      }
      save();return send(res,200,meta(d,true))}
    if(m==='DELETE'){if(!scopeOk(d))return send(res,403,{error:'Only the owner or a team member can delete this project'});
      removeDoc(d);
      save();return send(res,200,{ok:true})}
  }
  if(isAsset){
    const [d,edit]=findDoc(key,req,me);if(!d)return send(res,404,{error:'Project not found'});
    let name='';try{name=decodeURIComponent(parts[4]||'')}catch{}
    if(parts.length>5||!safeRel(name)||!/^[\w\- .]+(\/[\w\- .]+)*\.(png|jpe?g|gif|svg|webp|pdf|csv|json|txt|bib|yml|yaml)$/i.test(name)||name.length>120)return send(res,400,{error:'Unsupported file name or type'});
    const f=safeJoin(path.join(UP,d.id),name);if(!f)return send(res,400,{error:'Unsupported file name or type'});
    if(m==='GET')return streamPlain(req,res,f,'application/octet-stream','private, no-cache');
    if(!edit)return send(res,403,{error:'View-only code'});
    if(m==='POST'){
      if(limited('up:'+me.email,300,3600e3))return send(res,429,{error:'Too many uploads. Try again later.'});
      if(!raw||!raw.length)return send(res,400,{error:'The file is empty'});
      let used=0;try{used=dirSize(path.join(UP,d.id))}catch{}
      let prev=0;try{prev=fs.statSync(f).size}catch{}
      if(used-prev+raw.length>PROJECT_QUOTA)return send(res,413,{error:'This project is over its storage limit ('+PROJECT_QUOTA/1e6+' MB). Delete some files first.'});
      await fs.promises.mkdir(path.dirname(f),{recursive:true,mode:0o700});await writeAtomic(f,raw);
      try{trackUpload(me,raw.length,key)}catch(e){console.error('upload alert',e.message)}
      return send(res,200,{ok:true,size:raw.length});
    }
    if(m==='DELETE'){fs.rm(f,{force:true},()=>send(res,200,{ok:true}));return}
  }
  send(res,404,{error:'Not found'});
}
// ---- live editing sockets
const wss=new WebSocketServer({noServer:true,maxPayload:16e6,
  perMessageDeflate:{threshold:1024,zlibDeflateOptions:{level:3},serverNoContextTakeover:true,clientNoContextTakeover:true,concurrencyLimit:8},
  handleProtocols:ps=>ps.has('aau.v1')?'aau.v1':false});
const wsPerUser=new Map(),wsPerDoc=new Map();
const countBy=(mp,k,n)=>{const v=(mp.get(k)||0)+n;if(v<=0)mp.delete(k);else mp.set(k,v)};
const EXTRA_ORIGINS=new Set(String(process.env.ALLOWED_ORIGINS||'').split(/[\s,]+/).filter(Boolean).map(x=>x.replace(/\/+$/,'').toLowerCase()));
function originOk(req){
  const o=req.headers.origin;if(!o)return true;   // not a browser (a script or tool)
  let ou;try{ou=new URL(o)}catch{return false}
  if(ou.host.toLowerCase()===String(req.headers.host||'').toLowerCase())return true;
  try{if(new URL(GH.publicUrl).host.toLowerCase()===ou.host.toLowerCase())return true}catch{}
  return EXTRA_ORIGINS.has(ou.origin.toLowerCase());
}
server.on('upgrade',(req,sock,head)=>{
  sock.on('error',()=>{});
  const bail=(status,text)=>{try{sock.end('HTTP/1.1 '+status+' '+text+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')}catch{try{sock.destroy()}catch{}}};
  if(closing)return bail(503,'Service Unavailable');
  let u;try{u=new URL(req.url,'http://x')}catch{return bail(400,'Bad Request')}
  const m=/^\/ws\/([A-Za-z0-9]{4,16})$/.exec(u.pathname);if(!m)return bail(404,'Not Found');
  if(!originOk(req))return bail(403,'Forbidden');
  if(limited('wsc:'+clientIp(req),300,60000))return bail(429,'Too Many Requests');
  // the login token travels in the WebSocket "subprotocol" header (never in the address, so it does not end up in logs)
  const protos=String(req.headers['sec-websocket-protocol']||'').split(',').map(x=>x.trim()).filter(Boolean);
  const me=protos[0]==='aau.v1'&&protos[1]?userOf(protos[1]):null;
  if(!me)return bail(401,'Unauthorized');
  let d,edit;try{[d,edit]=findDoc(m[1],req,me)}catch(e){return bail(e.http||400,'Error')}
  if(!d)return bail(404,'Not Found');
  if((wsPerUser.get(me.email)||0)>=30||(wsPerDoc.get(d.id)||0)>=80)return bail(429,'Too Many Requests');
  wss.handleUpgrade(req,sock,head,ws=>{
    ws.email=me.email;countBy(wsPerUser,me.email,1);countBy(wsPerDoc,d.id,1);
    ws.on('close',()=>{countBy(wsPerUser,me.email,-1);countBy(wsPerDoc,d.id,-1);try{if(seenDoc(me.email,d))save()}catch{}});
    connect(ws,d,edit);try{if(seenDoc(me.email,d))save()}catch{}
  });
});
// drop connections that stopped answering (closed laptop lids, dead wifi)
setInterval(()=>{for(const ws of wss.clients){if(ws.isAlive===false){ws.terminate();continue}ws.isAlive=false;try{ws.ping()}catch{}}},30000).unref();

// ---- start
for(const u of Object.values(db.users))if(typeof u.gh==='string')delete u.gh;
for(const d of Object.values(db.docs)){if(!d.supCode)d.supCode=code(8);if(!d.comments)d.comments=[]}save();
function startupNotes(){
  const out=[],pub=/^https:/i.test(GH.publicUrl);
  if((PROD||pub)&&!MAILCFG)out.push('WARNING: email verification is not set up. Anybody can create an account with any '+(DOMAIN?'@'+DOMAIN+' ':'')+'address, even one that is not theirs, and the admin tools stay switched off. Set up SMTP before sharing the site widely (README, "Email verification").');
  if(ADMINS.length&&ADMIN_BLOCKED())out.push('Admin tools are OFF because email verification is not set up (see above).');
  if(process.platform!=='win32'){
    const HC=path.join(os.homedir(),'.aau-typst-editor');
    for(const f of [path.join(DIR,'smtp.json'),path.join(__dirname,'smtp.json'),path.join(HC,'smtp.json'),path.join(DIR,'github-app.json'),path.join(__dirname,'github-app.json'),path.join(HC,'github-app.json')]){
      try{if(fs.statSync(f).mode&0o077)out.push('WARNING: '+f+' can be read by other users of this machine. Run: chmod 600 "'+f+'"')}catch{}
    }
  }
  if(pub&&process.env.HOST===undefined&&process.env.BIND===undefined)out.push('Note: the server listens on every network interface. With a reverse proxy (Caddy, nginx) set HOST=127.0.0.1 so that only the proxy can reach it.');
  return out;
}
server.on('error',e=>{
  if(e.code==='EADDRINUSE'){console.error('Port '+PORT+' is already in use. Is the editor already running? Close the other one, or start with a different PORT.');process.exit(1)}
  logErr('server',e);process.exit(1);
});
server.listen(PORT,HOST,()=>{
  console.log(MAILNOTE+'\n'+`AAU Typst Editor running at http://${HOST==='0.0.0.0'||HOST==='::'?'localhost':HOST}:${PORT}  (allowed email domain: ${DOMAIN||'any'})`+(HOST==='127.0.0.1'||HOST==='localhost'?'  [only reachable from this machine]':'')+(GH.configured?`\nGitHub App "${GH.slug}" is set up. Callback URL to put in the app settings: ${GH.publicUrl}/api/github/callback`:`\nGitHub App not set up yet. ${GHNOTE}\n(See DEPLOY.md, "GitHub (optional)". Git history still works without it.)`));
  for(const n of startupNotes())console.log(n);
});
