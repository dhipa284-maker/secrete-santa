// Secret Santa game - frontend (GitHub Pages)
// Live mode talks to the Google Apps Script backend (data in Google Sheets).
// Demo mode runs the same game rules (core.js) inside the browser with 3 players.
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const COLORS = ['#b3122b','#11603e','#c76b00','#5b3fa0','#1d6fa5','#a3365f','#2e7d32','#8d5a2b'];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const API = (window.SANTA_API_URL || '').trim();
const pad = n => String(n).padStart(2,'0');
const localToday = () => { const d=new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); };
const fmtDate = s => { const [y,m,d] = String(s).split('-').map(Number); return new Date(y,m-1,d).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}); };
const ls = { get:k=>{ try{ return localStorage.getItem(k); }catch(e){ return null; } }, set:(k,v)=>{ try{ v==null?localStorage.removeItem(k):localStorage.setItem(k,v); }catch(e){} } };
const img = f => !f ? '' : /^data:image\//.test(f) ? f : 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(f) + '&sz=w1600';

// header snow + countdown
$('#snow').innerHTML = Array.from({length:36},()=>{ const s=3+Math.random()*5; return `<i style="left:${Math.random()*100}%;width:${s}px;height:${s}px;animation-duration:${4+Math.random()*6}s;animation-delay:-${Math.random()*8}s"></i>`; }).join('');
(() => { const n=new Date(), d=Math.round((new Date(n.getFullYear(),11,25)-new Date(n.getFullYear(),n.getMonth(),n.getDate()))/864e5), el=$('#count');
  el.innerHTML = d>0?`<b>${d}</b><span>${d===1?'day':'days'} to Dec 25</span>`:d===0?`<b>Today!</b><span>Merry Christmas</span>`:`<b>Done</b><span>See you next Christmas</span>`; })();

let MODE = API ? 'live' : 'demo', token = '', me = null;
const S = { tab:'groups', gid:null, g:null, friends:{friends:[],incoming:[],outgoing:[]}, groups:[], auth:'login' };

// ---------- demo backend: same rules, data kept in this browser tab
const demo = { on:false, giftDay:false, players:[], handle:null };
function startDemo(){
  const tables = {Users:[],Sessions:[],Friends:[],Groups:[],Members:[],Assignments:[],Tasks:[],Reveals:[]};
  const store = {
    all: t => tables[t].map(o=>({...o})),
    insert: (t,o) => { tables[t].push({...o}); },
    update: (t,p,ch) => { tables[t].forEach(o=>{ if(p({...o})) Object.assign(o,ch); }); },
    remove: (t,p) => { tables[t] = tables[t].filter(o=>!p({...o})); }
  };
  let n=0; const year=localToday().slice(0,4);
  const ctx = { now:()=>new Date().toISOString(), today:()=>demo.giftDay?year+'-12-31':localToday(), random:()=>Math.random(),
    id:()=>'d'+(++n), token:()=>'t'+Math.random().toString(36).slice(2), hash:(p,s)=>s+':'+p, saveImage:b=>b };
  const people = [['Arun','#b3122b'],['Priya','#11603e'],['Karthik','#1d6fa5']];
  demo.players = people.map(([name,color],i)=>{ const id='u'+(i+1); tables.Users.push({id,name,username:name.toLowerCase(),pass_hash:'',salt:'',code:'S-DEMO'+(i+1),color,created_at:ctx.now()}); tables.Sessions.push({token:'demo-'+id,user_id:id}); return {id,name,token:'demo-'+id}; });
  [['u1','u2'],['u1','u3'],['u2','u3']].forEach(([a,b])=>tables.Friends.push({id:ctx.id(),from_id:a,to_id:b,status:'accepted'}));
  tables.Groups.push({id:'g1',name:'Trial Santa',admin_id:'u1',status:'lobby',reveal_date:year+'-12-25',created_at:ctx.now()});
  ['u1','u2','u3'].forEach(u=>tables.Members.push({group_id:'g1',user_id:u}));
  demo.handle = SantaCore.create(store, ctx);
  demo.on = true; demo.giftDay = false; MODE = 'demo'; token = 'demo-u1'; S.gid = 'g1'; S.g = null;
  demoBar(); boot();
}
function demoBar(){
  const bar=$('#demobar'); bar.hidden=!demo.on; if(!demo.on) return;
  bar.innerHTML = `<div class="in"><span>DEMO · playing as</span>${demo.players.map(p=>`<button data-as="${p.token}" class="${p.token===token?'on':''}">${esc(p.name)}</button>`).join('')}
    <span class="sp"></span><button id="dGift" class="${demo.giftDay?'on':''}">Gift day: ${demo.giftDay?'ON':'off'}</button><button id="dReset">Restart</button>${API?'<button id="dExit">Exit demo</button>':''}</div>`;
  bar.querySelectorAll('[data-as]').forEach(b=>b.onclick=()=>{ token=b.dataset.as; demoBar(); boot(); });
  $('#dGift').onclick=()=>{ demo.giftDay=!demo.giftDay; demoBar(); refresh(); toast(demo.giftDay?'Jumped to gift day: Santas can reveal now':'Back to today'); };
  $('#dReset').onclick=()=>startDemo();
  const ex=$('#dExit'); if(ex) ex.onclick=()=>{ demo.on=false; MODE='live'; token=ls.get('ss_token')||''; S.gid=null; demoBar(); boot(); };
}

