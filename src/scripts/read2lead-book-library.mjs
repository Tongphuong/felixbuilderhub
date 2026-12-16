import {getDocument,GlobalWorkerOptions} from '/read2lead/library-assets/pdfjs/pdf.mjs';
GlobalWorkerOptions.workerSrc='/read2lead/library-assets/pdfjs/pdf.worker.mjs';
/* R2L-XMAS-OSAD season switch. A verbatim copy of src/lib/r2l-season.mjs logic (this file ships as a standalone Worker asset and cannot import from src/); tests/r2l-season.test.mjs asserts both agree. Test seam: window.__R2L_SEASON_NOW__, never a URL parameter. */
try{const seam=window.__R2L_SEASON_NOW__,ms=seam!==undefined&&seam!==null?(typeof seam==='string'?Date.parse(seam):Number(seam)):Date.now(),d=Number.isFinite(ms)?new Date(ms+7*3600*1000).toISOString().slice(0,10):'',[,m,day]=d.split('-').map(Number);if(m===12||(m===1&&day===1))document.documentElement.setAttribute('data-season','christmas');else document.documentElement.removeAttribute('data-season');}catch{/* decoration only */}
const $=id=>document.getElementById(id),status=$('library-status'),audio=$('story-audio');
try{const c=new URLSearchParams(location.search).get('code')||sessionStorage.getItem('r2l_access_code')||'';if(c)$('library-home').href='/read2lead/?code='+encodeURIComponent(c);}catch{/* optional: plain /read2lead/ still works with the session */}
let catalogue,selected,pdf,loading,renderTask,generation=0,page=0,renderGeneration=0;
const label=b=>`Bộ ${b.collection} · Quyển ${b.month}`;
/* ---- R2L-XMAS-OSAD: "Con nghe xong rồi!" (library finish). Enabled when the audio has played to the end (`ended`), or 60 s after the audio could not load (or the story has no audio), so a child is never stuck. Pays 10 diamonds once per story (server rule); the daily cap message and an already-completed story both read as success. ---- */
const FINISH_FALLBACK_MS=60000;let finishTimer=0,finishOpen=false,finishBusy=false,finishDone=false;
// Seconds really played since the last payment (small timeupdate steps only, so a drag of the slider adds nothing).
const REPLAY_SHARE=0.7;let playedSincePay=0,lastTime=0;
const finishBtn=$('finish-btn'),finishLabel=$('finish-label'),finishResult=$('finish-result'),listenStatus=$('listen-status');
/* updateUrl() clears the query once a story opens, so the ?code= the page was opened with is kept here (it is carried on to the games). */
let bootCode='';try{bootCode=new URLSearchParams(location.search).get('code')||'';}catch{/* optional */}
function accessCode(){try{return new URLSearchParams(location.search).get('code')||bootCode||sessionStorage.getItem('r2l_access_code')||'';}catch{return bootCode;}}
/* ---- R2L-SELF-READ: library stories with the three homework games. If GET /api/read2lead-self-stories fails, answers 404 or anything unexpected, selfOk stays false and the library behaves exactly as before. ---- */
let selfOk=false,selfReady=new Set(),selfMine={},selfDay=null;
/* ---- R2L-SELF-PATH (spec 9): a ready story with a code is a path story: picture, title, listen, book pages, five stations. ----
   The unlock rule below is a VERBATIM copy of the block between the markers in src/lib/osad-games/self-path.mjs (this file ships as a standalone
   asset and cannot import from src/; tests/read2lead-self-path.test.mjs asserts the two blocks are identical). */
