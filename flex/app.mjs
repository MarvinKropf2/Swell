import {key,date,add,monday,clock,mins,timeOf,availability} from './planner.mjs'
import {planWeek,migrate,duration,label} from './weekly.mjs'
import {connect,saveCloud,accountAction} from './cloud.mjs?v=5'
const $=s=>document.querySelector(s), icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>', esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const today=()=>key(new Date()), uid=()=>crypto.randomUUID(), fmt=(d,opt={weekday:'long',day:'numeric',month:'long'})=>date(d).toLocaleDateString('de-CH',opt), short=d=>fmt(d,{day:'numeric',month:'short'}), times=r=>clock(r.start)+'–'+clock(r.end)
const blank=()=>({schema:2,plans:[],sessions:[],hours:[{start:480,end:1260}],days:{},busy:{},weeks:{},updated:0})
let account={uid:'',status:'Lokal gespeichert'},state,tab='home',sub='',selectedDay=today(),week=monday(today()),month=0,sessionId='',timer,editing=null,calendarStatus={connected:false},syncing=false
const sk=()=> 'swell.flex.v1.'+(account.uid||'local')
function read(){try{return migrate(JSON.parse(localStorage.getItem(sk())))||blank()}catch{return blank()}}
state=read()
const btn=(action,text,cls='secondary',value='')=>'<button type="button" '+({close:'aria-label="Schliessen" ',account:'aria-label="Mein Konto" ',edit:'aria-label="Bearbeiten" ',drop:'aria-label="Übung entfernen" ',apple:'aria-label="Apple Kalender verbinden" ',detail:'aria-label="Training ansehen" '}[action]||'')+'class="'+cls+'" data-action="'+action+'" data-value="'+esc(value)+'">'+text+'</button>'
const header=(k,t)=>'<div class="eyebrow">'+esc(k)+'</div><h1>'+esc(t)+'</h1>'
const section=(t,r='')=>'<div class="section"><h2>'+esc(t)+'</h2>'+r+'</div>'
const weekDays=w=>Array.from({length:7},(_,i)=>add(w,i))
let weekCache=new Map();const getWeek=w=>{if(!weekCache.has(w))weekCache.set(w,planWeek(state,w));return weekCache.get(w)}
const listDay=d=>getWeek(monday(d)).items.filter(x=>x.day===d)
function notify(t){const el=$('#flex-toast');el.textContent=t;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,3000)}
function persist(cloud=true){weekCache.clear();state.updated=Date.now();try{localStorage.setItem(sk(),JSON.stringify(state))}catch{notify('Speicher voll')}if(cloud&&account.uid)saveCloud(state)}
function freeze(){const w=monday(today()), prior=state.weeks[w]||[], next=getWeek(w).items.filter(x=>!x.sid);if(JSON.stringify(prior)!==JSON.stringify(next)){state.weeks[w]=next;persist()}}
function view(t,s=''){tab=t;sub=s;close();render();window.scrollTo(0,0)}
function modal(title,body){$('#modal').innerHTML='<div class="editor-modal"><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-top"><span class="tiny">SWELLFLEX</span>'+btn('close',icon('close'),'icon-btn')+'</div><h2>'+esc(title)+'</h2><div class="flex-stack">'+body+'<p class="flex-error" role="alert" hidden></p></div></div></div>';document.body.style.overflow='hidden'}
function close(){$('#modal').innerHTML='';document.body.style.overflow=''}
function fail(t){const e=$('.flex-error');if(e){e.hidden=false;e.textContent=t}else notify(t)}
function statusDay(d){const items=listDay(d);return !items.length?'':items.every(s=>s.done)?'done':items.some(s=>!s.sid&&d<today())?'missed':'planned'}
const countSets=s=>s.exercises.reduce((a,e)=>a+(e.skipped?0:e.sets),0)
const doneSets=s=>s.exercises.reduce((a,e)=>a+(e.skipped?0:(e.checks||[]).filter(Boolean).length),0)
function row(p,action,value=p.id){return '<div class="day-plan"><div class="grow"><div class="lead">'+esc(label(p))+'</div><h3>'+esc(p.name)+'</h3><p class="sub">'+p.exercises.length+' Übungen · ca. '+duration(p)+' Min.</p></div>'+btn(action,icon('chevron'),'icon-btn',value)+'</div>'}
function daySummary(d){
 const entries=listDay(d), busy=state.busy[d]||[]
 let h='<div class="card day-card flex-daycard"><span class="tiny">'+esc(fmt(d))+'</span>'
 if(!entries.length)h+='<h3 class="daytitle">Ruhetag</h3><p class="sub">Kein Training geplant.</p>'
 for(const s of entries){
  const missed=!s.sid&&d<today()
  h+='<div class="flex-day-entry"><div class="between"><h3 class="daytitle">'+esc(s.name)+'</h3><span class="mini-count">'+s.exercises.length+' Übungen</span></div><p class="sub">'+(s.done?'Training gespeichert':missed?'Training verpasst':'Empfohlener Trainingstag · ca. '+duration(s)+' Min.')+'</p>'
  if(s.done||s.sid)h+=btn(s.done?'saved':'resume',s.done?'Ansehen':'Training fortsetzen '+icon('arrow'),'secondary full',s.sid)
  else h+='<div class="day-start-actions">'+(d<=today()?btn('start','Training starten '+icon('arrow'),'primary',d+'|'+s.id):'')+btn('inspect','Ansehen','secondary',d+'|'+s.id)+'</div>'
  h+='</div>'
 }
 h+='<div class="flex-editor-actions flex-day-actions">'+(d>=today()?btn(state.days[d]?.length===0?'allowday':'blockday',state.days[d]?.length===0?'Tag freigeben':'Tag freihalten','text-btn',d):'')+(d<=today()?btn('choose','Anderes Training','text-btn',d):'')+'</div>'
 if(busy.length)h+='<p class="sub">Kalender belegt · '+busy.map(times).join(' · ')+'</p>'
 return h+'</div>'
}
function home(){
 const items=listDay(today()),active=items.find(s=>!s.done),w=getWeek(week),done=getWeek(monday(today())).items.filter(s=>s.done).length
 const hero='<div class="card main-card"><span class="tiny">'+(active?'HEUTIGES TRAINING':'HEUTE')+'</span><h2 class="overview-title">'+esc(active?.name||(!state.plans.length?'Dein Trainingsplan':'Ruhetag'))+'</h2><p class="sub">'+(active?active.exercises.length+' Übungen · '+label(active):!state.plans.length?'Erstelle deine Trainingstage.':'Heute kein offenes Training geplant.')+'</p>'+(!state.plans.length?btn('plans','Trainingsplan erstellen '+icon('arrow'),'primary full'):active?btn(active.sid?'resume':'start',active.sid?'Training fortsetzen':'Training starten '+icon('arrow'),'primary full',active.sid||today()+'|'+active.id):btn('plans','Trainingsplan öffnen '+icon('arrow'),'secondary full'))+'</div>'
 const controls='<div class="flex-week-controls">'+btn('weekmove',icon('back'),'icon-btn','-7')+'<span class="week-range">'+short(week)+' – '+short(add(week,6))+'</span>'+btn('weekmove',icon('chevron'),'icon-btn','7')+'</div>'
 return header(fmt(today()),'Heute')+hero+section('Diese Woche',controls)+'<div class="week">'+weekDays(week).map(d=>btn('pickday','<small>'+fmt(d,{weekday:'short'})+'</small><b>'+date(d).getDate()+'</b><i></i>','weekday flex-weekday '+(d===selectedDay?'selected ':'')+(statusDay(d)==='done'?'completed':statusDay(d)?'planned':''),d)).join('')+'</div>'+daySummary(selectedDay)+(w.missing.length&&week>=monday(today())?'<p class="sub flex-calstatus">Nicht eingeplant: '+w.missing.map(p=>esc(p.name)).join(', ')+'</p>':'')+section('Übersicht')+'<div class="grid2"><div class="card stat"><span class="tiny">WORKOUTS</span><strong>'+state.sessions.filter(s=>s.done).length+'</strong><small>Gespeichert</small></div><div class="card stat"><span class="tiny">DIESE WOCHE</span><strong>'+done+'/'+state.plans.length+'</strong><small>Trainingseinheiten</small></div></div>'
}
function training(){
 if(sub==='session'||sub==='saved')return workout()
 if(sub==='detail')return detail()
 if(sub==='editor')return editor()
 const strength=state.plans.filter(p=>p.type!=='cardio').length,cardio=state.plans.filter(p=>p.type!=='strength').length
 return header('Training','Trainingsplan')+'<div class="card main-card flex-plan-card"><span class="tiny">AKTIVER WOCHENPLAN</span><h2 class="overview-title">Mein Trainingsplan</h2><p class="sub">'+strength+'× Kraft · '+cardio+'× Cardio pro Woche</p>'+btn('new','+ Trainingstag erstellen','primary full')+'</div>'+section('Trainingstage','<span>'+state.plans.length+' gesamt</span>')+(state.plans.length?'<div class="card">'+state.plans.map(p=>row(p,'detail')).join('')+'</div>':'<div class="card"><p class="sub">Erstelle für jeden gewünschten Trainingstag eine Vorlage mit deinen Übungen.</p></div>')+section('Diese Woche')+'<div class="card">'+weekDays(monday(today())).map(d=>'<div class="day-plan"><div class="grow"><div class="lead">'+esc(fmt(d))+'</div><h3>'+esc(listDay(d).map(s=>s.name).join(' · ')||'Ruhetag')+'</h3></div>'+btn('daycal',icon('chevron'),'icon-btn',d)+'</div>').join('')+'</div>'
}
function calendar(){
 const d=new Date(), first=new Date(d.getFullYear(),d.getMonth()+month,1), count=new Date(first.getFullYear(),first.getMonth()+1,0).getDate()
 const grid=Array.from({length:(first.getDay()+6)%7},()=>'<span></span>')
 for(let i=1;i<=count;i++){const k=key(new Date(first.getFullYear(),first.getMonth(),i));grid.push(btn('calday',i,'calday '+statusDay(k)+(k===today()?' today':'')+(k===selectedDay?' selected':''),k))}
 return header('Übersicht','Kalender')+'<div class="card"><div class="month-head"><h2>'+first.toLocaleDateString('de-CH',{month:'long',year:'numeric'})+'</h2><div class="flex">'+btn('month',icon('back'),'icon-btn','-1')+btn('month',icon('chevron'),'icon-btn','1')+'</div></div><div class="month-grid">'+['Mo','Di','Mi','Do','Fr','Sa','So'].map(x=>'<span class="dow">'+x+'</span>').join('')+grid.join('')+'</div><div class="cal-legend"><span><i class="planned"></i>Training geplant</span><span><i class="done"></i>Trainiert</span><span><i class="missed"></i>Training verpasst</span></div></div>'+daySummary(selectedDay)+section('Apple Kalender')+'<div class="card"><div class="between"><div><h3>'+ (calendarStatus.connected?'iCloud verbunden':'Apple Kalender verbinden')+'</h3><p class="sub">'+esc(calendarStatus.connected?(calendarStatus.message||'Automatischer Abgleich beim Öffnen'):'Schichten und freie Tage automatisch berücksichtigen')+'</p></div>'+btn('apple',icon('chevron'),'icon-btn')+'</div></div>'
}
function render(){weekCache.clear();freeze();$('#page').innerHTML='<div class="view-enter">'+(tab==='home'?home():tab==='training'?training():calendar())+'</div>';$('#nav').innerHTML=[['home','home','Heute'],['training','weight','Training'],['calendar','calendar','Kalender']].map(([k,i,n])=>btn('nav',icon(i)+'<span>'+n+'</span>',k===tab?'active':'',k)).join('');if(sub==='editor')typeFields()}
const groupNames=['Beine','Po','Rücken','Brust','Schultern','Arme','Bauch']
function exerciseField(e={name:'',sets:3,kind:'strength'},kind='strength'){
 return '<div class="flex-editor-row" data-kind="'+kind+'"><input name="exercise" aria-label="Übung" placeholder="'+(kind==='cardio'?'z. B. Laufen':'Übungsname')+'" maxlength="80" value="'+esc(e.name)+'"><input type="number" name="amount" min="1" max="'+(kind==='cardio'?180:15)+'" aria-label="'+(kind==='cardio'?'Minuten':'Sätze')+'" value="'+(kind==='cardio'?(e.minutes||25):e.sets)+'">'+btn('drop',icon('close'),'icon-btn')+'</div>'
}
function editor(){
 const p=editing||{name:'',type:'strength',groups:[],exercises:[]}
 const strength=p.exercises.filter(e=>e.kind!=='cardio'),cardio=p.exercises.filter(e=>e.kind==='cardio')
 return btn('plans',icon('back')+' Training','back-btn')+header('Trainingstag',p.id?'Training bearbeiten':'Trainingstag erstellen')+'<form id="planform"><div class="card"><label class="flex-field">Name<input required name="title" maxlength="60" placeholder="z. B. Beine & Po" value="'+esc(p.name)+'"></label><label class="flex-field">Trainingsart<select name="type"><option value="strength" '+(p.type==='strength'?'selected':'')+'>Kraft</option><option value="mixed" '+(p.type==='mixed'?'selected':'')+'>Kraft + Cardio am selben Tag</option><option value="cardio" '+(p.type==='cardio'?'selected':'')+'>Nur Cardio</option></select></label><div id="groups"><p class="sub">Muskelgruppen (für Regeneration)</p><div class="flex-groups">'+groupNames.map(g=>'<label><input type="checkbox" name="group" value="'+g+'" '+(p.groups.includes(g)?'checked':'')+'>'+g+'</label>').join('')+'</div></div></div><div id="strengthblock">'+section('Kraftübungen','<span>Sätze</span>')+'<div class="card"><div id="strengthrows">'+(strength.length?strength.map(e=>exerciseField(e)).join(''):exerciseField())+'</div>'+btn('addexercise','+ Übung hinzufügen','secondary full','strength')+'</div></div><div id="cardioblock">'+section('Cardio','<span>Min.</span>')+'<div class="card"><div id="cardiorows">'+(cardio.length?cardio.map(e=>exerciseField(e,'cardio')).join(''):exerciseField({name:'',minutes:25},'cardio'))+'</div>'+btn('addexercise','+ Cardio hinzufügen','secondary full','cardio')+'</div></div><p class="sub flex-form-note">Die App schätzt die benötigte Zeit anhand deiner Sätze und Cardio-Minuten.</p><button class="primary full" type="submit">Trainingstag speichern</button></form>'
}
function typeFields(){
 const f=$('#planform');if(!f)return
 const t=f.elements.type.value
 for(const [id,hide] of [['strengthblock',t==='cardio'],['cardioblock',t==='strength'],['groups',t==='cardio']]){$('#'+id).hidden=hide;$('#'+id).querySelectorAll('input').forEach(e=>e.disabled=hide)}
}
function detail(){
 const p=state.plans.find(x=>x.id===editing?.id)||editing
 if(!p)return training()
 return btn('plans',icon('back')+' Training','back-btn')+header(label(p),p.name)+'<div class="card"><div class="between"><span class="tiny">TRAININGSTAG</span>'+btn('edit',icon('edit'),'icon-btn',p.id)+'</div><p class="sub">'+p.exercises.length+' Übungen · ca. '+duration(p)+' Min.</p></div>'+section('Übungen')+'<div class="card">'+p.exercises.map(e=>'<div class="exercise-row"><strong>'+esc(e.name)+'</strong><small>'+ (e.kind==='cardio'?(e.minutes||25)+' Min.':e.sets+' Sätze')+'</small></div>').join('')+'</div>'+btn('remove','Trainingstag löschen','ghost full flex-danger-action',p.id)
}
function workout(){
 const s=state.sessions.find(x=>x.sid===sessionId)
 if(!s){sub='';return training()}
 const saved=sub==='saved'||s.done,total=countSets(s),done=doneSets(s),pct=Math.round(done/Math.max(1,total)*100)
 return '<div class="between">'+btn('backsession',icon('back')+' Zurück','back-btn')+'<span class="tiny">'+(saved?'GESPEICHERT':'AUTOMATISCH GESPEICHERT')+'</span></div>'+header(fmt(s.day),s.name)+'<div class="card"><div class="between"><b data-progress-count>'+done+' / '+total+' Sätze</b><span class="tiny" data-progress-pct>'+pct+'%</span></div><div class="progressline"><i style="width:'+pct+'%"></i></div></div>'+section('Übungen')+s.exercises.map((e,i)=>'<div class="card workout-ex-card '+(e.skipped?'flex-skipped':'')+'"><div class="flex-setrow"><div class="grow"><h3>'+esc(e.name)+'</h3><small class="sub">'+(e.skipped?'Übersprungen':e.kind==='cardio'?(e.minutes||25)+' Min. Cardio':e.sets+' Sätze')+'</small></div><div class="flex-sets">'+Array.from({length:e.sets},(_,j)=>'<button class="set-toggle" data-action="tick" data-value="'+i+':'+j+'" aria-label="'+esc(e.name)+' Satz '+(j+1)+'" aria-pressed="'+!!e.checks?.[j]+'" '+(saved||e.skipped?'disabled':'')+'>'+(e.checks?.[j]?icon('check'):j+1)+'</button>').join('')+'</div></div>'+(!saved?'<div class="flex-editor-actions">'+btn('replace','Austauschen','pill',i)+btn('skip',e.skipped?'Wieder aufnehmen':'Überspringen','pill',i)+'</div>':'')+'</div>').join('')+'<div class="flex-workout-actions">'+(!saved?btn('sessionadd','+ Übung hinzufügen','secondary full')+btn('finish','Training abschliessen '+icon('check'),'primary full')+btn('discard','Training verwerfen','ghost full flex-danger-action'):btn('reopen','Abschluss rückgängig machen','secondary full'))+'</div>'
}
function start(p,day){
 const exists=state.sessions.find(s=>s.id===p.id&&s.day===day)
 if(exists){sessionId=exists.sid;return view('training',exists.done?'saved':'session')}
 const s={...p,day,start:p.start??480,end:p.end??480+duration(p),sid:uid(),done:false,exercises:p.exercises.map(e=>({...e,checks:Array(e.sets).fill(false)}))}
 state.sessions.push(s);sessionId=s.sid;persist();view('training','session')
}
function hours(d){
 const r=state.days[d]??state.hours
 modal(d?fmt(d):'Standardzeiten','<form id="hoursform" data-day="'+esc(d)+'"><p class="sub">Zeitraum, in dem Training möglich ist. Kalendertermine werden abgezogen.</p><div class="flex-hours"><label class="flex-field">Von<input name="start" type="time" required value="'+clock(r[0]?.start??480)+'"></label><label class="flex-field">Bis<input name="end" type="time" required value="'+clock(r.at(-1)?.end??1260)+'"></label></div><button class="primary full">Speichern</button>'+ (d?btn('off','Kein Training an diesem Tag','secondary full',d)+btn('reset','Standardzeiten verwenden','text-btn full',d):'')+'</form>')
}
function settings(){modal('Einstellungen','<div class="card settings-account"><span class="account-avatar" aria-hidden="true">'+(account.uid?esc((account.name||account.email||'S').charAt(0).toUpperCase()):icon('weight'))+'</span><div class="grow"><strong>'+esc(account.name||account.email||'Mein Konto')+'</strong><p class="sub" id="syncStatus">'+esc(account.status)+'</p></div>'+btn('account',icon('chevron'),'icon-btn')+'</div><div class="card"><div class="day-item">Apple Kalender'+btn('apple',icon('chevron'),'icon-btn')+'</div><div class="day-item">Standardzeiten'+btn('hours',icon('chevron'),'icon-btn')+'</div></div>')}
function accountHub(){
 const signed=!!account.uid,providers=account.providers||[],email=account.email||'',verified=!!account.verified
 modal('Mein Konto',signed?
 '<div class="card flex-account-card"><div class="settings-account"><span class="account-avatar">'+esc((account.name||email||'S').charAt(0).toUpperCase())+'</span><div class="grow"><strong>'+esc(account.name||'Swellflex-Konto')+'</strong><p class="sub">'+esc(email)+'</p></div></div><div class="settings-row"><small><i class="sync-dot '+(account.status==='Mit Konto verbunden'?'on':'')+'"></i><span id="syncStatus">'+esc(account.status)+'</span></small></div></div><div class="card flex-account-card"><h3>Kontosicherheit</h3><div class="settings-row"><strong>E-Mail-Adresse</strong><small class="'+(verified?'account-verified':'')+'">'+(verified?'Bestätigt':'Noch nicht bestätigt')+'</small></div>'+(!verified&&email?btn('verifyemail','Bestätigungs-E-Mail senden','secondary full')+btn('refreshaccount','Bestätigung prüfen','text-btn full'):'')+'<div class="settings-row"><strong>Anmeldemethode</strong><small>'+esc(providers.map(p=>p==='google.com'?'Google':p==='password'?'E-Mail und Passwort':p).join(' · ')||'Konto')+'</small></div>'+(providers.includes('password')?btn('accountreset','Passwort zurücksetzen','secondary full'):verified&&email&&providers.includes('google.com')?btn('linkpassword','E-Mail-Anmeldung einrichten','secondary full'):'')+'</div>'+btn('logout','Abmelden','secondary full flex-danger-action'):
 '<div class="card flex-account-card"><h3>Auf allen Geräten synchronisieren</h3><p class="sub">Melde dich an, um deine Trainingspläne und abgeschlossenen Trainings mit deinem Konto zu synchronisieren.</p><div class="settings-row"><small><i class="sync-dot"></i><span id="syncStatus">'+esc(account.status)+'</span></small></div>'+btn('google','Mit Google anmelden','primary full')+'<div class="email-auth-separator">oder</div>'+btn('login','Mit E-Mail anmelden','secondary full')+btn('register','Neues Konto erstellen','text-btn full')+'</div><p class="sub">Ohne Konto bleiben deine Trainings lokal in diesem Browser gespeichert.</p>')
}
function login(reg=false){modal(reg?'Konto erstellen':'Anmelden','<form id="authform" data-mode="'+(reg?'register':'login')+'"><label class="flex-field">E-Mail<input name="email" type="email" autocomplete="username" required></label><label class="flex-field">Passwort<input name="password" type="password" minlength="'+(reg?'12':'6')+'" required autocomplete="'+(reg?'new-password':'current-password')+'"></label>'+(reg?'<p class="sub">Verwende mindestens 12 Zeichen und ein eigenes Passwort.</p>':'')+'<button class="primary full">'+(reg?'Registrieren':'Anmelden')+'</button>'+btn(reg?'login':'register',reg?'Ich habe ein Konto':'Konto erstellen','text-btn full')+(!reg?btn('resetpassword','Passwort vergessen','text-btn full'):'')+'</form>'+btn('account','Zurück zum Konto','secondary full'))}
function linkPassword(){modal('E-Mail-Anmeldung einrichten','<p class="sub">Verknüpfe ein Passwort mit deinem bestehenden Google-Konto. Deine Trainings bleiben erhalten.</p><form id="authform" data-mode="link"><label class="flex-field">E-Mail<input name="email" type="email" autocomplete="username" value="'+esc(account.email)+'" readonly></label><label class="flex-field">Neues Passwort<input name="password" type="password" minlength="12" autocomplete="new-password" required></label><button class="primary full">Passwort einrichten</button></form>'+btn('account','Zurück zum Konto','secondary full'))}
function pick(d){modal('Training auswählen',state.plans.length?'<div class="card">'+state.plans.map(p=>row(p,'manual',d+'|'+p.id)).join('')+'</div>':btn('new','Trainingstag erstellen','primary full'))}
function modExercise(i){
 const s=state.sessions.find(x=>x.sid===sessionId),e=i===''?null:s.exercises[Number(i)]
 modal(e?'Übung austauschen':'Übung hinzufügen','<form id="sessionexercise" data-index="'+i+'"><label class="flex-field">Name<input name="title" required maxlength="80" value="'+esc(e?.name||'')+'"></label><label class="flex-field">Sätze<input type="number" name="sets" min="1" max="15" required value="'+(e?.sets||3)+'"></label><button class="primary full">Speichern</button></form>')
}
const calendarApi=async(action,body={})=>{
 const response=await fetch('/api/flex-calendar',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...body})})
 const result=await response.json().catch(()=>null)
 if(!result)throw Error('Der Kalenderdienst antwortet nicht. Bitte versuche es nochmals.')
 if(!response.ok)throw Error(result.error||'Kalender nicht erreichbar')
 return result
}
// Clean pasted formatting before the browser validates the email field.
document.addEventListener('input',({target})=>{
 if(target.form?.id==='appleform'&&target.name==='email'){
  const email=target.value.replace(/[\u200b-\u200f\u2060\ufeff]/g,'').trim()
  if(email!==target.value)target.value=email
 }
})
function apple(){
 const connected=calendarStatus.connected
 modal('Apple Kalender',connected?'<div class="card"><h3>iCloud verbunden</h3><p class="sub">'+esc(calendarStatus.message||'Deine iCloud-Kalender werden beim Öffnen und während der Nutzung jede Minute aktualisiert.')+'</p>'+btn('sync','Jetzt synchronisieren','primary full')+btn('disconnect','Verbindung trennen','secondary full flex-danger-action')+'</div><div class="card"><h3>Trainings in Apple Kalender</h3><p class="sub">Ein eigener Kalender «Swellflex» wird erstellt. Empfohlene Trainingstage werden als ganztägige, nicht blockierende Einträge gespeichert.</p>'+btn('writecal',calendarStatus.write?'Automatische Einträge deaktivieren':'Automatische Einträge aktivieren','secondary full')+'</div>':'<p class="sub">Verbinde deine iCloud-Kalender einmalig. Erstelle dazu ein App-spezifisches Passwort in deinem <a href="https://account.apple.com" target="_blank" rel="noopener">Apple Account</a> unter Anmeldung und Sicherheit. Dein normales Apple Passwort wird nicht benötigt.</p><form id="appleform"><label class="flex-field">Apple Account E-Mail<input type="email" name="email" autocapitalize="none" autocorrect="off" spellcheck="false" required autocomplete="username"></label><label class="flex-field">App-spezifisches Passwort<input type="password" name="password" required autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="xxxx-xxxx-xxxx-xxxx"></label><button class="primary full">Kalender verbinden</button></form><p class="sub">Die Verbindung wird verschlüsselt gespeichert. Nur belegte Zeiten werden an Swellflex übergeben. Kalender, die nicht in iCloud liegen, können nicht gelesen werden.</p>')
}
async function syncCalendar(force=false){
 if(syncing||(!force&&!calendarStatus.connected))return
 syncing=true
 try{
  const from=monday(today()),to=add(from,35)
  const r=await calendarApi('sync',{from,to,zone:Intl.DateTimeFormat().resolvedOptions().timeZone})
  calendarStatus={connected:true,write:r.write,message:'Zuletzt synchronisiert · '+new Date().toLocaleTimeString('de-CH',{hour:'2-digit',minute:'2-digit'})}
  if(JSON.stringify(state.busy)!==JSON.stringify(r.busy)){state.busy=r.busy;persist(false)}
  if(!$('#modal').innerHTML&&sub!=='editor'&&sub!=='session')render()
  if(r.write){
   weekCache.clear();
   const items=[0,7,14,21].flatMap(offset=>getWeek(add(from,offset)).items).filter(s=>s.day>=today())
   await calendarApi('write',{from:today(),to:add(from,28),events:items.map(s=>({id:s.id,day:s.day,name:s.name,allDay:true})),zone:Intl.DateTimeFormat().resolvedOptions().timeZone})
  }
 }catch(e){
  calendarStatus.message='Kalenderabgleich fehlgeschlagen. '+e.message
  if(force)notify(calendarStatus.message)
  if(sub!=='editor'&&sub!=='session'&&!$('#modal').innerHTML)render()
 }finally{syncing=false}
}
function changed(t){persist();close();render();if(t)notify(t);if(calendarStatus.connected)void syncCalendar()}
function current(){return state.sessions.find(s=>s.sid===sessionId)}
function activePlan(v){const [d,id]=v.split('|');return [d,listDay(d).find(s=>s.id===id)||state.plans.find(s=>s.id===id)]}
document.addEventListener('change',e=>{if(e.target.name==='type')typeFields()})
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]');if(!b||b.disabled)return
 const a=b.dataset.action,v=b.dataset.value||''
 switch(a){
 case 'nav':if(v==='home'){week=monday(today());selectedDay=today()}if(v==='calendar'){month=0;selectedDay=today()}view(v);break
 case 'plans':view('training');break
 case 'settings':settings();break
 case 'close':close();break
 case 'weekmove':week=add(week,Number(v));selectedDay=week;render();break
 case 'pickday':case 'calday':selectedDay=v;render();break
 case 'month':month+=Number(v);render();break
 case 'daycal':selectedDay=v;month=(date(v).getFullYear()-new Date().getFullYear())*12+date(v).getMonth()-new Date().getMonth();view('calendar');break
 case 'new':editing=null;view('training','editor');typeFields();break
 case 'edit':editing=state.plans.find(p=>p.id===v);view('training','editor');typeFields();break
 case 'detail':editing=state.plans.find(p=>p.id===v);view('training','detail');break
 case 'inspect':{const [,p]=activePlan(v);if(p){editing=p;view('training','detail')}break}
 case 'drop':b.closest('.flex-editor-row')?.remove();break
 case 'addexercise':$('#'+v+'rows').insertAdjacentHTML('beforeend',exerciseField(undefined,v));break
 case 'remove':if(confirm('Diesen Trainingstag löschen? Gespeicherte Trainings bleiben erhalten.')){state.plans=state.plans.filter(p=>p.id!==v);persist();view('training');void syncCalendar()}break
 case 'start':case 'manual':{const [d,p]=activePlan(v);if(p)start(p,d);break}
 case 'choose':pick(v);break
 case 'resume':case 'saved':sessionId=v;view('training',a==='saved'?'saved':'session');break
 case 'backsession':view('training');break
 case 'tick':{const s=current(),[i,j]=v.split(':').map(Number),ex=s?.exercises[i];if(!ex||s.done||ex.skipped)break;ex.checks[j]=!ex.checks[j];persist();b.setAttribute('aria-pressed',String(ex.checks[j]));b.innerHTML=ex.checks[j]?icon('check'):j+1;const count=doneSets(s),total=countSets(s),pct=Math.round(count/Math.max(1,total)*100);$('[data-progress-count]').textContent=count+' / '+total+' Sätze';$('[data-progress-pct]').textContent=pct+'%';$('.progressline i').style.width=pct+'%';break}
 case 'skip':{const ex=current()?.exercises[Number(v)];if(ex){ex.skipped=!ex.skipped;persist();render()}break}
 case 'replace':modExercise(v);break
 case 'sessionadd':modExercise('');break
 case 'finish':{const s=current();if(doneSets(s)<countSets(s)&&!confirm('Es sind noch Sätze offen. Training trotzdem abschliessen?'))break;s.done=true;persist();view('training','saved');notify('Training gespeichert');void syncCalendar();break}
 case 'reopen':current().done=false;persist();view('training','session');break
 case 'discard':if(confirm('Dieses offene Training verwerfen?')){state.sessions=state.sessions.filter(s=>s.sid!==sessionId);persist();view('training');void syncCalendar()}break
 case 'hours':hours(v);break
 case 'blockday':state.days[v]=[];changed('Tag freigehalten');break
 case 'allowday':delete state.days[v];changed('Tag freigegeben');break
 case 'off':state.days[v]=[];changed('Tag freigehalten');break
 case 'reset':delete state.days[v];changed('Standardzeiten übernommen');break
 case 'account':accountHub();break
 case 'login':login();break
 case 'linkpassword':linkPassword();break
 case 'verifyemail':case 'refreshaccount':case 'accountreset':{
  b.disabled=true
  try{await accountAction(a==='verifyemail'?'verify':a==='refreshaccount'?'refresh':'accountReset');accountHub();notify(a==='verifyemail'?'Bestätigungs-E-Mail gesendet':a==='accountreset'?'Prüfe dein E-Mail-Postfach':account.verified?'E-Mail bestätigt':'E-Mail noch nicht bestätigt')}
  catch(err){fail(err.message);b.disabled=false}break}

 case 'register':login(true);break
 case 'google':try{await accountAction('google');close()}catch(err){fail(err.message)}break
 case 'logout':try{if(calendarStatus.connected){await calendarApi('disconnect');calendarStatus={connected:false};state.busy={};persist(false)}await accountAction('logout');close()}catch(err){fail(err.message)}break
 case 'resetpassword':{const email=$('#authform').elements.email;if(!email.reportValidity())break;b.disabled=true;try{await accountAction('resetPassword',email.value);notify('Prüfe dein E-Mail-Postfach')}catch(err){fail(err.message)}finally{b.disabled=false}break}
 case 'apple':apple();break
 case 'sync':close();await syncCalendar(true);notify(calendarStatus.message);break
 case 'disconnect':if(confirm('iCloud-Verbindung trennen? Bestehende Kalendereinträge bleiben erhalten.')){try{await calendarApi('disconnect');calendarStatus={connected:false};state.busy={};changed()}catch(err){fail(err.message)}}break
 case 'writecal':try{b.disabled=true;const r=await calendarApi('enable',{enabled:!calendarStatus.write});calendarStatus.write=r.write;apple();void syncCalendar(true)}catch(err){fail(err.message);b.disabled=false}break
 }
})
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,d=new FormData(f)
 if(f.id==='planform'){
  const t=d.get('type'),exercises=[...f.querySelectorAll('.flex-editor-row')].filter(r=>!r.querySelector('input').disabled&&r.querySelector('[name=exercise]').value.trim()).map(r=>{const kind=r.dataset.kind,n=Number(r.querySelector('[name=amount]').value);return {name:r.querySelector('[name=exercise]').value.trim(),kind,sets:kind==='cardio'?1:n,...(kind==='cardio'?{minutes:n}:{})}})
  if(!d.get('title').trim()||!exercises.length||(t==='mixed'&&new Set(exercises.map(e=>e.kind)).size!==2)){notify('Bitte Name und Übungen für jede Trainingsart eingeben.');return}
  const p={id:editing?.id||uid(),name:d.get('title').trim(),type:t,groups:d.getAll('group'),exercises}
  state.plans=editing?.id?state.plans.map(x=>x.id===p.id?p:x):[...state.plans,p]
  persist();view('training');notify('Trainingstag gespeichert');void syncCalendar()
 }
 if(f.id==='hoursform'){const start=mins(d.get('start')),end=mins(d.get('end'));if(start>=end)return fail('Endzeit muss nach Startzeit liegen.');const day=f.dataset.day;if(day)state.days[day]=[{start,end}];else state.hours=[{start,end}];changed()}
 if(f.id==='sessionexercise'){const ex={name:d.get('title').trim(),sets:Number(d.get('sets')),kind:'strength',checks:Array(Number(d.get('sets'))).fill(false)};if(!ex.name)return fail('Bitte einen Namen eingeben.');const s=current(),i=f.dataset.index;if(i==='')s.exercises.push(ex);else {const old=s.exercises[Number(i)];s.exercises[Number(i)]=old.kind==='cardio'?{...ex,kind:'cardio',minutes:old.minutes,sets:1,checks:[false]}:ex}changed()}
 if(f.id==='authform'){
  const b=f.querySelector('button[type=submit],button');b.disabled=true
  try{await accountAction(f.dataset.mode,d.get('email'),d.get('password'));if(f.dataset.mode==='link')accountHub();else close()}
  catch(err){fail(err.message);b.disabled=false}
 }
 if(f.id==='appleform'){
  const b=f.querySelector('button')
  if(b.disabled)return
  b.disabled=true
  b.textContent='Verbindung wird hergestellt …'
  f.parentElement.querySelector('.flex-error').hidden=true
  try{
   const r=await calendarApi('connect',{email:d.get('email'),password:d.get('password')})
   calendarStatus={connected:true,write:r.write,message:'Kalender wird synchronisiert …'}
  }catch(err){
   b.textContent='Kalender verbinden'
   b.disabled=false
   if(f.isConnected)fail(err.message)
   else notify(err.message)
   return
  }
  f.reset()
  if(f.isConnected)close()
  render()
  notify('iCloud verbunden. Kalender wird synchronisiert …')
  await syncCalendar(true)
  notify(calendarStatus.message)
 }
})
render()
connect((info,remote)=>{
 if(account.uid!==info.uid){const guest=account.uid?null:state;account=info;state=read();const migrated=migrate(remote);if(migrated&&migrated.updated>=state.updated)state={...migrated,busy:state.busy};else if(info.uid&&!state.updated&&guest?.updated&&remote===null)state=guest;localStorage.setItem(sk(),JSON.stringify(state));if(info.uid&&(remote===null||state.updated>(remote?.updated||0)))saveCloud(state);view('home')}
 else{account=info;const migrated=migrate(remote);if(migrated&&migrated.updated>state.updated){state={...migrated,busy:state.busy};localStorage.setItem(sk(),JSON.stringify(state));if(sub!=='editor'&&!$('#modal').innerHTML)render()}if($('#syncStatus'))$('#syncStatus').textContent=info.status}
})
calendarApi('status').then(r=>{if(!calendarStatus.connected&&r.connected){calendarStatus=r;void syncCalendar()}}).catch(()=>{})
setInterval(()=>{if(!document.hidden)void syncCalendar()},60000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(sub!=='editor'&&sub!=='session'&&!$('#modal').innerHTML)render();void syncCalendar()}})
window.addEventListener('focus',()=>{if(!document.hidden)void syncCalendar()})
window.addEventListener('online',()=>void syncCalendar())
if('serviceWorker'in navigator)navigator.serviceWorker.register('/flex/worker.js',{scope:'/flex',updateViaCache:'none'}).catch(()=>{})