async function api(a, data) {
  const req = {...(data||{}), a, token};
  let j;
  if (MODE==='demo') {
    if(!demo.handle) throw new Error('Start the demo first');
    await new Promise(r=>setTimeout(r,120));
    j = JSON.parse(JSON.stringify(demo.handle(req)));
  } else {
    try { const r = await fetch(API, {method:'POST', body:JSON.stringify(req)}); j = await r.json(); }
    catch (e) { throw new Error('Network problem. Please try again.'); }
  }
  if (j.auth) { token=''; if(MODE==='live') ls.set('ss_token',null); me=null; renderLanding(); }
  if (j.error) throw new Error(j.error);
  return j;
}

function toast(m){ const t=$('#toast'); t.textContent=m; t.classList.add('on'); clearTimeout(toast.t); toast.t=setTimeout(()=>t.classList.remove('on'),3200); }
function modal(html){ $('#mbox').innerHTML=html; $('#modal').classList.add('on'); const f=$('#mbox').querySelector('input,textarea,button'); f&&f.focus(); }
function closeModal(){ $('#modal').classList.remove('on'); $('#mbox').innerHTML=''; }
$('#modal').addEventListener('click',e=>{ if(e.target.id==='modal') closeModal(); });
addEventListener('keydown',e=>{ if(e.key==='Escape') closeModal(); });
function ask(title,text,ok='Yes'){ return new Promise(r=>{ modal(`<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p><div class="btns"><button id="mOk">${esc(ok)}</button><button class="ghost" id="mNo">Cancel</button></div>`); $('#mOk').onclick=()=>{closeModal();r(true)}; $('#mNo').onclick=()=>{closeModal();r(false)}; }); }

const okColor = c => /^#[0-9a-f]{6}$/i.test(c||'') ? c : '#777';
const av = u => `<span class="av" style="background:${okColor(u.color)}">${esc((u.name||'?').trim().charAt(0).toUpperCase())}</span>`;
const chip = u => `<span class="chip">${av(u)}${esc(u.name)}${me&&u.id===me.id?' (you)':''}</span>`;