/*path:start*/
const PATH_GAMES=['pic','boss','fix_mem'];
const nn=v=>{const n=Math.trunc(Number(v));return Number.isFinite(n)&&n>0?n:0;};
function pathFacts(mine){
 const m=mine&&typeof mine==='object'?mine:{},hasPlays=!!m.plays&&typeof m.plays==='object',g={};
 for(const id of PATH_GAMES){
  const raw=m[id],best=Math.min(3,nn(raw&&typeof raw==='object'?raw.best:raw)),plays=hasPlays&&m.plays[id]!==undefined?nn(m.plays[id]):(best>0?1:0);
  g[id]={best,plays:Math.max(plays,best>0?1:0)};
 }
 const w=m.wake&&typeof m.wake==='object'?m.wake:{},awake=Array.isArray(w.awake)?w.awake.length:0,np=nn(w.np),runs=nn(w.runs),wplays=Math.max(nn(w.plays),awake>0?1:0,runs);
 return {g,wplays,wakeDone:runs>=1||(np>0&&awake>=np),listened:m.listened===true||(m.listened===undefined&&nn(m.listens)>0)};
}
function pathStations(mine){
 const f=pathFacts(mine),done1=f.listened||PATH_GAMES.some(id=>f.g[id].plays>0)||f.wplays>0;
 const rows=[{id:'listen',n:1,done:done1,best:0,plays:done1?1:0}];
 PATH_GAMES.forEach((id,i)=>rows.push({id,n:i+2,done:f.g[id].best>=2,best:f.g[id].best,plays:f.g[id].plays}));
 rows.push({id:'wake',n:5,done:f.wakeDone,best:0,plays:f.wplays});
 rows.forEach((r,i)=>{const p=rows[i-1];r.open=i===0||p.done||p.plays>=2||r.plays>0;r.state=r.done?'done':r.open?'now':'lock';});
 return {rows,done:rows.filter(r=>r.done).length};
}
function pathIsOpen(mine,id){const r=pathStations(mine).rows.find(x=>x.id===id);return !!r&&r.open;}
function pathNextOpen(mine,id){const rows=pathStations(mine).rows,i=rows.findIndex(x=>x.id===id),n=i>=0?rows[i+1]:null;return n&&n.open?n.id:null;}
function pathAfterPlay(mine,game,stars,played){
 const m={...(mine&&typeof mine==='object'?mine:{})},cur=pathFacts(m).g[game];
 m[game]=Math.max(cur.best,Math.min(3,nn(stars)));
 m.plays={...(m.plays&&typeof m.plays==='object'?m.plays:{}),[game]:played&&played.plays!==undefined?nn(played.plays):cur.plays+1};
 return m;
}
/*path:end*/
const PATH_META={listen:{icon:'🎧',title:'Nghe và đọc truyện',vi:'Nghe hết truyện một lần · +10💎'},pic:{icon:'👂',title:'Which picture?',vi:'Nghe câu, chọn đúng tranh'},boss:{icon:'⚔️',title:'Boss Battle',vi:'Trả lời câu hỏi về truyện'},fix_mem:{icon:'🧠',title:'Fix the Story',vi:'Tìm từ sai, nhớ truyện nhé!'},wake:{icon:'🌅',title:'Wake the Story',vi:'Nhìn tranh, kể lại truyện bằng giọng của con'}};
const LOCK_SVG='<svg role="img" aria-label="Chưa mở" width="22" height="22" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#8A9AAB"/><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="#8A9AAB" stroke-width="2.6" fill="none"/></svg>';
let pathMode=false,visitListened=false,claimFailed=false,pathSpeed='slow',audioStage=0,srcSeq=0,wallet=null;
const STAR_SVG=on=>`<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21.1l1.5-7L2 9.3l7-.8z" fill="${on?'#FFC83D':'#fff'}" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
async function fetchSelfStories(){
 try{const code=accessCode();if(!code)return;const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),6000);
  let r;try{r=await fetch('/api/read2lead-self-stories?code='+encodeURIComponent(code),{credentials:'same-origin',signal:ctl.signal});}finally{clearTimeout(timer);}
  if(!r.ok)return;const j=await r.json();if(!j||j.ok!==true||!Array.isArray(j.ready))return;
  selfReady=new Set(j.ready.filter(x=>typeof x==='string'));selfMine=j.mine&&typeof j.mine==='object'?j.mine:{};
  selfDay=j.day&&Number.isFinite(Number(j.day.paid))?{paid:Math.max(0,Number(j.day.paid)),cap:Number(j.day.cap)>0?Number(j.day.cap):200}:null;selfOk=true;
 }catch{selfOk=false;selfReady=new Set();selfMine={};selfDay=null;}
}
function renderPlayDay(){
 const line=$('path-day');if(!selfDay){line.textContent='';return;}
 line.textContent=selfDay.paid>=selfDay.cap?`Hôm nay con đã nhận đủ ${selfDay.cap} 💎. Con vẫn chơi và nghe tiếp được nhé!`:`Hôm nay con đã nhận ${selfDay.paid}/${selfDay.cap} 💎`;
}
/* What this visit knows about the story: the server's `mine[story]` plus "listened on this visit" (so a failed claim never blocks station 2 now). */
/* "listened, but the 10💎 claim did not go through": remembered for this tab only, so the next station stays open when the child comes back from a game (the server has not heard it). */
const vlKey=id=>'r2l_vl:'+id;
/* The note belongs to ONE child: its value is that child's access code (trimmed, upper case, the same on the game page), so another child in the same tab never inherits it. */
const vlWho=()=>String(accessCode()||'').trim().toUpperCase();
const vlGet=id=>{try{const who=vlWho();return !!who&&sessionStorage.getItem(vlKey(id))===who;}catch{return false;}};
const vlSet=id=>{try{const who=vlWho();if(who)sessionStorage.setItem(vlKey(id),who);}catch{/* optional */}};
const vlClear=id=>{try{if(vlGet(id))sessionStorage.removeItem(vlKey(id));}catch{/* optional */}};
function pathMine(){const id=selected&&selected.id,m={...(id&&selfMine[id]&&typeof selfMine[id]==='object'?selfMine[id]:{})};if(visitListened)m.listened=true;return m;}
const gamePays=best=>best>=3?15:best>=2?10:0;
function paintWallet(){const chip=$('path-wallet');chip.hidden=!(pathMode&&Number.isFinite(wallet));if(!chip.hidden)$('path-wallet-n').textContent=String(Math.trunc(wallet));}
function renderPath(){
 const id=selected&&selected.id;if(!pathMode||!id)return;
 const st=pathStations(pathMine());$('path-count').textContent=st.done+'/5 trạm';$('path-listen').classList.toggle('btn-sun',!st.rows[0].done);
 $('path-rows').replaceChildren(...st.rows.map(r=>{
  const meta=PATH_META[r.id],li=el('li'),lock=r.state==='lock',tag=lock||r.id==='listen'?'div':'a';
  const row=el(tag,'st '+r.state);row.dataset.station=r.id;row.dataset.state=r.state;
  if(tag==='a'){const q=new URLSearchParams({story:id,play:r.id});if(bootCode)q.set('code',bootCode);row.href='/read2lead/homework?'+q.toString();}
  const dot=el('span','st-dot',meta.icon);dot.setAttribute('aria-hidden','true');
  const tx=el('div','st-tx'),t=el('div','st-t'),name=el('span','',meta.title);if(r.id!=='listen')name.lang='en';t.append(`${r.n} · `,name);tx.append(t,el('div','st-s',meta.vi));
  const go=el('div','st-go');
  if(lock)go.innerHTML=LOCK_SVG;
  else if(r.state==='done'){const raw=selfMine[id]&&typeof selfMine[id]==='object'?selfMine[id]:{},rw=raw.wake&&typeof raw.wake==='object'?raw.wake:{};
   /* a payout label only for what was really paid: a failed listen claim or a retell passed without a voice (runs 0) pays nothing */
   const pay=r.id==='pic'||r.id==='boss'||r.id==='fix_mem'?gamePays(r.best):r.id==='wake'?(Number(rw.runs)>=1?10:0):(raw.listened===true||(raw.listened===undefined&&Number(raw.listens)>0)?10:0);
   const box=el('div','st-res');
   if(r.best){const s=el('span','play-stars');s.setAttribute('role','img');s.setAttribute('aria-label',r.best+' sao');s.innerHTML=[1,2,3].map(k=>STAR_SVG(r.best>=k)).join('');box.append(s);}
   const dayFull=!!selfDay&&selfDay.paid>=selfDay.cap;   /* a full day pays nothing more: no "+n💎" promised on any row */
   box.append(el('div','st-gem',(pay&&!dayFull?'+'+pay+'💎 ':'')+'✓'));go.append(box);
   if(r.id==='wake'&&!pay)go.append(el('span','btn btn-sun btn-sm','Kể lại'));}
  else if(r.id==='listen'){const b=el('button','btn btn-sun btn-sm','Nghe');b.type='button';b.dataset.act='listen';go.append(b);}
  else{if(r.best){const s=el('span','play-stars');s.setAttribute('role','img');s.setAttribute('aria-label',r.best+' sao');s.innerHTML=[1,2,3].map(k=>STAR_SVG(r.best>=k)).join('');go.append(s);}
   go.append(el('span','btn btn-sun btn-sm',r.id==='wake'?'Kể':r.plays>0?'Chơi lại':'Chơi'));}
  row.append(dot,tx,go);li.append(row);return li;}));
 renderPlayDay();
}
/* The page layout of a story: a path story (ready + code) or exactly today's page. */
function setPathMode(on){
 pathMode=on;const reader=$('reader');reader.classList.toggle('is-path',on);document.body.classList.toggle('path-open',on);
 for(const [id,hide] of [['path-top',!on],['path-card',!on],['path',!on]])$(id).hidden=hide;
 reader.querySelector('.reader-heading').hidden=on;reader.querySelector('.audio-panel').hidden=on;$('finish').hidden=on;$('reader-layout').hidden=on;
 if(on)$('path-card').append($('paper-panel'));else $('reader-layout').prepend($('paper-panel'));
 if(!on){const pic=$('path-pic');pic.removeAttribute('src');$('path-bar').hidden=true;$('path-note').textContent='';$('path-done').hidden=true;$('path-say').hidden=true;$('path-wallet').hidden=true;}
}
const selfAudioUrl=name=>'/api/read2lead-self-asset?code='+encodeURIComponent(accessCode())+'&story='+encodeURIComponent(selected.id)+'&name='+name;
function pathSrc(){return audioStage===0?selfAudioUrl(pathSpeed==='slow'?'a85.mp3':'a100.mp3'):audioStage===1&&selected.audio[0]?selected.audio[0]:'';}
function pathLabel(){const mid=audio.currentTime>0&&!audio.ended&&!!audio.getAttribute('src');$('path-listen-label').textContent=!audio.paused&&!audio.ended?'Dừng':mid?'Nghe tiếp':'Nghe truyện';}
/* The sound loads on the first tap only. Failure ladder: the story's own two files, then the library's recording, then after 60 s "Con đọc xong rồi!". */
function onPathAudioError(tok){
 if(!pathMode||!selected||tok!==srcSeq)return;srcSeq++;
 if(audioStage===0&&selected.audio[0]){audioStage=1;const t=srcSeq;audio.src=selected.audio[0];audio.play().catch(()=>{if(audio.error)onPathAudioError(t);});return;}
 audioStage=2;audio.removeAttribute('src');audio.load();$('path-note').textContent='Chưa nghe được truyện. Con đọc theo sách nhé!';armFallback();pathLabel();
}
async function pathToggle(){
 if(!pathMode||!selected)return;
 if(!audio.paused){audio.pause();return;}
 if(!audio.getAttribute('src')){const s=pathSrc();if(!s){onPathAudioError(srcSeq);return;}audio.src=s;}
 $('path-note').textContent='';const t=srcSeq;
 try{await audio.play();}catch{if(audio.error)onPathAudioError(t);}
 pathLabel();
}
function setPathSpeed(v){
 if(v===pathSpeed)return;const d=audio.duration,ratio=d>0?audio.currentTime/d:0,was=!audio.paused;pathSpeed=v;
 for(const b of $('path-speed').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.v===v));
 if(audioStage===0&&audio.getAttribute('src')){
  audio.pause();audio.src=selfAudioUrl(v==='slow'?'a85.mp3':'a100.mp3');
  audio.addEventListener('loadedmetadata',()=>{if(Number.isFinite(audio.duration)&&ratio>0)audio.currentTime=ratio*audio.duration;if(was)audio.play().catch(()=>{});},{once:true});audio.load();
 }
}
function onPathEnded(){
 const d=audio.duration,real=!Number.isFinite(d)||!(d>0)||playedSincePay>=d*REPLAY_SHARE;pathLabel();$('path-fill').style.width='100%';
 if(finishBusy)return;
 if(!finishDone){claimListen();return;}
 if(real){finishDone=false;playedSincePay=0;finishOpen=false;say('');claimListen();}
}
function fmtTime(sec){const s=Math.max(0,Math.round(Number(sec)||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function setFinish(enabled,text){finishBtn.disabled=!enabled;finishLabel.textContent=text;if(pathMode){const b=$('path-done');b.hidden=!enabled;b.textContent=claimFailed?'Thử lại':text;}}
function say(text,kind){const box=pathMode?$('path-say'):finishResult;box.textContent=text;box.hidden=!text;if(kind)box.dataset.kind=kind;else delete box.dataset.kind;}
function resetFinish(){$('next-story').classList.remove('is-primary');stalled=false;clearStall();clearTimeout(finishTimer);finishTimer=0;finishOpen=false;finishBusy=false;finishDone=false;claimFailed=false;playedSincePay=0;lastTime=0;listenStatus.hidden=true;listenStatus.textContent='';say('');setFinish(false,'Nghe hết truyện để nhận thưởng');}
function openFinish(){if(finishOpen||!selected)return;finishOpen=true;clearTimeout(finishTimer);finishTimer=0;setFinish(!finishDone,finishDone?'Đã nhận thưởng':pathMode&&(audioStage===2||stalled)?'Con đọc xong rồi!':'Con nghe xong rồi!');}
function armFallback(){clearTimeout(finishTimer);const id=selected&&selected.id;finishTimer=setTimeout(()=>{if(selected&&selected.id===id)openFinish();},FINISH_FALLBACK_MS);}
audio.addEventListener('ended',()=>{if(pathMode){onPathEnded();return;}listenStatus.textContent=Number.isFinite(audio.duration)&&audio.duration>0?'Đã nghe hết · '+fmtTime(audio.duration):'Đã nghe hết';listenStatus.hidden=false;const realPlay=!Number.isFinite(audio.duration)||!(audio.duration>0)||playedSincePay>=audio.duration*REPLAY_SHARE;
 if(selfOk&&finishDone&&!finishBusy&&realPlay){finishDone=false;playedSincePay=0;finishOpen=false;say('');}openFinish();});
audio.addEventListener('timeupdate',()=>{const t=audio.currentTime||0,d=t-lastTime;if(d>0&&d<2)playedSincePay+=d;lastTime=t;});
for(const name of ['seeked','play','loadedmetadata'])audio.addEventListener(name,()=>{lastTime=audio.currentTime||0;});
audio.addEventListener('error',()=>{if(pathMode){onPathAudioError(srcSeq);return;}if(audio.getAttribute('src'))armFallback();});
/* A sound that stalls for ever without an error: 60 s with no movement after the child asked to play offers "Con đọc xong rồi!" (no claim by itself; the sound is left alone). */
const STALL_MS=60000;let stallTimer=0,stalled=false;
function clearStall(){clearTimeout(stallTimer);stallTimer=0;}
function armStall(){
 clearStall();if(!pathMode||audio.paused||audio.ended||finishDone)return;
 const id=selected&&selected.id,t=srcSeq;
 stallTimer=setTimeout(()=>{stallTimer=0;if(pathMode&&selected&&selected.id===id&&t===srcSeq&&!audio.paused&&!audio.ended&&!finishDone&&!finishBusy){stalled=true;openFinish();}},STALL_MS);
}
for(const name of ['play','pause','playing'])audio.addEventListener(name,()=>{if(pathMode){pathLabel();if(name!=='pause')$('path-bar').hidden=false;if(name==='pause')clearStall();else armStall();}});
audio.addEventListener('timeupdate',()=>{if(pathMode&&!audio.paused)armStall();});
audio.addEventListener('error',clearStall);
audio.addEventListener('timeupdate',()=>{if(!pathMode)return;const d=audio.duration,p=d>0?Math.min(100,Math.round(100*(audio.currentTime||0)/d)):0;$('path-fill').style.width=p+'%';$('path-bar').setAttribute('aria-valuenow',String(p));});
/* The claim of the 10 diamonds: the finish button on a plain page, by itself at the end of the sound on a path page ("Thử lại" if it failed). */
async function claimListen(){
 if(finishBusy||!selected)return;const code=accessCode();
 if(!code){say('Con mở link riêng của con ở trang nhà để nhận kim cương nhé. Con vẫn đọc và nghe được.');return;}
 const id=selected.id,gen=generation,stale=()=>gen!==generation||!selected||selected.id!==id;
 finishBusy=true;finishBtn.disabled=true;setFinish(false,'Đang gửi…');say('');
 const failed=text=>{if(stale())return;say(text);finishBusy=false;if(pathMode){claimFailed=true;visitListened=true;vlSet(id);}setFinish(true,'Con nghe xong rồi!');if(pathMode)renderPath();};
 try{
  const response=await fetch('/api/read2lead-library-complete',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({code,story_id:id})});
  let body=null;try{body=await response.json();}catch{body=null;}
  if(!response.ok||!body||body.ok===false){failed(/[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(body&&body.message||'')?body.message:'Chưa gửi được. Con bấm thử lại nhé, truyện của con vẫn ở đây.');return;}
  vlClear(id);
  const paid=Number(body.diamonds_awarded)>0?Math.trunc(Number(body.diamonds_awarded)):0;
  /* what the server now knows is kept for this library visit even if the child has already left the story (a late answer never writes into another story's screen) */
  if(selfOk&&selfDay){selfDay.paid=body.daily_limit_reached?selfDay.cap:Math.min(selfDay.cap,selfDay.paid+paid);}
  if(selfOk){const m=selfMine[id]&&typeof selfMine[id]==='object'?selfMine[id]:(selfMine[id]={});m.listened=true;m.listens=(Number(m.listens)||0)+1;}
  if(Number.isFinite(Number(body.diamonds)))wallet=Number(body.diamonds);
  if(stale())return;
  claimFailed=false;finishDone=true;finishBusy=false;playedSincePay=0;$('next-story').classList.add('is-primary');
  const parts=[];
  if(body.daily_limit_reached)parts.push(selfOk?'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!':(body.message||'Hôm nay con đã nhận đủ kim cương nghe truyện. Mai nghe tiếp nhé!'));
  else if(body.already_completed&&!paid)parts.push('Con đã nhận thưởng truyện này rồi. Giỏi lắm!');
  else if(paid>0)parts.push('+'+paid+' kim cương! Giỏi lắm!');
  if(selfOk&&selfDay)renderPlayDay();
  if(Number.isInteger(body.door_opened)&&document.documentElement.getAttribute('data-season')==='christmas')parts.push('Mở cửa '+body.door_opened+' của Lịch Giáng sinh!');
  say(parts.join(' ')||'Giỏi lắm!',body.daily_limit_reached?'':'ok');
  setFinish(false,'Đã nhận thưởng');finishBtn.disabled=true;
  if(pathMode){paintWallet();renderPath();}
 }catch{failed('Mất kết nối. Con bấm thử lại nhé, truyện của con vẫn ở đây.');}
}
finishBtn.onclick=()=>{if(finishBtn.disabled)return;void claimListen();};
$('path-done').onclick=()=>{void claimListen();};
$('path-listen').onclick=()=>{void pathToggle();};
$('path-back').onclick=()=>{const id=selected?.id;leaveReader();document.querySelector(`[data-story="${id}"]`)?.focus();};
$('path-speed').onclick=e=>{const b=e.target.closest('button');if(b&&b.dataset.v)setPathSpeed(b.dataset.v);};
$('path-rows').addEventListener('click',e=>{if(e.target.closest('[data-act="listen"]'))void pathToggle();});
$('path-pic').onerror=()=>{$('path-pic').hidden=true;};
function stopAudio(){audio.pause();audio.removeAttribute('src');audio.load();}
function updateUrl(){const u=new URL(location.href);u.search='';if(selected)u.searchParams.set('story',selected.id);history.replaceState(null,'',u);}
let activeBook='all';
/* Decorative picture tiles only (no story illustration data exists): a small rotating palette, as in the design. */
const TILE_COLOURS=['#4FB868','#3CC8F0','#E3F1FA','#FFE7A8'];
const TILE_ART=[
 '<path d="M20 80 l20 -60 20 60z M60 80 l18 -50 18 50z" fill="#237A41" stroke="#17324D" stroke-width="3"/>',
 '<path d="M10 25 q30 -30 55 0 q-25 30 -55 0z M65 25 l12 -12 v24z" fill="#FF7A3D" stroke="#17324D" stroke-width="3" stroke-linejoin="round"/><circle cx="24" cy="22" r="3" fill="#17324D"/>',
 '<path d="M10 40 q-6 -22 18 -22 q6 -16 26 -10 q22 -4 24 18 q12 4 4 14z" fill="#fff" stroke="#17324D" stroke-width="3" stroke-linejoin="round"/>',
 '<ellipse cx="28" cy="32" rx="18" ry="12" fill="#C9D3DE" stroke="#17324D" stroke-width="3"/><circle cx="16" cy="18" r="6" fill="#C9D3DE" stroke="#17324D" stroke-width="3"/><ellipse cx="64" cy="32" rx="18" ry="12" fill="#E8A06B" stroke="#17324D" stroke-width="3"/><circle cx="76" cy="18" r="6" fill="#E8A06B" stroke="#17324D" stroke-width="3"/>'];
/* Tile art is CSS only: one stylesheet rule per picture (4 rules), so a card is a plain div with no SVG node of its own (was an inline SVG per card x 1,095). */
const TILE_CLASS=TILE_ART.map((_,n)=>`pic-${n}`);
{const st=document.createElement('style');st.textContent=TILE_ART.map((a,n)=>`.story-card .pic.pic-${n}{background-image:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">${a}</svg>`)}");background-repeat:no-repeat;background-position:center;background-size:70% 70%}`).join('\n');document.head.append(st);}
/* Two drawings of the same scene: a wide strip (phone/tablet, 330x150) and the mock's near-square one (112x112) for the
   1100px+ side card (240 x ~258). One wide drawing sliced into that portrait box cut off the sun and half the cloud. */
const SCENE_ART_WIDE='<svg class="art-wide" aria-hidden="true" viewBox="0 0 112 112" preserveAspectRatio="xMidYMid slice"><circle cx="82" cy="30" r="16" fill="#FFD95A"/><ellipse cx="34" cy="38" rx="20" ry="8" fill="#fff"/><path d="M30 56 q6 -6 12 0 q6 -6 12 0" stroke="#17324D" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M0 84 C30 66 60 80 112 70 L112 112 L0 112Z" fill="#4FB868"/></svg>';
const SCENE_ART=SCENE_ART_WIDE+'<svg class="art-strip" aria-hidden="true" viewBox="0 0 330 150" preserveAspectRatio="xMidYMid slice"><circle cx="260" cy="44" r="24" fill="#FFD95A"/><ellipse cx="80" cy="50" rx="40" ry="14" fill="#fff"/><path d="M150 76 q12 -12 24 0 q12 -12 24 0" stroke="#17324D" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M0 116 C70 94 150 112 230 100 C290 92 320 100 330 98 L330 150 L0 150Z" fill="#4FB868"/></svg>';
const ARROW='<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6" stroke="#17324D" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
let activeCollection='all';
/* The catalogue has 3 collections x 12 books, so the chips are two steps: "Tất cả các quyển" + one chip per Bộ,
   then (once a Bộ is chosen) one "Quyển N" chip per book in it. Every book stays reachable, as with the old selects. */
/* Homework v2 (hw2-library-390): the page opens on ONE book. Row 1 = the Bộ chips + "Tìm truyện"; row 2 = that Bộ's "Quyển N" chips.
   First visit: Bộ 1 · Quyển 1. After that: the book last opened (localStorage r2l_lib_last_book, always in try/catch).
   "Tìm truyện" (the dashed chip) searches every book. The pure helpers sit between the markers so tests can load them without the DOM. */
const LAST_BOOK_KEY='r2l_lib_last_book';
/*pure:start*/
function pickStartBook(books,storedId){
 if(!Array.isArray(books)||!books.length)return null;
 const stored=storedId&&books.find(b=>b.id===storedId);if(stored)return stored;
 const sorted=[...books].sort((a,b)=>(a.collection-b.collection)||(a.month-b.month));
 return sorted.find(b=>Number(b.collection)===1&&Number(b.month)===1)||sorted[0];
}
function bookChips(books,activeId,searching){
 const sets=[...new Set(books.map(b=>b.collection))].sort((a,b)=>a-b),active=books.find(b=>b.id===activeId),activeSet=active?active.collection:null;
 const rows=sets.map(c=>({text:`Bộ ${c}`,on:!searching&&c===activeSet,set:c}));
 const quyen=activeSet===null?[]:books.filter(b=>b.collection===activeSet).sort((a,b)=>a.month-b.month).map(b=>({text:`Quyển ${b.month}`,on:!searching&&b.id===activeId,id:b.id}));
 return {sets:rows,books:quyen};
}
/*pure:end*/
let searching=false;
function rememberBook(id){try{localStorage.setItem(LAST_BOOK_KEY,id);}catch{/* private mode: the next visit just opens Bộ 1 · Quyển 1 */}}
function storedBook(){try{return localStorage.getItem(LAST_BOOK_KEY)||'';}catch{return '';}}
function chipButton(o,go,pressed){const t=el('button','tab',o.text);t.type='button';t.setAttribute('aria-pressed',String(pressed===undefined?o.on:pressed));t.onclick=go;return t;}
function listBooks(){
 const {sets,books}=bookChips(catalogue.books,activeBook==='all'?'':activeBook,searching);
 const setBar=$('set-filters'),bar=$('book-filters'),keepIn=document.activeElement&&(setBar.contains(document.activeElement)||bar.contains(document.activeElement))?document.activeElement.textContent:null;
 const choose=id=>{searching=false;activeBook=id;activeCollection=String(catalogue.books.find(b=>b.id===id).collection);$('find-box').hidden=true;$('search').value='';rememberBook(id);listBooks();listStories();};
 const setChips=sets.map(s=>chipButton(s,()=>choose(catalogue.books.filter(b=>b.collection===s.set).sort((a,b)=>a.month-b.month)[0].id)));
 const find=chipButton({text:'Tìm truyện'},()=>{searching=true;activeBook='all';activeCollection='all';$('find-box').hidden=false;listBooks();listStories();$('search').focus();},searching);find.classList.add('tab-dashed');
 setBar.replaceChildren(...setChips,find);
 bar.replaceChildren(...books.map(b=>chipButton(b,()=>choose(b.id))));bar.hidden=searching||!books.length;
 if(keepIn!==null)[...setBar.children,...bar.children].find(b=>b.textContent===keepIn)?.focus({preventScroll:true});
}
/* role="toolbar": Left/Right (Up/Down) + Home/End move focus between the chips; Tab order unchanged. */
for(const barId of ['set-filters','book-filters'])$(barId).addEventListener('keydown',e=>{
 if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;
 const b=[...$(barId).querySelectorAll('button')],at=b.indexOf(document.activeElement);if(at<0)return;e.preventDefault();
 b[e.key==='Home'?0:e.key==='End'?b.length-1:(e.key==='ArrowLeft'||e.key==='ArrowUp')?(at-1+b.length)%b.length:(at+1)%b.length].focus();
});
/* "Truyện hôm nay": one readable story per calendar day, the same all day (stories that have pages; audio preferred). */
let assignedTitle='';
/* The child's CURRENT assigned story (progress current_pack, read-only) — "Truyện hôm nay" when it is in the catalogue. */
async function fetchAssignedTitle(){
 try{let c='';try{c=new URLSearchParams(location.search).get('code')||sessionStorage.getItem('r2l_access_code')||'';}catch{}
  const r=await fetch('/api/read2lead-progress'+(c?'?code='+encodeURIComponent(c):''),{credentials:'same-origin'});if(!r.ok)return '';
  const j=await r.json();{const d=j?.read2lead_state?.diamonds??j?.progress?.diamonds;if(Number.isFinite(Number(d)))wallet=Number(d);}return String(j?.progress?.current_pack?.story_title||'').trim().toLowerCase();}catch{return '';}
}
function todayStory(){
 const assigned=assignedTitle&&catalogue.stories.find(s=>s.pages.length&&s.title.trim().toLowerCase()===assignedTitle);if(assigned)return assigned;
 const pick=list=>{const readable=list.filter(s=>s.pages.length);return readable.filter(s=>s.audio.length).length?readable.filter(s=>s.audio.length):readable;};
 /* R2L-SELF-READ: when the ready list is available, today's story comes from stories that have games (an assigned story still wins above); otherwise exactly as before */
 let pool=selfOk&&selfReady.size?pick(catalogue.stories.filter(s=>selfReady.has(s.id))):[];
 if(!pool.length)pool=pick(catalogue.stories);
 if(!pool.length)return null;const now=new Date(),day=Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/864e5);return pool[day%pool.length];
}
function storyTags(s){const box=el('div','tags');box.append(el('span',s.audio.length?'tag':'tag tag-white',s.audio.length?'Có bài nghe':'Chưa có bài nghe'));if(!s.pages.length)box.append(el('span','tag tag-white','Chưa có trang truyện'));if(selfOk&&selfReady.has(s.id))box.append(el('span','tag tag-game','Có trò chơi'));return box;}
function renderToday(){
 const s=todayStory(),box=$('today');if(!s){box.hidden=true;return;}
 const scene=el('div','scene');scene.innerHTML=SCENE_ART;scene.append(el('span','tag tag-sun','Truyện hôm nay'));
 const body=el('div','today-body'),title=el('span','d t-2',s.title);title.lang='en';
 const cta=el('a','btn btn-sun btn-w r2l-m-ring','Đọc và nghe ');cta.href='?story='+s.id;cta.dataset.story=s.id;cta.dataset.design='lib.primary';cta.insertAdjacentHTML('beforeend',ARROW);
 cta.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();openStory(s.id);};
 body.append(title,el('span','b-m',`${label(catalogue.books.find(b=>b.id===s.bookId))} · Bài ${s.number}`),storyTags(s),cta);
 box.replaceChildren(scene,body);box.hidden=false;box.dataset.story=s.id;
}
function listStories(){
 const book=activeBook,query=$('search').value.trim().toLocaleLowerCase();
 const stories=catalogue.stories.filter(s=>(book==='all'?(activeCollection==='all'||String(catalogue.books.find(b=>b.id===s.bookId).collection)===activeCollection):s.bookId===book)&&(!query||s.title.toLocaleLowerCase().includes(query)||String(s.number)===query));
 /* the design has no running count (the header already says how many stories there are): only the no-result message shows */
 $('results-count').textContent=stories.length?'':'Chưa tìm thấy câu chuyện. Con thử tên khác nhé.';
 const today=$('today').dataset.story;let rest=stories.filter(s=>s.id!==today||$('today').hidden);
 /* stories with games come first inside the current filter; the book order is kept inside each group */
 if(selfOk&&selfReady.size)rest=[...rest.filter(s=>selfReady.has(s.id)),...rest.filter(s=>!selfReady.has(s.id))];
 $('grid-title').hidden=!rest.length;{const b=book==='all'?null:catalogue.books.find(x=>x.id===book);$('grid-title').textContent=b?`Quyển ${b.month} · ${stories.length} truyện`:'Chọn truyện khác';}
 $('stories-grid').replaceChildren(...rest.map(s=>{const i=Number(s.number||0)+catalogue.books.findIndex(b=>b.id===s.bookId);const a=el('a','card-f story-card');a.href='?story='+s.id;a.dataset.story=s.id;
 const pic=el('div','pic');pic.style.backgroundColor=TILE_COLOURS[i%TILE_COLOURS.length];pic.classList.add(TILE_CLASS[i%TILE_ART.length]);
 const title=el('strong','',s.title);title.lang='en';
 a.append(pic,title,el('span','where',`${activeCollection==='all'?label(catalogue.books.find(b=>b.id===s.bookId)):'Quyển '+catalogue.books.find(b=>b.id===s.bookId).month} · Bài ${s.number}`),storyTags(s));
 a.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();openStory(s.id);};return a;}));
}
function leaveReader(){
 generation++;renderGeneration++;stopAudio();srcSeq++;visitListened=false;setPathMode(false);resetFinish();renderTask?.cancel();loading?.destroy().catch(()=>{});loading=null;pdf=null;selected=null;
 $('reader').hidden=true;$('catalogue').hidden=false;status.textContent='';updateUrl();
}
async function renderPage(){
 if(!pdf||!selected?.pages.length)return;const token=++renderGeneration,doc=pdf,story=selected,index=page;
 if(renderTask){renderTask.cancel();try{await renderTask.promise;}catch{}if(token!==renderGeneration)return;renderTask=null;}
 $('previous-page').disabled=index<=0;$('next-page').disabled=index>=story.pages.length-1;
 $('page-total').textContent=`Trang ${index+1} / ${story.pages.length}`;$('page-status').textContent='Đang mở trang…';$('paper-panel').classList.remove('perr');
 try{
  const source=await doc.getPage(story.pages[index]);if(token!==renderGeneration)return;
  const available=$('canvas-wrap').clientWidth,base=source.getViewport({scale:1}),scale=Math.min(2,devicePixelRatio||1)*available/base.width,viewport=source.getViewport({scale});
  const canvas=$('pdf-page');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.width=available+'px';canvas.dataset.sourcePage=String(story.pages[index]);
  renderTask=source.render({canvasContext:canvas.getContext('2d'),viewport});await renderTask.promise;if(token!==renderGeneration)return;
  $('page-status').textContent=`Trang ${index+1} của câu chuyện đã mở.`;
 }catch(error){if(error.name!=='RenderingCancelledException'&&token===renderGeneration){$('paper-panel').classList.add('perr');$('page-status').textContent='Chưa mở được trang. Con bấm “Mở lại câu chuyện” để thử lại nhé.';}}
}
function chooseAudio(index=0){stopAudio();if(selected?.audio[index]){audio.src=selected.audio[index];audio.hidden=false;$('audio-status').textContent='Bấm phát để nghe câu chuyện này.';}else{audio.hidden=true;$('audio-status').textContent='Chưa tìm thấy bản ghi âm của câu chuyện này trong các tệp đã cung cấp.';if(selected)armFallback();}}
async function openStory(id){
 const story=catalogue.stories.find(s=>s.id===id);if(!story){status.textContent='Không tìm thấy câu chuyện này. Con chọn một bài trong thư viện nhé.';return;}
 const book=catalogue.books.find(b=>b.id===story.bookId),token=++generation;rememberBook(book.id);renderGeneration++;stopAudio();renderTask?.cancel();pdf=null;
 if(loading)await loading.destroy().catch(()=>{});if(token!==generation)return;loading=null;
 selected=story;page=0;
 /* R2L-SELF-PATH: a ready story with a code gets the path page; everything else keeps today's page. The picture starts loading here, together with the scanned page below; the sound waits for a tap. */
 const path=selfOk&&selfReady.has(story.id)&&!!accessCode();visitListened=false;audioStage=0;srcSeq++;pathSpeed='slow';setPathMode(path);resetFinish();
 if(path&&vlGet(story.id)){const m=selfMine[story.id];if(m&&(m.listened===true||(m.listened===undefined&&Number(m.listens)>0)))vlClear(story.id);else{visitListened=true;claimFailed=true;setFinish(true,'Con nghe xong rồi!');}}
 $('reader').hidden=false;$('catalogue').hidden=true;$('story-title').textContent=story.title;$('story-location').textContent=`${label(book)} · Bài ${story.number}`;
 if(path){
  $('path-title').textContent=story.title;const pic=$('path-pic');pic.hidden=false;pic.src=selfAudioUrl('pic.jpg');
  for(const b of $('path-speed').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.v==='slow'));
  $('path-fill').style.width='0%';$('path-bar').hidden=true;$('path-note').textContent='';pathLabel();paintWallet();renderPath();$('path-title').focus({preventScroll:true});
 }else $('story-title').focus({preventScroll:true});
 $('audio-variant').replaceChildren(...story.audio.map((_,i)=>new Option(i?`Bản ghi ${i+1}`:'Bản ghi chính',String(i))));$('audio-variants').hidden=story.audio.length<2;if(!path)chooseAudio();
 $('paper-content').hidden=!story.pages.length;$('missing-pages').hidden=!!story.pages.length;
 $('page-status').textContent='';$('paper-panel').classList.remove('perr');$('pdf-page').width=0;$('pdf-page').removeAttribute('data-source-page');updateUrl();
 const siblings=catalogue.stories.filter(s=>s.bookId===book.id),position=siblings.findIndex(s=>s.id===id);
 for(const [button,offset] of [['previous-story',-1],['next-story',1]]){const target=siblings[position+offset];$(button).disabled=!target;$(button).onclick=()=>{if(target)openStory(target.id);};}
 /* a path story shows no line over the sky (dark on dark at Christmas, and it pushed the page down): its errors go inside the card instead */
 status.textContent=story.pages.length&&!path?'Đang mở câu chuyện…':'';if(!story.pages.length)return;
 // Small pieces on purpose: the scans are 23-48 MB and pdf.js reads a small record beside every page before showing the first one; at 10 Mbit/s, 512 KB pieces took 30 s and 32 MB, 32 KB took 7 s and 3 MB.
 try{loading=getDocument({url:book.pdf,disableAutoFetch:true,disableStream:true,rangeChunkSize:32768,isEvalSupported:false,useWasm:false,standardFontDataUrl:'/read2lead/library-assets/pdfjs/standard_fonts/',cMapUrl:'/read2lead/library-assets/pdfjs/cmaps/',cMapPacked:true});const doc=await loading.promise;if(token!==generation)return;pdf=doc;status.textContent='';await renderPage();}
 catch{if(token===generation){const msg='Chưa mở được câu chuyện. Con bấm “Mở lại câu chuyện” để thử lại nhé.';if(path){$('paper-panel').classList.add('perr');$('page-status').textContent=msg;}else status.textContent=msg;}}
}
$('search').oninput=()=>{if(!searching&&$('search').value.trim()){searching=true;activeBook='all';activeCollection='all';listBooks();}listStories();};
$('back-library').onclick=()=>{const id=selected?.id;leaveReader();document.querySelector(`[data-story="${id}"]`)?.focus();};
$('previous-page').onclick=()=>{if(page>0){page--;renderPage();}};$('next-page').onclick=()=>{if(selected&&page<selected.pages.length-1){page++;renderPage();}};
$('retry-story').onclick=()=>{if(selected)openStory(selected.id);};$('audio-variant').onchange=()=>chooseAudio(Number($('audio-variant').value));
audio.onerror=()=>{$('audio-status').textContent='Chưa phát được bài nghe. Con bấm “Mở lại câu chuyện” để thử lại nhé.';};
window.addEventListener('pagehide',()=>{audio.pause();loading?.destroy().catch(()=>{});});document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause();});
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>renderPage(),200);});
try{const response=await fetch('/api/read2lead-library');if(!response.ok)throw Error();catalogue=await response.json();if(!catalogue.stories?.length)throw Error();const summary=`${catalogue.counts.stories.toLocaleString('vi-VN')} câu chuyện · ${catalogue.counts.books} quyển sách`;$('library-summary').textContent=summary;$('library-summary-lab').textContent=summary;[assignedTitle]=await Promise.all([fetchAssignedTitle(),fetchSelfStories()]);const start=pickStartBook(catalogue.books,storedBook());if(start){activeCollection=String(start.collection);activeBook=start.id;}renderToday();listBooks();listStories();const q=new URLSearchParams(location.search);if(q.has('story')){const s=catalogue.stories.find(x=>x.id===q.get('story'));const b=s&&catalogue.books.find(x=>x.id===s.bookId);if(b){activeCollection=String(b.collection);activeBook=b.id;rememberBook(b.id);listBooks();listStories();}await openStory(q.get('story'));}else if(q.has('book')){const book=catalogue.books.find(b=>b.id===q.get('book'));if(book){activeCollection=String(book.collection);activeBook=book.id;rememberBook(book.id);listBooks();listStories();}}}
catch{$('library-summary').textContent='';$('library-summary-lab').textContent='';status.textContent='Chưa mở được thư viện. Con tải lại trang hoặc đăng nhập lại để tiếp tục.';}
