// R2L-SELF-PATH: the ONE unlock rule of the library story path (spec SPEC_R2L_SELF_READ.md section 9.2). Pure: no DOM, no storage, no
// network. Input = the `mine[story]` object of GET /api/read2lead-self-stories. Used by the story page (read2lead-book-library.mjs, which
// ships as a standalone asset and carries a verbatim copy of the block between the markers; tests/read2lead-self-path.test.mjs asserts
// the two blocks are identical), by the win pop-up and by the direct-link check of the game page.
// The server does not enforce order: these are screens only. An old server (no `plays`, no `listened`, no `wake`) reads as
// "best > 0 means played once" and "listens > 0 means listened".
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
export const PATH_IDS = ['listen', 'pic', 'boss', 'fix_mem', 'wake'];
export { pathFacts, pathStations, pathIsOpen, pathNextOpen, pathAfterPlay };