// ---------- landing: login / create account / demo
function renderLanding(){
  const reg=S.auth==='register';
  const live = API ? `<div class="card">
    <div class="seg"><button class="${!reg?'on':''}" data-auth="login">Login</button><button class="${reg?'on':''}" data-auth="register">Create account</button></div>
    <form id="af" class="stack">
      ${reg?`<div><label for="aname">Your name (friends see this)</label><input id="aname" maxlength="40" required autocomplete="nickname" placeholder="e.g. Arun"></div>`:''}
      <div><label for="auser">Username</label><input id="auser" maxlength="30" required autocomplete="username" autocapitalize="none" placeholder="e.g. arun_k"></div>
      <div><label for="apass">Password</label><input id="apass" type="password" minlength="6" required autocomplete="${reg?'new-password':'current-password'}"></div>
      ${reg?`<div><label>Pick a colour</label><div class="chips" id="acol">${COLORS.map((c,i)=>`<button type="button" class="av" data-c="${c}" aria-label="Colour ${i+1}" style="background:${c};border:3px solid ${i===0?'var(--gold)':'transparent'};padding:0;min-height:0"></button>`).join('')}</div></div>`:''}
      <button id="ago">${reg?'Create account':'Login'}</button>
    </form></div>`
   : `<div class="card"><h3>Online play not set up yet</h3><p class="muted">The site owner needs to paste the Google Apps Script URL into <b>config.js</b>. Until then, try the 3-player demo.</p></div>`;
  $('#app').innerHTML = `<div class="land">${live}
    <div class="card demo-card"><h2>Try a 3-player trial</h2>
      <p>Play the whole game alone in one browser as <b>Arun</b> (host), <b>Priya</b> and <b>Karthik</b>. Switch players from the black bar, shuffle names, give tasks, upload photo proof and jump to gift day to see the reveal.</p>
      <p style="opacity:.85;font-size:14px">Nothing is saved — perfect for showing friends how it works.</p>
      <button id="tryDemo">Start trial game</button></div></div>`;
  $('#tryDemo').onclick=startDemo;
  if(!API) return;
  $('#app').querySelectorAll('[data-auth]').forEach(b=>b.onclick=()=>{ S.auth=b.dataset.auth; renderLanding(); });
  let col=COLORS[0];
  const ac=$('#acol'); if(ac) ac.onclick=e=>{ const b=e.target.closest('[data-c]'); if(!b) return; col=b.dataset.c; ac.querySelectorAll('button').forEach(x=>x.style.borderColor=x===b?'var(--gold)':'transparent'); };
  $('#af').onsubmit=async e=>{ e.preventDefault(); const btn=$('#ago'); btn.disabled=true; btn.textContent='Please wait…';
    try{ MODE='live';
      const r = reg ? await api('register',{name:$('#aname').value,username:$('#auser').value,password:$('#apass').value,color:col})
                    : await api('login',{username:$('#auser').value,password:$('#apass').value});
      token=r.token; ls.set('ss_token',token); await boot();
    }catch(err){ toast(err.message); btn.disabled=false; btn.textContent=reg?'Create account':'Login'; } };
}

