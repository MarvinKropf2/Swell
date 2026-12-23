import {key, date, add, monday, clock, mins, timeOf, schedule, availability, intersects} from './planner.mjs?v=1'
import {calendar, parseBusy} from './calendar.mjs?v=1'
import {connect, saveCloud, accountAction} from './cloud.mjs?v=1'

const $ = s => document.querySelector(s)
const main = $('#main'), sheet = $('dialog')
const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`
const esc = s => String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const today = () => key(new Date())
const fmt = (day,options={weekday:'long',day:'numeric',month:'long'}) => date(day).toLocaleDateString('de-CH',options)
const short = day => fmt(day,{day:'numeric',month:'short'})
const weekday = day => ['So','Mo','Di','Mi','Do','Fr','Sa'][date(day).getDay()]
const times = r => clock(r.start)+'–'+clock(r.end)
const freeText = ranges => ranges.length ? ranges.map(times).join(' · ') : 'Kein Zeitfenster'
const kind = p => p.type==='cardio'?'Cardio':'Kraft'
const uid = () => crypto.randomUUID()
const groups = ['Beine','Po','Rücken','Brust','Schultern','Arme','Bauch']
const tabs = {home:['home','Heute'],week:['calendar','Woche'],plans:['weight','Trainings']}
const blank = () => ({plans:[],sessions:[],hours:[{start:480,end:1260}],days:{},busy:{},updated:0})
let account = {uid:'',status:'Auf diesem Gerät'}, page='home', week=monday(today())
let result, selected, toastTimer, lastDay=today()
const storageKey = () => 'swell.flex.v1.'+(account.uid||'local')
function read() {
  try { return JSON.parse(localStorage.getItem(storageKey())) || blank() }
  catch { return blank() }
}
let state=read()
function toast(text) {
  const el=$('#notice')
  el.textContent=text
  el.hidden=false
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>el.hidden=true,3300)
}
function persist() {
  state.updated=Date.now()
  try { localStorage.setItem(storageKey(),JSON.stringify(state)) }
  catch { toast('Gerätespeicher voll. Änderungen sind lokal ungesichert.') }
  if (account.uid) saveCloud(state)
}
function close() { sheet.close();sheet.innerHTML='' }
function modal(title,body) {
  sheet.innerHTML=`<div class="row sheethead"><h2 id="sheetTitle">${esc(title)}</h2>
    <button data-action="close" class="circle" aria-label="Schliessen">${icon('close')}</button></div>
    <div class="stack">${body}<div class="error" role="alert" hidden></div></div>`
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop=0
}
function error(message) {
  const el=sheet.querySelector('.error')
  if (!el) return toast(message)
  el.hidden=false;el.textContent=message;el.scrollIntoView({block:'nearest'})
}
function go(tab,day=today()) {
  close();page=tab;week=monday(day);render();window.scrollTo(0,0)
}
function btn(action,label,style='secondary',value='') {
  return `<button type="button" class="${style}" data-action="${action}" data-value="${esc(value)}">${label}</button>`
}
const badge = id => `<span class="badge">${icon(id)}</span>`
function entry(action,id,title,sub,value='',style='') {
  return btn(action,`${badge(id)}<span class="grow"><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>${icon('chevron')}`,'entry '+style,value)
}
function dayItems(day) {return result.items.filter(s=>s.day===day)}
function dayStatus(day) {
  const items=dayItems(day)
  return !items.length?'':items.every(s=>s.done)?'done':'next'
}
function dayStrip() {
  return '<div class="week">'+Array.from({length:7},(_,i)=>{
    const day=add(week,i)
    return btn('day',`${weekday(day)}<b>${date(day).getDate()}</b>`,`day ${dayStatus(day)} ${day===today()?'today':''}`,day)
  }).join('')+'</div>'
}
function sessionEntry(s) {
  const detail = s.done?'Erledigt':s.sid?`${s.checked.length} von ${s.exercises.length} Übungen`:`${s.minutes} Min. · ${kind(s)}`
  return entry('session',s.done?'check':s.type==='cardio'?'activity':'weight',s.name,
    times(s)+' · '+detail,result.items.indexOf(s),s.type+(s.done?' finished':''))
}
function setup() {
  return `<div class="hero"><div class="over">Dein Wochenplan</div><h2>Was möchtest du trainieren?</h2>
    <p>Lege Übungen, Dauer und Häufigkeit fest. SWELL findet passende Zeiten.</p>
    ${btn('new','Training erstellen '+icon('arrow'),'primary compact')}</div>
    <h2 class="section">Deine Zeiten</h2><div class="card list">
    ${entry('week','calendar','Freie Zeiten','Für jeden Tag einzeln anpassen')}
    ${entry('apple','activity','Apple Kalender','Schichten berücksichtigen')}</div>`
}
function warnings() {
  if (!result.missing.length || add(week,6)<today()) return ''
  return `<div class="warn">Kein passendes Zeitfenster für ${result.missing.map(p=>p.count+' × '+esc(p.name)).join(', ')}. Passe deine freien Zeiten an.</div>`
}
function home() {
  const header=`<div class="over">${fmt(today())}</div><h1>Heute</h1>`
  if (!state.plans.length && !result.items.length) return header+setup()
  const items=dayItems(today()), next=result.items.find(s=>!s.done)
  const done=result.items.filter(s=>s.done).length
  const goal=result.items.length+result.missing.reduce((n,p)=>n+p.count,0)
  const active=next?.day===today()
  return header+`<div class="hero">
    <div class="over">${active?'Heute geplant':next?'Als Nächstes':'Deine Woche'}</div>
    <h2>${next?esc(next.name):done&&done===goal?'Wochenziel erreicht':'Heute ist Pause'}</h2>
    <p>${next?`${active?'Heute':weekday(next.day)+', '+short(next.day)} · ${times(next)}<br>${next.exercises.length} Übungen · ${next.minutes} Min.`:'Du kannst deine Zeiten jederzeit anpassen.'}</p>
    ${next?btn('session',(active?(next.sid?'Fortsetzen':'Zum Training'):'Ansehen')+' '+icon('arrow'),'primary compact',result.items.indexOf(next)):btn('week','Zur Woche','primary compact')}
    </div>
    <div class="row section"><h2>Diese Woche</h2>${btn('week',done+' von '+goal+' erledigt '+icon('chevron'),'link')}</div>
    ${dayStrip()}${warnings()}
    <div class="row section"><h2>Heute</h2>${btn('hours','Zeiten ändern','link',today())}</div>
    ${items.length?'<div class="card list">'+items.map(sessionEntry).join('')+'</div>':`<div class="card list">${entry('day','moon','Kein Training geplant',freeText(availability(state,today())),today())}</div>`}
    ${btn('extra','Anderes Training starten','link wide',today())}`
}
function weekPage() {
  const rows=Array.from({length:7},(_,i)=>{
    const day=add(week,i), items=dayItems(day)
    const lines=items.map(s=>`<span class="${s.type} ${s.done?'finished':''}"><b>${clock(s.start)}</b> ${esc(s.name)} ${s.done?'✓':''}</span>`).join('')
    return btn('day',`<span class="daynum ${dayStatus(day)}"><span>${weekday(day)}</span>${date(day).getDate()}</span>
      <span class="grow weekrow">${lines||'<span>'+(day===today()?'Heute · ':'')+'Kein Training</span>'}
      <small>${freeText(availability(state,day))}</small></span>${icon('chevron')}`,'',day)
  }).join('')
  return `<div class="row"><h1>Woche</h1>${btn('week','Heute','link')}</div>
    <div class="row"><button class="circle" data-action="prev" aria-label="Vorherige Woche">${icon('back')}</button>
    <h2>${short(week)} – ${short(add(week,6))}</h2>
    <button class="circle" data-action="next" aria-label="Nächste Woche">${icon('chevron')}</button></div>
    <div class="stack section">${warnings()}<div class="card list">${rows}</div>
    <p>Tippe auf einen Tag, um deine Zeiten zu ändern. Kalendertermine sind bereits abgezogen.</p>
    ${btn('apple',icon('calendar')+' Apple Kalender')+btn('hours','Standardzeiten ändern','link')}</div>`
}
function planPage() {
  const rows=state.plans.map(p=>entry('edit',p.type==='strength'?'weight':'activity',p.name,
    `${p.count?p.count+'× pro Woche':'Pausiert'} · ${p.minutes} Min. · ${p.exercises.length} Übungen`,p.id,p.type)).join('')
  const total = type=>state.plans.filter(p=>p.type===type).reduce((n,p)=>n+p.count,0)
  return `<div class="over">Dein Plan</div><h1>Trainings</h1>`+(!rows?setup():`<div class="stack">
    <div class="card list">${rows}</div>${btn('new','+ Training erstellen','primary')}
    <div class="card stack"><h2>${total('strength')}× Kraft · ${total('cardio')}× Cardio</h2>
    <p>SWELL verteilt deine Einheiten auf freie Zeiten und berücksichtigt, welche Muskeln zuletzt dran waren. Cardio passt bevorzugt auf Krafttage oder ans Wochenende.</p>
    ${btn('week','Wochenplan öffnen '+icon('arrow'),'link')}</div></div>`)
}
function render() {
  if (page!=='week') week=monday(today())
  const prior=week>monday(today())?schedule(state,add(week,-7)).items.filter(s=>!s.sid):[]
  result=schedule(state,week,new Date(),prior)
  main.innerHTML=page==='home'?home():page==='week'?weekPage():planPage()
  $('nav').innerHTML=Object.entries(tabs).map(([id,[glyph,title]])=>
    `<button data-action="${id}" ${page===id?'aria-current="page"':''}>${icon(glyph)}${title}</button>`).join('')
}


function edit(id) {
  const p=state.plans.find(p=>p.id===id)
  modal(p?'Training ändern':'Training erstellen',`<form id="planForm" data-id="${id||''}">
    <label>Name<input name="title" required maxlength="60" placeholder="z. B. Unterkörper" value="${esc(p?.name)}"></label>
    <div class="split"><label>Training<select name="type"><option value="strength">Kraft</option>
      <option value="cardio" ${p?.type==='cardio'?'selected':''}>Cardio</option></select></label>
    <label>Pro Woche<select name="count">${Array.from({length:8},(_,i)=>`<option value="${i}" ${i===(p?.count??1)?'selected':''}>${i?i+'×':'Pausiert'}</option>`).join('')}</select></label></div>
    <label>Dauer in Minuten<input name="minutes" type="number" inputmode="numeric" min="1" max="360" required value="${p?.minutes??60}"></label>
    <fieldset><legend>Muskelgruppen <span class="sub"> · optional</span></legend>
    <div class="chips">${groups.map(g=>`<label><input type="checkbox" name="group" value="${g}" ${p?.groups.includes(g)?'checked':''}><span>${g}</span></label>`).join('')}</div></fieldset>
    <label>Übungen · eine pro Zeile<textarea name="exercises" rows="5" maxlength="2600" placeholder="Beinpresse&#10;Hip Thrusts&#10;Ausfallschritte">${esc(p?.exercises.join('\n'))}</textarea></label>
    <button class="primary">Speichern</button>
    ${p?btn('remove','Training löschen','danger',id):''}</form>`)
}
function dayPanel(day) {
  const items=dayItems(day)
  const busy=state.busy[day]||[]
  modal(fmt(day),`${items.length?'<div class="card list">'+items.map(sessionEntry).join('')+'</div>':'<p>Kein Training geplant.</p>'}
    ${day<=today()?btn('extra',day===today()?'Training auswählen':'Training nachtragen','secondary',day):''}
    <div class="card stack"><h3>Freie Zeiten</h3><p>${freeText(availability(state,day))}</p>
    ${busy.length?'<small>Im Kalender belegt · '+freeText(busy)+'</small>':''}
    ${btn('hours','Zeiten ändern','secondary',day)}</div>`)
}
function slot(r) {
  return `<div class="slot"><input type="time" name="start" aria-label="Von" required value="${clock(r.start)}"><span>bis</span>
    <input type="time" name="end" aria-label="Bis" required value="${clock(r.end)}">
    <button type="button" data-action="drop" aria-label="Zeitfenster entfernen">${icon('close')}</button></div>`
}
function hours(day) {
  const ranges=state.days[day]??state.hours
  modal(day?fmt(day):'Standardzeiten',`<form id="hoursForm" data-day="${day}">
    <p>${day?'Wann hast du Zeit? Entferne alle Zeitfenster für einen freien Tag.':'Gilt für alle Tage ohne eigene Zeiten.'} Kalendertermine werden automatisch abgezogen.</p>
    <div id="slots" class="stack">${ranges.map(slot).join('')}</div>
    ${btn('append','+ Zeitfenster','secondary')}
    <button class="primary">Woche neu planen</button>
    ${day?btn('off','Kein Training an diesem Tag','link',day):''}
    ${state.days[day]?btn('reset','Standardzeiten verwenden','link',day):''}</form>`)
}
function extra(day) {
  selected=day
  if (!state.plans.length) return edit('')
  modal(day===today()?'Training auswählen':'Training nachtragen',`<div class="card list">${state.plans.map(p=>
    entry('pick',p.type==='cardio'?'activity':'weight',p.name,kind(p)+' · '+p.minutes+' Min.',p.id,p.type)).join('')}</div>`)
}
function showSession(s) {
  selected=s
  const count=s.checked?.length||0, total=s.exercises.length
  const canStart=s.day<=today()&&!s.done
  const rows=s.exercises.map((e,i)=>{
    const checked=s.checked?.includes(i)
    return `<button data-action="tick" data-value="${i}" aria-pressed="${!!checked}" ${canStart?'':'disabled'}>
      <span class="tick">${checked?icon('check'):''}</span><span class="exercise">${esc(e)}</span></button>`
  }).join('')
  modal(s.name,`<div class="row"><p>${short(s.day)} · ${times(s)} · ${kind(s)}</p><strong>${count}/${total}</strong></div>
    <progress max="${total}" value="${count}"></progress><div class="card list">${rows}</div>
    ${s.done?'<p>Training abgeschlossen.</p>':canStart?`<button class="primary" data-action="finish" ${count===total?'':'disabled'}>Training abschliessen</button>`:'<p>Die Checkliste ist am Trainingstag verfügbar.</p>'}
    ${s.sid?btn('discard',s.done?'Abschluss rückgängig machen':'Fortschritt verwerfen','link'):btn('hours','Zeiten ändern','link',s.day)}`)
}
function tick(index) {
  const s=selected
  if (s.done || s.day>today()) return
  if (!s.sid) {
    s.sid=uid();s.checked=[]
    state.sessions.push(s)
  }
  if (s.checked.includes(index)) s.checked=s.checked.filter(i=>i!==index)
  else s.checked.push(index)
  const scroll=sheet.scrollTop
  persist();render();showSession(s);sheet.scrollTop=scroll
}
function change(msg) {
  persist();close();render()
  if (msg) toast(msg)
}
function apple() {
  const dates=Object.keys(state.busy).sort()
  const open=result.items.filter(s=>!s.done&&s.day>=today())
  modal('Apple Kalender',`<div class="card stack">
    <h3>Schichten übernehmen</h3>
    <p>${dates.length?`Belegte Zeiten an ${dates.length} Tagen · ${short(dates[0])} bis ${short(dates.at(-1))}.`:'Übernimm nur Start und Ende deiner Termine mit einem iPhone-Kurzbefehl.'}</p>
    <details><summary>Kurzbefehl einmal einrichten</summary><ol>
    <li>Öffne „Kurzbefehle“ auf dem iPhone, tippe auf + und füge „Kalenderereignisse suchen“ hinzu. Wähle deinen Arbeitskalender und die nächsten 28 Tage. Erlaube Kalenderzugriff.</li>
    <li>Füge „Mit jedem wiederholen“ hinzu. Nimm in der Schleife zweimal „Datum formatieren“. Wähle jeweils das Wiederholungsobjekt und einmal Startdatum, einmal Enddatum. Verwende das eigene Format <b>yyyy-MM-dd HH:mm</b>.</li>
    <li>Füge in der Schleife „Text“ ein. Setze die beiden formatierten Daten als Variablen ein, getrennt durch <b>|</b>.</li>
    <li>Kombiniere nach der Schleife die Wiederholungsergebnisse mit neuen Zeilen und wähle „In die Zwischenablage kopieren“. Führe den Kurzbefehl aus und füge den Text unten ein.</li>
    </ol><p>Bei Schichtänderungen erneut ausführen. Verwende einen separaten Kalender für exportierte Trainings, damit sie keine Zeiten blockieren.</p></details>
    <form id="busyForm">
    <label>Belegte Zeiten<textarea name="busy" rows="3" required placeholder="2026-12-28 14:00|2026-12-28 21:00"></textarea></label>
    <label>Puffer davor und danach<select name="buffer">${[0,15,30,45,60,90,120,180].map(n=>`<option value="${n}">${n} Min.</option>`).join('')}</select></label>
    <button class="primary">${dates.length?'Bisherige Zeiten ersetzen':'Zeiten übernehmen'}</button></form>
    ${dates.length?btn('clearBusy','Kalenderzeiten entfernen','link'):''}</div>
    <div class="card stack"><h3>Trainings exportieren</h3>
    <p>${short(week)} – ${short(add(week,6))} · ${open.length} offene Einheiten. Die Kalenderdatei ist eine Momentaufnahme. Änderungen werden nicht automatisch übernommen.</p>
    ${open.length?btn('export','Woche als .ics speichern'):''}</div>`)
}
function download() {
  const file=new Blob([calendar(result.items.filter(s=>!s.done&&s.day>=today()))],{type:'text/calendar;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file);a.download='SWELL-'+week+'.ics'
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}


function settings() {
  modal('Einstellungen',`<div class="card list">
    ${entry('hours','calendar','Standardzeiten',freeText(state.hours))}
    ${entry('apple','activity','Apple Kalender','Schichten und Wochenexport')}
    </div><div class="card stack"><h3>${esc(account.email||'Auf diesem Gerät')}</h3>
    <p id="syncStatus">${esc(account.status)}</p>
    <p>${account.uid?'Dein Plan und deine Checklisten sind von der Hauptversion getrennt.':'Du kannst ohne Konto starten. Mit einem eigenen Swell-Konto kannst du deine Trainings sichern.'} Importierte Kalenderzeiten bleiben auf diesem Gerät.</p>
    ${account.uid?btn('logout','Abmelden'):btn('login','Anmelden oder registrieren')}</div>`)
}
function login(register=false) {
  modal(register?'Registrieren':'Anmelden',`<form id="authForm" data-mode="${register?'register':'login'}">
    <label>E-Mail<input name="email" type="email" autocomplete="username" autocapitalize="none" required></label>
    <label>Passwort<input type="password" name="password" minlength="6" autocomplete="${register?'new-password':'current-password'}" required></label>
    <p>Ein neues, leeres Konto übernimmt den lokalen Trainingsplan dieses Geräts. Bei einem vorhandenen Plan bleibt der lokale Plan separat.</p>
    <button class="primary">${register?'Konto erstellen':'Anmelden'}</button>
    ${btn(register?'login':'register',register?'Ich habe ein Konto':'Konto erstellen','secondary')}
    ${register?'':btn('resetPassword','Passwort vergessen','link')}</form>`)
}
async function auth(action) {
  const form=$('#authForm')
  const values=form?new FormData(form):null
  if (action==='resetPassword'&&!form.elements.email.reportValidity()) return
  const buttons=[...sheet.querySelectorAll('button')]
  buttons.forEach(b=>b.disabled=true)
  try {
    await accountAction(action,values?.get('email')?.trim(),values?.get('password'))
    close()
    if (action==='resetPassword') toast('Prüfe dein E-Mail-Postfach.')
  } catch(err) { error(err.message) }
  finally {buttons.forEach(b=>b.disabled=false)}
}

document.addEventListener('submit',event=>{
  event.preventDefault()
  const form=event.target, data=new FormData(form), d=form.dataset
  if(form.id==='authForm') return auth(d.mode)
  if(form.id==='planForm') {
    const name=data.get('title').trim()
    if (!name) return error('Gib deinem Training einen Namen.')
    const exercises=data.get('exercises').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
    const type=data.get('type')
    if(!exercises.length && type==='strength') return error('Trage mindestens eine Übung ein.')
    const plan={id:d.id||uid(),name,exercises:exercises.length?exercises:[name],type,
      minutes:Number(data.get('minutes')),groups:data.getAll('group'),count:Number(data.get('count'))}
    if(d.id) state.plans=state.plans.map(p=>p.id===d.id?plan:p)
    else state.plans.push(plan)
    if (!d.id) page='plans'
    change('Training gespeichert')
  }
  if(form.id==='hoursForm') {
    const end=data.getAll('end')
    const slots=data.getAll('start').map((s,i)=>({start:mins(s),end:mins(end[i])})).sort((a,b)=>a.start-b.start)
    if (slots.some((r,i)=>r.start>=r.end || i&&intersects(r,slots[i-1]))) return error('Prüfe die Reihenfolge und Überschneidungen deiner Zeiten.')
    if (d.day) state.days[d.day]=slots
    else state.hours=slots
    change('Zeiten gespeichert')
  }
  if(form.id==='busyForm') {
    try {state.busy=parseBusy(data.get('busy'),Number(data.get('buffer')))}
    catch(err) {return error(err.message)}
    change('Kalenderzeiten übernommen')
  }
})

document.addEventListener('click',event=>{
  const b=event.target.closest('[data-action]')
  if(!b||b.disabled) return
  const {action,value:v=''}=b.dataset
  if(Object.hasOwn(tabs,action)) return go(action)
  switch(action) {
    case 'close': close();break
    case 'settings': settings();break
    case 'login': login();break
    case 'register': login(true);break
    case 'resetPassword':case 'logout': auth(action);break
    case 'new':case 'edit':edit(v);break
    case 'remove':
      if(confirm('Training aus dem Plan löschen? Gestartete Einheiten bleiben erhalten.')) {
        state.plans=state.plans.filter(p=>p.id!==v);change('Training gelöscht')
      }
      break
    case 'prev':case 'next': go('week',add(week,action==='next'?7:-7));break
    case 'day': dayPanel(v);break
    case 'hours': hours(v);break
    case 'append': $('#slots').insertAdjacentHTML('beforeend',slot({start:1020,end:1140}));break
    case 'drop': b.closest('.slot').remove();break
    case 'reset': delete state.days[v];change();break
    case 'off': state.days[v]=[];change('Tag freigehalten');break
    case 'extra': extra(v);break
    case 'pick': {
      const p=state.plans.find(p=>p.id===v)
      const start=Math.min(1440-p.minutes,selected===today()?timeOf(new Date()):720)
      showSession({...p,day:selected,start,end:start+p.minutes})
      break
    }
    case 'session': showSession(result.items[Number(v)]);break
    case 'tick': tick(Number(v));break
    case 'finish':
      if(selected.sid && selected.checked.length===selected.exercises.length) {
        selected.done=true;change('Training abgeschlossen ✓')
      }
      break
    case 'discard':
      if(selected.done) {selected.done=false;change('Training wieder geöffnet')}
      else if(confirm('Diese Checkliste wirklich verwerfen?')) {
        state.sessions=state.sessions.filter(s=>s.sid!==selected.sid);change('Fortschritt verworfen')
      }
      break
    case 'apple': apple();break
    case 'clearBusy':
      if(confirm('Alle importierten Zeiten von diesem Gerät entfernen?')) { state.busy={};change() }
      break
    case 'export': download();break
  }
})

function refresh() {
  if(sheet.open) return
  if(lastDay!==today()) {
    if(week===monday(lastDay)) week=monday(today())
    lastDay=today()
  }
  render()
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden) refresh()})
setInterval(refresh,60000)
render()
connect((info,remote)=>{
  if (account.uid!==info.uid) {
    close()
    const guest=!account.uid?state:null
    account=info
    const local=read()
    state=local
    if(remote && remote.updated>=local.updated) state={...remote,busy:local.busy}
    else if(info.uid && !local.updated && guest?.updated && remote===null) {
      state=guest
      localStorage.setItem(storageKey(),JSON.stringify(state))
      localStorage.removeItem('swell.flex.v1.local')
    }
    if(info.uid && state.updated>0) {
      localStorage.setItem(storageKey(),JSON.stringify(state))
      if(remote===null || state.updated>remote?.updated) saveCloud(state)
    }
    go('home')
  } else {
    account=info
    if(remote && remote.updated>state.updated) {
      state={...remote,busy:state.busy}
      localStorage.setItem(storageKey(),JSON.stringify(state))
      close();render()
    }
    if($('#syncStatus')) $('#syncStatus').textContent=info.status
  }
})


if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/flex/worker.js',{scope:'/flex',updateViaCache:'none'})
    .catch(()=>console.warn('Offline-Modus nicht verfügbar'))
}
