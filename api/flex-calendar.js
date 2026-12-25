const crypto=require('node:crypto')
const COOKIE='swell_flex_calendar'
const ROOT='https://caldav.icloud.com/'
const NS='xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"'
const xml=(tag,inner)=>'<?xml version="1.0" encoding="UTF-8"?><'+tag+' '+NS+'>'+inner+'</'+tag+'>'
const prop=(...names)=>xml('D:propfind','<D:prop>'+names.map(n=>'<'+n+'/>').join('')+'</D:prop>')
const unescape=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&#x([0-9a-f]+);|&#(\d+);|&(amp|lt|gt|quot|apos);/gi,(_,x,n,c)=>x||n?String.fromCodePoint(parseInt(x||n,x?16:10)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[c]))
function tags(s,name){return [...s.matchAll(new RegExp('<(?:[\\w.-]+:)?'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?'+name+'\\s*>','gi'))].map(x=>x[1])}
const first=(s,n)=>tags(s,n)[0]||''
const href=s=>unescape(first(s,'href')).trim()
const exists=(s,n)=>new RegExp('<(?:[\\w.-]+:)?'+n+'(?:[\\s/>])','i').test(s)
const fail=(message,status=400)=>Object.assign(new Error(message),{status})
function appleCredentials(email,password){
 if(typeof email!=='string'||email.length>180)throw fail('Bitte gib die E-Mail-Adresse deines Apple Accounts ein.')
 email=email.replace(/[\u200b-\u200f\u2060\ufeff]/g,'').trim()
 if(email.length>150||!/^[^:@\s]+@[^:@\s]+$/.test(email))throw fail('Bitte prüfe die E-Mail-Adresse deines Apple Accounts.')
 // Pasted Apple passwords can contain non-breaking hyphens or invisible formatting.
 const invalid='Das App-spezifische Passwort muss aus vier Gruppen mit je vier Zeichen bestehen.'
 if(typeof password!=='string'||password.length>100)throw fail(invalid)
 const value=password.replace(/[\s\u200b-\u200f\u2060\ufeff]/g,'').replace(/[\u2010-\u2015\u2212\ufe63\uff0d]/g,'-')
 if(!/^[a-z0-9]{4}(?:-?[a-z0-9]{4}){3}$/i.test(value))throw fail(invalid)
 return {email,password:value.replaceAll('-','').match(/.{4}/g).join('-')}
}
function allowed(raw,base=ROOT){const u=new URL(raw,base);if(u.protocol!=='https:'||! /^(?:p\d+-)?caldav\.icloud\.com$/i.test(u.hostname)||u.port||u.username||u.password)throw fail('Ungültiger iCloud Kalender-Endpunkt.');return u}
function key(){const k=process.env.SWELL_FLEX_CALENDAR_KEY;if(!k||! /^[a-f0-9]{64}$/i.test(k))throw fail('Kalenderdienst noch nicht eingerichtet.',503);return Buffer.from(k,'hex')}
function seal(data){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key(),iv),payload=Buffer.concat([c.update(JSON.stringify(data)),c.final()]);return Buffer.concat([iv,c.getAuthTag(),payload]).toString('base64url')}
function open(req){const raw=(req.headers.cookie||'').split(/;\s*/).find(s=>s.startsWith(COOKIE+'='))?.split('=')[1];if(!raw)return null;try{const b=Buffer.from(raw,'base64url'),d=crypto.createDecipheriv('aes-256-gcm',key(),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));const obj=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]));return obj.expires>Date.now()?obj:null}catch{return null}}
function cookie(res,data){res.setHeader('Set-Cookie',COOKIE+'='+(data?seal({...data,expires:Date.now()+180*86400000}):'')+'; Path=/api/flex-calendar; HttpOnly; Secure; SameSite=Strict; Max-Age='+(data?15552000:0))}
async function dav(auth,url,method,body='',depth='0',extra={}){
 let u=allowed(url)
 for(let i=0;i<4;i++){
  const response=await fetch(u,{method,redirect:'manual',headers:{Authorization:'Basic '+Buffer.from(auth.email+':'+auth.password).toString('base64'),Depth:depth,'Content-Type':method==='PUT'?'text/calendar; charset=utf-8':'application/xml; charset=utf-8',...extra},body:body||undefined,signal:AbortSignal.timeout(14000)})
  if([301,302,307,308].includes(response.status)){u=allowed(response.headers.get('location'),u);continue}
  if(response.status===401||response.status===403)throw fail('Apple hat den Kalenderzugriff abgelehnt. Prüfe dein App-spezifisches Passwort und die Kalenderfreigabe.',401)
  if(!response.ok&&!(method==='DELETE'&&response.status===404))throw fail('iCloud Kalender antwortet mit Status '+response.status+'.',502)
  const content=await response.text();if(content.length>8000000)throw fail('Zu viele Kalenderdaten.',502)
  return {url:u.toString(),body:content}
 }
 throw fail('iCloud Weiterleitung fehlgeschlagen.',502)
}
async function discover(auth){
 const principal=await dav(auth,ROOT,'PROPFIND',prop('D:current-user-principal'))
 const p=href(first(principal.body,'current-user-principal'));if(!p)throw fail('Apple Kalenderkonto nicht gefunden.',502)
 const homeResult=await dav(auth,allowed(p,principal.url),'PROPFIND',prop('C:calendar-home-set'))
 const home=href(first(homeResult.body,'calendar-home-set'));if(!home)throw fail('iCloud Kalender nicht gefunden.',502)
 return allowed(home,homeResult.url).toString()
}
async function calendars(auth){
 const r=await dav(auth,auth.home,'PROPFIND',prop('D:displayname','D:resourcetype','C:supported-calendar-component-set'),'1')
 return tags(r.body,'response').filter(x=>exists(first(x,'resourcetype'),'calendar')&&href(x)).map(x=>({name:unescape(first(x,'displayname')),url:allowed(href(x),r.url).toString()}))
}
const compact=(s)=>s.replaceAll('-','')
const dateOk=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
function range(body){if(!dateOk(body.from)||!dateOk(body.to)||body.to<=body.from||(Date.parse(body.to)-Date.parse(body.from))/86400000>42)throw fail('Ungültiger Kalenderzeitraum.');try{new Intl.DateTimeFormat('en',{timeZone:body.zone}).format()}catch{throw fail('Ungültige Zeitzone.')}return [compact(body.from)+'T000000Z',compact(body.to)+'T235959Z']}
function query(start,end){return xml('C:calendar-query','<D:prop><D:getetag/><C:calendar-data><C:expand start="'+start+'" end="'+end+'"/></C:calendar-data></D:prop><C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT"><C:time-range start="'+start+'" end="'+end+'"/></C:comp-filter></C:comp-filter></C:filter>')}
function events(s){
 return [...s.replace(/\r?\n[ \t]/g,'').matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/g)].map(m=>{
  const fields={}
  for(const line of m[1].split(/\r?\n/)){const i=line.indexOf(':');if(i<0)continue;const [name,...params]=line.slice(0,i).split(';');fields[name]={value:line.slice(i+1),params}}
  return fields
 })
}
const parts=(ms,zone)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(ms).map(p=>[p.type,p.value]))
function wallToMs(day,hour,minute,second,zone){
 const target=Date.parse(day+'T'+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')+':'+String(second).padStart(2,'0')+'Z')
 let ms=target
 for(let i=0;i<3;i++){const p=parts(ms,zone),seen=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z');ms+=target-seen}
 return ms
}
function parseTime(field,zone){
 if(!field)return NaN
 const m=field.value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/)
 if(!m)return NaN
 const day=m[1]+'-'+m[2]+'-'+m[3],tz=field.params.find(v=>v.startsWith('TZID='))?.slice(5).replaceAll('"','')||zone
 if(m[7])return Date.parse(day+'T'+m[4]+':'+m[5]+':'+m[6]+'Z')
 try{return wallToMs(day,Number(m[4]||0),Number(m[5]||0),Number(m[6]||0),tz)}catch{return wallToMs(day,Number(m[4]||0),Number(m[5]||0),Number(m[6]||0),zone)}
}
const nextDay=d=>new Date(Date.parse(d+'T00:00Z')+86400000).toISOString().slice(0,10)
function block(map,start,end,zone,from,to){
 if(!(end>start))return
 const a=parts(start,zone),b=parts(end,zone),ad=a.year+'-'+a.month+'-'+a.day,bd=b.year+'-'+b.month+'-'+b.day
 for(let day=ad<from?from:ad;day<=bd&&day<to;day=nextDay(day)){const begin=day===ad?Number(a.hour)*60+Number(a.minute):0,finish=day===bd?Number(b.hour)*60+Number(b.minute)+(Number(b.second)>0?1:0):1440;if(finish>begin)(map[day]??=[]).push({start:begin,end:Math.min(1440,finish)})}
}
async function records(auth,cal,start,end){const r=await dav(auth,cal.url,'REPORT',query(start,end),'1');return tags(r.body,'response').flatMap(x=>tags(x,'calendar-data').map(data=>({url:href(x)?allowed(href(x),r.url).toString():null,fields:events(unescape(data))})))}
const stamp=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z'
const icsText=s=>s.replaceAll('\\','\\\\').replace(/[\r\n]/g,' ').replace(/[,;]/g,c=>'\\'+c)
async function writeEvents(auth,body,start,end){
 if(!auth.writeCal)throw fail('Automatische Einträge sind deaktiviert.')
 if(!Array.isArray(body.events)||body.events.length>70)throw fail('Zu viele Trainingstermine.')
 const target=allowed(auth.writeCal);if(!target.pathname.endsWith('/'))target.pathname+='/'
 const recordsList=await records(auth,{url:target},start,end),wanted=new Set()
 for(const e of body.events){
  if(!dateOk(e.day)||e.day<body.from||e.day>=body.to||typeof e.id!=='string'||e.id.length>120||typeof e.name!=='string'||e.name.length>100||(e.allDay!==true&&(!Array.isArray(e.parts)||e.parts.length>2)))throw fail('Ungültiger Trainingstermin.')
  if(e.allDay===true){
   const id='swellflex-'+crypto.createHash('sha256').update(e.id+'|'+e.day+'|0').digest('hex').slice(0,32),url=new URL(id+'.ics',target).toString();wanted.add(id)
   const title=icsText(e.name),startDay=compact(e.day),endDay=compact(nextDay(e.day))
   const existing=recordsList.find(x=>x.fields.some(f=>f.UID?.value===id))
   if(existing?.fields.some(f=>f.UID?.value===id&&f.DTSTART?.value===startDay&&f.DTEND?.value===endDay&&f.SUMMARY?.value===title&&f.TRANSP?.value==='TRANSPARENT'))continue
   const data=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Swellflex//Training//DE','BEGIN:VEVENT','UID:'+id,'DTSTAMP:'+stamp(Date.now()),'DTSTART;VALUE=DATE:'+startDay,'DTEND;VALUE=DATE:'+endDay,'TRANSP:TRANSPARENT','SUMMARY:'+title,'END:VEVENT','END:VCALENDAR',''].join('\r\n')
   await dav(auth,url,'PUT',data,'0',existing?{}:{'If-None-Match':'*'})
   continue
  }
  for(const [index,r] of e.parts.entries()){
   if(!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<0||r.end>1440||r.end<=r.start)throw fail('Ungültige Trainingszeit.')
   const id='swellflex-'+crypto.createHash('sha256').update(e.id+'|'+e.day+'|'+index).digest('hex').slice(0,32),url=new URL(id+'.ics',target).toString();wanted.add(id)
   const at=n=>wallToMs(n===1440?nextDay(e.day):e.day,Math.floor(n/60)%24,n%60,0,body.zone)
   const title=icsText(e.name)+(e.parts.length>1?(index===0?' · Kraft':' · Cardio'):'')
   const existing=recordsList.find(x=>x.fields.some(f=>f.UID?.value===id))
   if(existing?.fields.some(f=>f.UID?.value===id&&f.DTSTART?.value===stamp(at(r.start))&&f.DTEND?.value===stamp(at(r.end))&&f.SUMMARY?.value===title))continue
   const data=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Swellflex//Training//DE','BEGIN:VEVENT','UID:'+id,'DTSTAMP:'+stamp(Date.now()),'DTSTART:'+stamp(at(r.start)),'DTEND:'+stamp(at(r.end)),'SUMMARY:'+title,'END:VEVENT','END:VCALENDAR',''].join('\r\n')
   await dav(auth,url,'PUT',data,'0',existing?{}:{'If-None-Match':'*'})
  }
 }
 for(const record of recordsList){const field=record.fields[0],id=field?.UID?.value,ms=parseTime(field?.DTSTART,body.zone)
  if(record.url&&/^swellflex-[a-f0-9]{32}$/.test(id||'')&&!wanted.has(id)&&(ms>Date.now()||(field?.DTSTART?.value.length===8&&field.DTSTART.value>=compact(parts(Date.now(),body.zone).year+'-'+parts(Date.now(),body.zone).month+'-'+parts(Date.now(),body.zone).day)))&&record.url===new URL(id+'.ics',target).toString())await dav(auth,record.url,'DELETE')
 }
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!=='https://swell-zeta-six.vercel.app'&&req.headers.origin!=='https://'+req.headers.host)){res.status(403).json({error:'Anfrage nicht erlaubt.'});return}
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{},action=b.action
  let auth=open(req)
  if(action==='status')return res.json({connected:!!auth,write:!!auth?.writeCal})
  if(action==='disconnect'){cookie(res,null);return res.json({connected:false})}
  if(action==='connect'){
   key()
   auth={...appleCredentials(b.email,b.password),writeCal:null}
   auth.home=await discover(auth)
   await calendars(auth)
   cookie(res,auth)
   return res.json({connected:true,write:false})
  }
  if(!auth)throw fail('Bitte verbinde zuerst deinen Apple Kalender.',401)
  if(action==='enable'){
   if(b.enabled===true){
    const url=new URL('swellflex-training/',auth.home.endsWith('/')?auth.home:auth.home+'/').toString()
    const existing=(await calendars(auth)).find(c=>c.url===url)
    if(!existing)await dav(auth,url,'MKCALENDAR',xml('C:mkcalendar','<D:set><D:prop><D:displayname>Swellflex</D:displayname><C:supported-calendar-component-set><C:comp name="VEVENT"/></C:supported-calendar-component-set></D:prop></D:set>'))
    auth.writeCal=url
   }else auth.writeCal=null
   cookie(res,auth);return res.json({write:!!auth.writeCal})
  }
  const [start,end]=range(b)
  if(action==='write'){await writeEvents(auth,b,start,end);return res.json({ok:true})}
  if(action==='sync'){
   const cals=(await calendars(auth)).filter(c=>c.url!==auth.writeCal&&!c.url.includes('/swellflex-training/'))
   const busy={}
   const results=await Promise.all(cals.map(c=>records(auth,c,start,end)))
   for(const result of results.flat())for(const field of result.fields){
    if(field.TRANSP?.value==='TRANSPARENT'||field.STATUS?.value==='CANCELLED'||field.UID?.value?.startsWith('swellflex-'))continue
    const a=parseTime(field.DTSTART,b.zone),end=parseTime(field.DTEND,b.zone)
    if(isNaN(a))continue
    block(busy,a,isNaN(end)?a+(field.DTSTART?.value.length===8?86400000:30*60000):end,b.zone,b.from,b.to)
   }
   for(const ranges of Object.values(busy))ranges.sort((a,b)=>a.start-b.start||a.end-b.end)
   return res.json({busy,write:!!auth.writeCal})
  }
  throw fail('Unbekannte Anfrage.')
 }catch(e){res.status(e.status||502).json({error:e.status?e.message:'Verbindung zum Apple Kalender fehlgeschlagen. Bitte erneut versuchen.'})}
}