// ---------- data
async function loadHome(){ const [f,g]=await Promise.all([api('friends'),api('groups')]); S.friends=f; S.groups=g.groups; }
async function loadGroup(){ S.g=await api('group',{id:S.gid}); }
async function refresh(){
  if(!me) return;
  try{ if(S.gid) await loadGroup(); else await loadHome(); render(); }
  catch(e){ if(S.gid&&/not found|Not in/.test(e.message)){ S.gid=null; S.g=null; return refresh(); } if(me) toast(e.message); }
}
function render(){
  const a=document.activeElement, keep={};
  $('#app').querySelectorAll('input[id],textarea[id]').forEach(e=>{ if(e.type!=='file') keep[e.id]=e.type==='checkbox'?e.checked:e.value; });
  const fid=a&&a.id;
  $('#app').innerHTML = S.gid&&S.g ? groupView() : header()+(S.tab==='friends'?friendsView():groupsView());
  Object.entries(keep).forEach(([id,v])=>{ const e=document.getElementById(id); if(e){ if(e.type==='checkbox') e.checked=v; else if(!e.dataset.fresh) e.value=v; } });
  if(fid){ const e=document.getElementById(fid); e&&e.focus(); }
  wire();
}
function header(){
  const n=S.friends.incoming.length;
  return `<div class="tabs"><button class="${S.tab==='groups'?'on':''}" data-tab="groups">Groups &amp; games</button>
    <button class="${S.tab==='friends'?'on':''}" data-tab="friends">Friends${n?` (${n} new)`:''}</button>
    <span class="who">${av(me)}${esc(me.name)} ${MODE==='live'?'<button class="ghost sm" id="logout">Logout</button>':''}</span></div>`;
}
function friendsView(){
  const F=S.friends;
  return `<div class="grid">
   <div class="card"><h3>Your friend ID</h3><p class="muted">Share this ID so friends can send you a request.</p><div class="code">${esc(me.code)}</div><div class="btns"><button class="ghost sm" id="copyId">Copy ID</button></div></div>
   <div class="card"><h3>Add a friend</h3><p class="muted">Type your friend's ID. You become friends when they accept.</p>
     <form id="addF" class="btns" style="margin-top:0"><input id="fcode" placeholder="S-XXXXX" autocomplete="off" style="flex:1;min-width:150px;text-transform:uppercase"><button>Send request</button></form></div>
   <div class="card"><h3>Requests for you</h3>${F.incoming.length?F.incoming.map(r=>`<div class="row">${av(r)}<span class="nm">${esc(r.name)}</span><button class="green sm" data-acc="${esc(r.req)}">Accept</button><button class="ghost sm" data-dec="${esc(r.req)}">Decline</button></div>`).join(''):`<div class="empty">No new requests.</div>`}
     ${F.outgoing.length?`<p class="note" style="margin-top:14px">Waiting for: ${F.outgoing.map(u=>esc(u.name)).join(', ')}</p>`:''}</div>
   <div class="card"><h3>My friends (${F.friends.length})</h3>${F.friends.length?F.friends.map(u=>`<div class="row">${av(u)}<span class="nm">${esc(u.name)}</span><span class="muted">${esc(u.code)}</span></div>`).join(''):`<div class="empty">No friends yet. Share your ID above.</div>`}</div></div>`;
}
const badge = s => s==='started'?`<span class="pill go">Game on</span>`:s==='ended'?`<span class="pill end">Finished</span>`:`<span class="pill">Waiting to start</span>`;
function groupsView(){
  const fr=S.friends.friends;
  const list=S.groups.length?S.groups.map(g=>`<div class="card gcard" data-open="${esc(g.id)}" tabindex="0" role="button">
     <div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><h3>${esc(g.name)}</h3>${badge(g.status)}</div>
     <p class="muted" style="margin:6px 0 0">${g.members.length} players · host ${esc(g.admin_name)} · reveal ${fmtDate(g.reveal_date)}</p>
     <div class="chips">${g.members.slice(0,8).map(chip).join('')}${g.members.length>8?`<span class="chip">+${g.members.length-8}</span>`:''}</div></div>`).join('')
    :`<div class="empty">No groups yet. Make one from your friends.</div>`;
  return `<div class="grid"><div><h2 style="margin-bottom:12px">My groups</h2>${list}</div>
   <div class="card"><h3>Make a group from friends</h3><p class="muted">Pick at least 2 friends. You'll be the host who starts the shuffle.</p>
   ${fr.length<2?`<div class="empty">You need at least 2 friends first.<br><button class="ghost sm" data-tab="friends" style="margin-top:10px">Add friends</button></div>`:
   `<form id="newG" class="stack"><div><label for="gname">Group name</label><input id="gname" maxlength="60" placeholder="e.g. Office Santa 2026" required></div>
     <div>${fr.map(u=>`<label class="check"><input type="checkbox" id="gm_${esc(u.id)}" data-mem="${esc(u.id)}">${av(u)} ${esc(u.name)}</label>`).join('')}</div>
     <button>Create group</button></form>`}</div></div>`;
}
function groupView(){
  const g=S.g;
  let h=`<button class="back" id="back">← All groups</button>
   <div class="card"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><h2>${esc(g.name)}</h2>${badge(g.status)}</div>
   <p class="muted" style="margin:6px 0 0">Host ${esc(g.admin_name)} · Gift &amp; reveal day: <b>${fmtDate(g.reveal_date)}</b></p>
   <div class="chips">${g.members.map(chip).join('')}</div></div>`;
  if(g.status==='lobby') return h+lobbyView(g);
  if(g.my_reveal){ const r=g.my_reveal;
    h+=`<div class="card reveal"><div class="conf" id="conf"></div><p style="margin:0;font-weight:800">Merry Christmas! Your Secret Santa is</p>
     <div class="slot">${esc(r.santa_name)}</div>${r.msg?`<p style="font-size:18px;margin:0">“${esc(r.msg)}”</p>`:''}${r.photo?`<img src="${esc(img(r.photo))}" alt="Gift photo from your Santa">`:''}</div>`; }
  h+=`<div class="grid"><div class="card hero"><p style="margin:0;font-weight:800;opacity:.9">You are the Secret Santa for</p>`;
  if(!g.santee) h+=`<div class="slot">—</div>`;
  else if(!g.drawn) h+=`<div class="slot" id="slot">? ? ?</div><p>Names are hidden. Tap to shuffle and see who you got. Don't tell anyone!</p><button id="draw" style="background:var(--gold);color:#2c2000">Shuffle &amp; show my name</button>`;
  else h+=`<div class="slot landed">${esc(g.santee.name)}</div><p style="margin:0">Keep it secret. Your name is never shown on the tasks you give — they only see "From your Secret Santa".</p>`;
  h+=`</div>`;
  if(g.santee&&g.drawn){
    h+=`<div class="card"><h3>Tasks you gave ${esc(g.santee.name)}</h3>
     ${g.status==='started'?`<form id="newT" class="stack" style="margin-top:12px"><div><label for="ttitle">New task</label><input id="ttitle" maxlength="100" placeholder="e.g. Wear something red tomorrow" required></div>
     <div><label for="tnote">Details (optional)</label><textarea id="tnote" rows="2" maxlength="400" placeholder="Send a selfie as proof!"></textarea></div><button>Send task secretly</button></form>`:''}
     ${g.tasks_given.length?g.tasks_given.map(t=>taskHtml(t,'santa')).join(''):`<div class="empty" style="margin-top:12px">No tasks yet.</div>`}</div>`;
    h+=`<div class="card"><h3>Gift day</h3>`;
    if(g.i_revealed) h+=`<p class="done">You revealed yourself to ${esc(g.santee.name)}. Merry Christmas!</p>`;
    else if(!g.gift_day) h+=`<p class="muted">On ${fmtDate(g.reveal_date)} you can give your gift and reveal that you were ${esc(g.santee.name)}'s Santa.</p><button disabled>Reveal opens on ${fmtDate(g.reveal_date)}</button>`;
    else if(g.status==='started') h+=`<p class="muted">It's gift day! Hand over your gift, then reveal yourself here.</p><button id="giveGift">Give gift &amp; reveal me</button>`;
    else h+=`<p class="muted">The game is finished.</p>`;
    h+=`</div>`;
  }
  h+=`<div class="card"><h3>Tasks from your Secret Santa</h3><p class="muted">Someone in this group is your Santa — their name stays hidden. Finish tasks and upload a photo as proof.</p>
   ${g.tasks_mine.length?g.tasks_mine.map(t=>taskHtml(t,'me')).join(''):`<div class="empty">No tasks yet. Your Santa is thinking…</div>`}</div>`;
  if(!g.my_reveal) h+=`<div class="card"><h3>Who is my Santa?</h3><p class="muted">${g.gift_day?'Your Santa can reveal themselves now. Watch this space!':'Revealed on '+fmtDate(g.reveal_date)+'.'}</p></div>`;
  if(g.status==='started'&&g.is_admin) h+=`<div class="card"><h3>Host controls</h3><p class="muted">${g.reveal_count} of ${g.members.length} Santas revealed.</p>
     <div class="btns">${g.gift_day?`<button id="endG">End game</button>`:''}<button class="ghost" id="chDate">Change reveal day</button></div></div>`;
  if(g.status==='ended') h+=`<div class="card"><h3>Game finished</h3><p class="muted">Merry Christmas! Each player only knows their own person and their own Santa.</p></div>`;
  return h+`</div>`;
}
function taskHtml(t,who){
  const done=t.status==='done', run=S.g.status==='started';
  return `<div class="task">${who==='me'?'<p class="from">From your Secret Santa</p>':''}<h4>${esc(t.title)}</h4>${t.note?`<p style="margin:0" class="muted">${esc(t.note)}</p>`:''}
   ${done?`<p class="done" style="margin:8px 0 0">Done${t.done_note?': '+esc(t.done_note):''}</p>${t.proof?`<img src="${esc(img(t.proof))}" alt="Photo proof">`:''}`
   :who==='me'&&run?`<div class="btns"><button class="green sm" data-dt="${esc(t.id)}">Mark done + photo</button></div>`
   :who==='santa'&&run?`<p class="note">Waiting for proof · <button class="ghost sm" data-xt="${esc(t.id)}">Remove</button></p>`:''}</div>`;
}
function lobbyView(g){
  if(!g.is_admin) return `<div class="card"><h3>Waiting for ${esc(g.admin_name)} to start</h3><p class="muted">When the host starts, names are shuffled and you'll secretly become someone's Santa.</p><div class="btns"><button class="ghost" id="leaveG">Leave group</button></div></div>`;
  return `<div class="grid"><div class="card"><h3>Ready to shuffle?</h3>
    <p class="muted">Everyone gets one person to be Santa for. Nobody, not even you as host, sees who has whom.</p>
    <div><label for="rdate">Gift &amp; reveal day</label><input type="date" id="rdate" data-fresh="1" value="${esc(g.reveal_date)}"></div>
    <div class="btns"><button id="startG" ${g.members.length<3?'disabled':''}>Start Secret Santa</button><button class="ghost" id="delG">Delete group</button></div>
    ${g.members.length<3?'<p class="note">Need at least 3 players.</p>':''}</div>
   <div class="card"><h3>Add more friends</h3>${g.can_add.length?g.can_add.map(u=>`<div class="row">${av(u)}<span class="nm">${esc(u.name)}</span><button class="ghost sm" data-addm="${esc(u.id)}">Add</button></div>`).join(''):'<div class="empty">All your friends are in.</div>'}</div></div>`;
}

