(()=>{ 'use strict'; const buildV7=function buildV7(previous, clock=()=>new Date()){
const VERSION=7,START='2026-12-02',END='2027-09-30',PROGRAM=previous.id,copy=x=>JSON.parse(JSON.stringify(x));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),today=()=>iso(clock());
const config=[
[0,'Wiedereinstieg','Muskelaufbau & Wiedereinstieg',1,10,1,2.5,10,1,4,30,11.5,1,75],
[1,'Grundlage','Muskelaufbau & Konstanz',1.2,10,1,3,10,1,5,30,11.6,1,75],
[3,'Kraftaufbau','Muskelaufbau & Kraft',1.6,10.1,1,3.2,10.1,1,5,45,12,1,75],
[4,'Kraftaufbau','Progressiver Kraftaufbau',1.8,10.2,1,3.5,10.2,1,5,60,12.1,1,75],
[5,'Kraftaufbau','Kraft & Kraftausdauer',2,10.3,1,3.8,10.3,1,6,60,12.3,1.5,90],
[6,'Surf-Performance','Athletik & reaktive Pop-ups',2.2,10.4,1.5,4,10.4,1.5,6,60,12.5,1.5,90],
[7,'Surf-Performance','Paddelkraft & Ausdauer',2.4,10.5,1.5,4.3,10.5,1.5,6,75,12.7,1.5,90],
[8,'Surf-Performance','Athletik & Stabilität',2.7,10.6,1.5,4.6,10.5,1.5,6,75,12.9,2,90],
[10,'Peak','Maximale Surf-Performance',3.3,10.8,1.5,5,10.5,1.5,6,90,13.3,2,90],
[11,'Taper','Erholung & Reisevorbereitung',2,10.3,1,3,10,1,4,45,12,1,90]];
const fmt=v=>Number(v).toFixed(1),phase=i=>i<2?0:i<5?1:i<8?2:i===8?3:4;
const generated=new Set(previous.plans.flatMap(p=>p.days.flatMap(d=>d.ex.map(e=>e.id))));
const plans=config.map((c,i)=>{
const p=copy(previous.plans[c[0]]),month=i+1,k=phase(i);
Object.assign(p,{id:'surf-year-month-'+month,name:'Surf Year · Monat '+month,programMonth:month,programVersion:VERSION,phase:c[1],focus:c[2]});
const change=(wd,id,sets)=>{const e=p.days[wd].ex.find(e=>e.id===id);if(!e)throw Error('Swell v7 missing '+id);e.sets=sets};
if(k!==4){change(2,'surf-year-hammer',3);change(2,'surf-year-row',2);change(5,'surf-year-ropepush',3);change(5,k===1||k===3?'surf-year-flylo':'surf-year-flyhi',2);if(k===1||k===3)change(5,'surf-year-incline',2)}
const run=(wd,type,d,v,g)=>{
const e=p.days[wd].ex.find(x=>x.cat==='Ausdauer');if(!e)throw Error('Swell v7 missing run');
e.id='surf-year-run-'+type+'-m'+month;e.name='Joggen '+(type==='short'?'Kurz':type==='long'?'Lang':'Intervalle')+' · Monat '+month;
if(type==='intervals'){const n=c[9],sec=c[10],speed=c[11],incline=c[12],rest=c[13];e.reps=n+' × '+sec+' s · '+fmt(speed)+' km/h · '+incline+' % · '+rest+' s Pause';e.timeMin=Math.ceil(10+(n*sec+(n-1)*rest)/60);e.howTo='5 Minuten locker einlaufen. Danach '+n+' × '+sec+' Sekunden bei '+fmt(speed)+' km/h und '+incline+' % Steigung. Dazwischen '+rest+' Sekunden locker gehen (ca. 4.5 km/h). 5 Minuten auslaufen. Kein Sprint, bei Bedarf Tempo reduzieren. Erst nach zwei gelungenen Einheiten steigern.'}
else{e.reps=fmt(d)+' km · '+fmt(v)+' km/h · '+g+' % Steigung';e.timeMin=Math.ceil(d*60/v);e.howTo='Laufe '+fmt(d)+' km bei '+fmt(v)+' km/h und '+g+' % Steigung. Vorher 1–2 Minuten locker gehen. Tempo reduzieren, falls keine ganzen Sätze mehr gesprochen werden können. Erst nach zwei gelungenen Einheiten steigern. Tatsächliche Strecke und Tempo notieren.'}
};
run(2,'short',c[3],c[4],c[5]);run(5,'intervals');run(6,'long',c[6],c[7],c[8]);return p;
});
const months=plans.map((p,i)=>({month:i+1,planId:p.id,phase:p.phase,focus:p.focus,weeks:Math.ceil(new Date(2026,11+i+1,0).getDate()/7),cardio:[2,5,6].map(w=>p.days[w].ex.find(e=>e.cat==='Ausdauer').reps).join(' · '),test:'Gewicht oder Wiederholungen erst bei sauberer Technik steigern. Cardio nur steigern, wenn gut verträglich.',deload:'Woche 4: ca. 40 % weniger Kraftsätze, Cardio ca. 30 % kürzer. Erste sieben Tage ab Programmstart: maximal zwei Arbeitssätze pro Kraftübung, leicht trainieren.'}));
function context(state,date,plan){
if(plan?.programId!==PROGRAM||!state?.annualProgram?.startDate||date<START||date>END)return null;
const start=new Date(START+'T12:00:00'),target=new Date(date+'T12:00:00'),month=Math.max(1,Math.min(10,(target.getFullYear()-2026)*12+target.getMonth()-11+1));
const weekInMonth=Math.floor((target.getDate()-1)/7)+1,deload=weekInMonth===4,comeback=target>=start&&Math.round((target-start)/86400000)<7;
const programWeek=Math.max(1,Math.floor(Math.round((target-start)/86400000)/7)+1);
return {programWeek,weekInMonth,deload,comeback,bridge:false,recovery:deload||comeback,scheduledMonth:month};
}
function stateFragment(){return {plans:copy(plans),annualProgram:{id:PROGRAM,revision:VERSION,resetVersion:VERSION,startDate:START,currentMonth:context({annualProgram:{startDate:START}},today(),{programId:PROGRAM})?.scheduledMonth||1,installedAt:clock().getTime()}}}
function ensureState(state){
if(!state||!Array.isArray(state.plans))return state;
const now=clock().getTime(),reset=state.annualProgram?.resetVersion!==VERSION,old=state.plans.slice(),oldActive=old.find(p=>p.id===state.activePlanId),oldProgram=oldActive?.programId===PROGRAM||/^surf-year-month-\d+$/.test(state.activePlanId||'');
const archive=old.filter(p=>/^surf-year-month-(11|12)$/.test(p.id));
if(archive.length){const archived=new Map((state.archivedSurfPlansV7||[]).map(p=>[p.id,p]));for(const p of archive)if(!archived.has(p.id)||Number(p.updatedAt||0)>Number(archived.get(p.id).updatedAt||0))archived.set(p.id,copy(p));state.archivedSurfPlansV7=[...archived.values()]}
state.deletedPlanIds=[...new Set((state.deletedPlanIds||[]).filter(id=>!reset||!/^surf-year-month-(?:[1-9]|10)$/.test(id)).concat(['surf-year-month-11','surf-year-month-12']))];
state.plans=old.filter(p=>!/^surf-year-month-(11|12)$/.test(p.id));
let changed=false;const oldWeights=new Map();for(const p of old)for(const d of p.days||[])for(const e of d.ex||[])if(e.kg!==undefined&&e.kg!==null&&String(e.kg)!=='')oldWeights.set(e.id,e.kg);
for(const template of plans){
if(state.deletedPlanIds.includes(template.id))continue;
const ix=state.plans.findIndex(p=>p.id===template.id),existing=state.plans[ix];if(existing&&Number(existing.programVersion)>=VERSION)continue;
const next=copy(template),saved=new Map((existing?.days||[]).flatMap(d=>d.ex||[]).map(e=>[e.id,e]));
for(const d of next.days){for(const e of d.ex){const prev=saved.get(e.id);if(prev&&prev.kg!==undefined)e.kg=prev.kg;else if(oldWeights.has(e.id))e.kg=oldWeights.get(e.id)}
const extras=(existing?.days?.find(x=>x.weekday===d.weekday)?.ex||[]).filter(e=>!generated.has(e.id)&&!String(e.id).startsWith('surf-year-run-')&&!d.ex.some(x=>x.id===e.id));const finish=d.ex.at(-1)?.cat==='Ausdauer'?d.ex.pop():null;d.ex.push(...copy(extras));if(finish)d.ex.push(finish)}
next.updatedAt=now;if(ix<0)state.plans.push(next);else state.plans[ix]=next;changed=true;
}
if(reset){state.annualProgram={...state.annualProgram,id:PROGRAM,revision:VERSION,resetVersion:VERSION,startDate:START,currentMonth:1,installedAt:now};state.missedTrackingSince=START}
else {state.annualProgram.revision=VERSION;if(state.annualProgram.startDate!==START){state.annualProgram.startDate=START;state.missedTrackingSince=START;state.modifiedAt=Math.max(Number(state.modifiedAt)||0,now)}}
const scheduled=context(state,today(),{programId:PROGRAM})?.scheduledMonth||1;
if(oldProgram||!state.plans.some(p=>p.id===state.activePlanId)){
const target=state.plans.find(p=>p.id==='surf-year-month-'+scheduled)||state.plans.find(p=>p.programId===PROGRAM);
if(target&&(reset||state.activePlanId!==target.id||changed)){
state.activePlanId=target.id;state.annualProgram.currentMonth=target.programMonth;state.planTimeline=Array.isArray(state.planTimeline)?state.planTimeline:[];
if(reset&&!state.planTimeline.length&&oldActive)state.planTimeline.push({id:'baseline',effectiveFrom:'0001-01-01',planId:oldActive.id,planName:oldActive.name,snapshot:copy(oldActive),updatedAt:0});
const effective=reset?START:today();state.planTimeline=state.planTimeline.filter(x=>x.effectiveFrom!==effective);state.planTimeline.push({id:effective+'_'+target.id,effectiveFrom:effective,planId:target.id,planName:target.name,snapshot:copy(target),updatedAt:now});state.planTimeline.sort((a,b)=>String(a.effectiveFrom).localeCompare(String(b.effectiveFrom)));changed=true;
}}
if(reset||changed)state.modifiedAt=Math.max(Number(state.modifiedAt)||0,now);return state;
}
return {...previous,plans,months,context,ensureState,stateFragment,startDate:START,endDate:END};
}; window.SWELL_SURF_YEAR=buildV7(window.SWELL_SURF_YEAR); })();
