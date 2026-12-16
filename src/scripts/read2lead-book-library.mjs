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
const SELF_GAMES=[{id:'pic',icon:'👂',title:'Which picture?',vi:'Nghe câu, chọn đúng tranh'},{id:'boss',icon:'⚔️',title:'Boss Battle',vi:'Trả lời câu hỏi về truyện'},{id:'fix_mem',icon:'🧠',title:'Fix the Story',vi:'Tìm từ sai, không có tiếng: nhớ truyện nhé!'}];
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
 const line=$('play-day');if(!selfDay){line.textContent='';return;}
 line.textContent=selfDay.paid>=selfDay.cap?`Hôm nay con đã nhận đủ ${selfDay.cap} 💎. Con vẫn chơi và nghe tiếp được nhé!`:`Hôm nay con đã nhận ${selfDay.paid}/${selfDay.cap} 💎 từ tự đọc.`;
}
function renderPlay(){
 const card=$('play-card'),id=selected&&selected.id;
 if(!selfOk||!id||!selfReady.has(id)||!accessCode()){card.hidden=true;return;}
 const got=selfMine[id]||{};
 card.querySelector('ul').replaceChildren(...SELF_GAMES.map((g,i)=>{
  const best=Math.max(0,Math.min(3,Math.trunc(Number(got[g.id]&&typeof got[g.id]==='object'?got[g.id].best:got[g.id])||0)));
  const q=new URLSearchParams({story:id,play:g.id});if(bootCode)q.set('code',bootCode);
  const li=el('li'),a=el('a','play-row'+(best?'':' now'));a.href='/read2lead/homework?'+q.toString();a.dataset.game=g.id;
  const ic=el('span','play-ic',g.icon);ic.setAttribute('aria-hidden','true');
  const tx=el('div','play-tx'),b=el('b','',`${i+1} · ${g.title}`);b.lang='en';tx.append(b,el('small','',g.vi));
  const go=el('div','play-go');
  if(best){const st=el('span','play-stars');st.setAttribute('role','img');st.setAttribute('aria-label',best+' sao');st.innerHTML=[1,2,3].map(k=>STAR_SVG(best>=k)).join('');go.append(st);}
  go.append(el('span','btn btn-sun btn-sm',best?'Chơi lại':'Chơi'));a.append(ic,tx,go);li.append(a);return li;}));
 renderPlayDay();card.hidden=false;
}
function fmtTime(sec){const s=Math.max(0,Math.round(Number(sec)||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function setFinish(enabled,text){finishBtn.disabled=!enabled;finishLabel.textContent=text;}
function say(text,kind){finishResult.textContent=text;finishResult.hidden=!text;if(kind)finishResult.dataset.kind=kind;else delete finishResult.dataset.kind;}
function resetFinish(){$('next-story').classList.remove('is-primary');clearTimeout(finishTimer);finishTimer=0;finishOpen=false;finishBusy=false;finishDone=false;playedSincePay=0;lastTime=0;listenStatus.hidden=true;listenStatus.textContent='';say('');setFinish(false,'Nghe hết truyện để nhận thưởng');}
function openFinish(){if(finishOpen||!selected)return;finishOpen=true;clearTimeout(finishTimer);finishTimer=0;setFinish(!finishDone,finishDone?'Đã nhận thưởng':'Con nghe xong rồi!');}
function armFallback(){clearTimeout(finishTimer);const id=selected&&selected.id;finishTimer=setTimeout(()=>{if(selected&&selected.id===id)openFinish();},FINISH_FALLBACK_MS);}
audio.addEventListener('ended',()=>{listenStatus.textContent=Number.isFinite(audio.duration)&&audio.duration>0?'Đã nghe hết · '+fmtTime(audio.duration):'Đã nghe hết';listenStatus.hidden=false;const realPlay=!Number.isFinite(audio.duration)||!(audio.duration>0)||playedSincePay>=audio.duration*REPLAY_SHARE;
 if(selfOk&&finishDone&&!finishBusy&&realPlay){finishDone=false;playedSincePay=0;finishOpen=false;say('');}openFinish();});
audio.addEventListener('timeupdate',()=>{const t=audio.currentTime||0,d=t-lastTime;if(d>0&&d<2)playedSincePay+=d;lastTime=t;});
for(const name of ['seeked','play','loadedmetadata'])audio.addEventListener(name,()=>{lastTime=audio.currentTime||0;});
audio.addEventListener('error',()=>{if(audio.getAttribute('src'))armFallback();});
finishBtn.onclick=async()=>{
 if(finishBtn.disabled||finishBusy||!selected)return;const code=accessCode();
 if(!code){say('Con mở link riêng của con ở trang nhà để nhận kim cương nhé. Con vẫn đọc và nghe được.');return;}
 finishBusy=true;finishBtn.disabled=true;setFinish(false,'Đang gửi…');say('');
 try{
  const response=await fetch('/api/read2lead-library-complete',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({code,story_id:selected.id})});
  let body=null;try{body=await response.json();}catch{body=null;}
  if(!response.ok||!body||body.ok===false){const vi=/[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(body&&body.message||'')?body.message:'Chưa gửi được. Con bấm thử lại nhé, truyện của con vẫn ở đây.';say(vi);finishBusy=false;setFinish(true,'Con nghe xong rồi!');return;}
  finishDone=true;finishBusy=false;playedSincePay=0;$('next-story').classList.add('is-primary');
  const parts=[];
  const paid=Number(body.diamonds_awarded)>0?Math.trunc(Number(body.diamonds_awarded)):0;
  if(body.daily_limit_reached)parts.push(selfOk?'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!':(body.message||'Hôm nay con đã nhận đủ kim cương nghe truyện. Mai nghe tiếp nhé!'));
  else if(body.already_completed&&!paid)parts.push('Con đã nhận thưởng truyện này rồi. Giỏi lắm!');
  else if(paid>0)parts.push('+'+paid+' kim cương! Giỏi lắm!');
  if(selfOk&&selfDay){selfDay.paid=body.daily_limit_reached?selfDay.cap:Math.min(selfDay.cap,selfDay.paid+paid);renderPlayDay();}
  if(Number.isInteger(body.door_opened)&&document.documentElement.getAttribute('data-season')==='christmas')parts.push('Mở cửa '+body.door_opened+' của Lịch Giáng sinh!');
  say(parts.join(' ')||'Giỏi lắm!',body.daily_limit_reached?'':'ok');
  setFinish(false,'Đã nhận thưởng');finishBtn.disabled=true;
 }catch{say('Mất kết nối. Con bấm thử lại nhé, truyện của con vẫn ở đây.');finishBusy=false;setFinish(true,'Con nghe xong rồi!');}
};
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
  const j=await r.json();return String(j?.progress?.current_pack?.story_title||'').trim().toLowerCase();}catch{return '';}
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
 generation++;renderGeneration++;stopAudio();resetFinish();renderTask?.cancel();loading?.destroy().catch(()=>{});loading=null;pdf=null;selected=null;
 $('reader').hidden=true;$('catalogue').hidden=false;status.textContent='';updateUrl();
}
async function renderPage(){
 if(!pdf||!selected?.pages.length)return;const token=++renderGeneration,doc=pdf,story=selected,index=page;
 if(renderTask){renderTask.cancel();try{await renderTask.promise;}catch{}if(token!==renderGeneration)return;renderTask=null;}
 $('previous-page').disabled=index<=0;$('next-page').disabled=index>=story.pages.length-1;
 $('page-total').textContent=`Trang ${index+1} / ${story.pages.length}`;$('page-status').textContent='Đang mở trang…';
 try{
  const source=await doc.getPage(story.pages[index]);if(token!==renderGeneration)return;
  const available=$('canvas-wrap').clientWidth,base=source.getViewport({scale:1}),scale=Math.min(2,devicePixelRatio||1)*available/base.width,viewport=source.getViewport({scale});
  const canvas=$('pdf-page');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.width=available+'px';canvas.dataset.sourcePage=String(story.pages[index]);
  renderTask=source.render({canvasContext:canvas.getContext('2d'),viewport});await renderTask.promise;if(token!==renderGeneration)return;
  $('page-status').textContent=`Trang ${index+1} của câu chuyện đã mở.`;
 }catch(error){if(error.name!=='RenderingCancelledException'&&token===renderGeneration)$('page-status').textContent='Chưa mở được trang. Con bấm “Mở lại câu chuyện” để thử lại nhé.';}
}
function chooseAudio(index=0){stopAudio();if(selected?.audio[index]){audio.src=selected.audio[index];audio.hidden=false;$('audio-status').textContent='Bấm phát để nghe câu chuyện này.';}else{audio.hidden=true;$('audio-status').textContent='Chưa tìm thấy bản ghi âm của câu chuyện này trong các tệp đã cung cấp.';if(selected)armFallback();}}
async function openStory(id){
 const story=catalogue.stories.find(s=>s.id===id);if(!story){status.textContent='Không tìm thấy câu chuyện này. Con chọn một bài trong thư viện nhé.';return;}
 const book=catalogue.books.find(b=>b.id===story.bookId),token=++generation;rememberBook(book.id);renderGeneration++;stopAudio();renderTask?.cancel();pdf=null;
 if(loading)await loading.destroy().catch(()=>{});if(token!==generation)return;loading=null;
 selected=story;page=0;resetFinish();renderPlay();$('reader').hidden=false;$('catalogue').hidden=true;$('story-title').textContent=story.title;$('story-title').focus({preventScroll:true});$('story-location').textContent=`${label(book)} · Bài ${story.number}`;
 $('audio-variant').replaceChildren(...story.audio.map((_,i)=>new Option(i?`Bản ghi ${i+1}`:'Bản ghi chính',String(i))));$('audio-variants').hidden=story.audio.length<2;chooseAudio();
 $('paper-content').hidden=!story.pages.length;$('missing-pages').hidden=!!story.pages.length;
 $('page-status').textContent='';$('pdf-page').width=0;$('pdf-page').removeAttribute('data-source-page');updateUrl();
 const siblings=catalogue.stories.filter(s=>s.bookId===book.id),position=siblings.findIndex(s=>s.id===id);
 for(const [button,offset] of [['previous-story',-1],['next-story',1]]){const target=siblings[position+offset];$(button).disabled=!target;$(button).onclick=()=>{if(target)openStory(target.id);};}
 status.textContent=story.pages.length?'Đang mở câu chuyện…':'';if(!story.pages.length)return;
 // Small pieces on purpose: the scans are 23-48 MB and pdf.js reads a small record beside every page before showing the first one; at 10 Mbit/s, 512 KB pieces took 30 s and 32 MB, 32 KB took 7 s and 3 MB.
 try{loading=getDocument({url:book.pdf,disableAutoFetch:true,disableStream:true,rangeChunkSize:32768,isEvalSupported:false,useWasm:false,standardFontDataUrl:'/read2lead/library-assets/pdfjs/standard_fonts/',cMapUrl:'/read2lead/library-assets/pdfjs/cmaps/',cMapPacked:true});const doc=await loading.promise;if(token!==generation)return;pdf=doc;status.textContent='';await renderPage();}
 catch{if(token===generation)status.textContent='Chưa mở được câu chuyện. Con bấm “Mở lại câu chuyện” để thử lại nhé.';}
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