// ---------- events
async function act(fn, okMsg){ try{ const r=await fn(); if(okMsg||r?.msg) toast(r?.msg||okMsg); await refresh(); return true; }catch(e){ toast(e.message); return false; } }
function wire(){
  const A=$('#app'), on=(s,f)=>{ const e=A.querySelector(s); if(e) e.onclick=f; }, gid=S.gid;
  A.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ S.tab=b.dataset.tab; render(); });
  A.querySelectorAll('[data-open]').forEach(c=>{ const go=async()=>{ S.gid=c.dataset.open; S.g=null; await refresh(); scrollTo(0,0); }; c.onclick=go; c.onkeydown=e=>{ if(e.key==='Enter') go(); }; });
  on('#logout',async()=>{ await api('logout').catch(()=>{}); token=''; ls.set('ss_token',null); me=null; S.gid=null; renderLanding(); });
  on('#copyId',async()=>{ try{ await navigator.clipboard.writeText(me.code); toast('Friend ID copied'); }catch(e){ toast('Your ID is '+me.code); } });
  on('#back',()=>{ S.gid=null; S.g=null; refresh(); });
  const af=$('#addF'); if(af) af.onsubmit=async e=>{ e.preventDefault(); if(await act(()=>api('friend_request',{code:$('#fcode').value}))){ const f=$('#fcode'); if(f) f.value=''; } };
  A.querySelectorAll('[data-acc]').forEach(b=>b.onclick=()=>act(()=>api('friend_respond',{id:b.dataset.acc,accept:1}),'You are now friends!'));
  A.querySelectorAll('[data-dec]').forEach(b=>b.onclick=()=>act(()=>api('friend_respond',{id:b.dataset.dec,accept:0})));
  const ng=$('#newG'); if(ng) ng.onsubmit=async e=>{ e.preventDefault();
    try{ const r=await api('group_create',{name:$('#gname').value,members:[...A.querySelectorAll('[data-mem]:checked')].map(c=>c.dataset.mem)}); $('#gname').value=''; S.gid=r.id; toast('Group created'); await refresh(); }catch(err){ toast(err.message); } };
  A.querySelectorAll('[data-addm]').forEach(b=>b.onclick=()=>act(()=>api('group_add_member',{group_id:gid,user_id:b.dataset.addm})));
  const rd=$('#rdate'); if(rd) rd.onchange=()=>rd.value&&act(()=>api('group_set_date',{group_id:gid,date:rd.value}),'Reveal day saved');
  on('#startG',async()=>{ if(await ask('Start the shuffle?','Names will be shuffled and locked. Nobody can join after this.','Start')) act(()=>api('group_start',{group_id:gid}),'Game on! Everyone can now shuffle and see their person.'); });
  on('#delG',async()=>{ if(await ask('Delete this group?','This removes the group for everyone.','Delete')){ try{ await api('group_delete',{group_id:gid}); S.gid=null; S.g=null; refresh(); }catch(e){ toast(e.message); } } });
  on('#leaveG',async()=>{ if(await ask('Leave this group?','The host can add you back.','Leave')){ try{ await api('group_leave',{group_id:gid}); S.gid=null; S.g=null; refresh(); }catch(e){ toast(e.message); } } });
  on('#draw',drawName);
  const nt=$('#newT'); if(nt) nt.onsubmit=async e=>{ e.preventDefault(); nt.querySelector('button').disabled=true;
    const ok=await act(()=>api('task_add',{group_id:gid,title:$('#ttitle').value,note:$('#tnote').value}),'Task sent secretly');
    if(ok){ const t=$('#ttitle'),n=$('#tnote'); if(t) t.value=''; if(n) n.value=''; } const b2=$('#newT button'); if(b2) b2.disabled=false; };
  A.querySelectorAll('[data-xt]').forEach(b=>b.onclick=async()=>{ if(await ask('Remove this task?','It disappears for your friend too.','Remove')) act(()=>api('task_delete',{id:b.dataset.xt})); });
  A.querySelectorAll('[data-dt]').forEach(b=>b.onclick=()=>doneTask(b.dataset.dt));
  on('#giveGift',giveGift);
  on('#endG',async()=>{ if(await ask('End the game?','The game closes for everyone. Pairs stay private.','End game')) act(()=>api('group_end',{group_id:gid})); });
  on('#chDate',()=>{ modal(`<h3>Change reveal day</h3><label for="nd">Gift &amp; reveal day</label><input type="date" id="nd" value="${esc(S.g.reveal_date)}"><div class="btns"><button id="ndOk">Save</button><button class="ghost" id="ndNo">Cancel</button></div>`);
    $('#ndNo').onclick=closeModal; $('#ndOk').onclick=()=>{ const v=$('#nd').value; closeModal(); if(v) act(()=>api('group_set_date',{group_id:gid,date:v}),'Reveal day saved'); }; });
  const conf=$('#conf'); if(conf&&!reduce){ const k='conf_'+MODE+'_'+gid+'_'+me.id; if(ls.get(k)!=='1'){ if(MODE==='live') ls.set(k,'1'); conf.innerHTML=Array.from({length:40},()=>`<i style="left:${Math.random()*100}%;background:${['#b3122b','#11603e','#fff','#f5c33b'][Math.floor(Math.random()*4)]};animation-delay:${Math.random()*.8}s"></i>`).join(''); } }
}

let drawing=false;
async function drawName(){
  if(drawing) return; drawing=true;
  const slot=$('#slot'), btn=$('#draw'); if(btn) btn.disabled=true;
  let r; try{ r=await api('draw',{group_id:S.gid}); }catch(e){ toast(e.message); drawing=false; if(btn) btn.disabled=false; return; }
  const names=(r.others.length?r.others:[r.name]).sort(()=>Math.random()-.5);
  const finish=()=>{ drawing=false; setTimeout(refresh,reduce?0:1500); };
  if(reduce){ slot.textContent=r.name; return finish(); }
  let i=0; const steps=30;
  const tick=()=>{ slot.textContent=names[i%names.length]; i++; if(i<steps) setTimeout(tick,45+i*i*.4); else{ slot.textContent=r.name; slot.classList.add('landed'); finish(); } };
  tick();
}
async function toDataUrl(file){
  try{ const b=await createImageBitmap(file), s=Math.min(1,1280/Math.max(b.width,b.height)), c=document.createElement('canvas');
    c.width=Math.round(b.width*s); c.height=Math.round(b.height*s); c.getContext('2d').drawImage(b,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',.8); }
  catch(e){ if(!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error('Please use a JPG or PNG photo');
    return await new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(fr.result); fr.onerror=()=>rej(new Error('Could not read photo')); fr.readAsDataURL(file); }); }
}
function photoForm(title,extra,btnText,needPhoto,send){
  modal(`<h3>${esc(title)}</h3><form id="pf" class="stack" style="margin-top:12px">${extra}
    <div><label for="pfile">${needPhoto?'Photo proof':'Gift photo (optional)'}</label><input type="file" id="pfile" accept="image/*" ${needPhoto?'required':''}></div>
    <div class="btns"><button id="pfOk">${esc(btnText)}</button><button type="button" class="ghost" id="pfNo">Cancel</button></div></form>`);
  $('#pfNo').onclick=closeModal;
  $('#pf').onsubmit=async e=>{ e.preventDefault(); const ok=$('#pfOk'); ok.disabled=true; ok.textContent='Uploading…';
    try{ const f=$('#pfile').files[0], photo=f?await toDataUrl(f):'';
      await send(photo); closeModal(); await refresh();
    }catch(err){ ok.disabled=false; ok.textContent=btnText; toast(err.message); } };
}
function doneTask(id){
  const t=S.g.tasks_mine.find(x=>x.id===id); if(!t) return;
  photoForm('Done: '+t.title,`<div><label for="dnote">Note for your Santa (optional)</label><input id="dnote" maxlength="150" placeholder="Did it!"></div>`,'Submit proof',true,
    async photo=>{ await api('task_done',{id,note:$('#dnote').value,photo,photo_type:'image/jpeg'}); toast('Proof sent to your Santa'); });
}
function giveGift(){
  photoForm('Reveal yourself to '+S.g.santee.name,`<div><label for="gmsg">Message with your gift</label><textarea id="gmsg" rows="3" maxlength="400" placeholder="Merry Christmas! Hope you like it."></textarea></div>`,'Give gift & reveal',false,
    async photo=>{ await api('reveal',{group_id:S.gid,msg:$('#gmsg').value,photo,photo_type:'image/jpeg'}); toast('Revealed! Merry Christmas'); });
}

// ---------- start
async function boot(){
  if(MODE==='live') token=ls.get('ss_token')||'';
  if(!token){ me=null; return renderLanding(); }
  $('#app').innerHTML='<div class="card center"><h2>Loading…</h2></div>';
  try{ me=(await api('me')).user; }catch(e){ if(!me) return renderLanding(); }
  await refresh();
}
// live mode: refresh every 20 s so new tasks, requests and reveals appear
setInterval(()=>{ if(MODE==='live'&&me&&!$('#modal').classList.contains('on')&&!drawing&&!document.hidden){ const a=document.activeElement; if(!(a&&/INPUT|TEXTAREA/.test(a.tagName)&&a.value)) refresh(); } },20000);
boot();
})();
