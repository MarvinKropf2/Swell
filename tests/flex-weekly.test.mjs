import test from 'node:test'
import assert from 'node:assert/strict'
import {planWeek,migrate} from '../flex/weekly.mjs'
const week='2026-12-21',now=new Date(week+'T08:00:00')
const p=(id,type='strength',g=id)=>({id,name:id,type,groups:[g],exercises:[...(type==='cardio'?[]:[{name:'Übung',sets:5,kind:'strength'}]),...(type==='strength'?[]:[{name:'Run',sets:1,kind:'cardio',minutes:30}])]})
const s=()=>({plans:[p('Beine','mixed'),p('Arme'),p('Schultern','mixed')],sessions:[],weeks:{},days:{},busy:{},hours:[{start:480,end:1260}]})
test('3 Krafttage mit 2 integrierten Cardioeinheiten',()=>{const {items,missing}=planWeek(s(),week,now);assert.equal(items.length,3);assert.equal(items.filter(x=>x.parts.length===2).length,2);assert.equal(missing.length,0);assert.equal(new Set(items.map(x=>x.day)).size,3)})
test('Schicht blockiert den gesamten Tag',()=>{const a=s();a.busy[week]=[{start:0,end:1440}];assert(!planWeek(a,week,now).items.some(x=>x.day===week))})
test('Kraft und Cardio können an einem Tag in getrennte Zeitfenster fallen',()=>{const a=s();a.plans=[p('Beine','mixed')];a.hours=[];a.days[week]=[{start:480,end:500},{start:1080,end:1110}];assert.deepEqual(planWeek(a,week,now).items[0].parts,[{start:480,end:500},{start:1080,end:1110}])})
test('Verpasstes Training bleibt in der Vergangenheit und wird nicht erneut eingeplant',()=>{const a=s();let old=planWeek(a,week,now).items;a.weeks[week]=old;let first=old[0];let next=planWeek(a,week,new Date('2026-12-23T12:00:00')).items;assert.equal(next.filter(x=>x.id===first.id).length,1);assert.equal(next.find(x=>x.id===first.id).day,first.day)})
test('Muskelgruppen erhalten Erholung',()=>{const a=s();a.plans=[p('1','strength','Arme'),p('2','strength','Arme'),p('3','strength','Arme')];const days=planWeek(a,week,now).items.map(x=>Number(x.day.slice(-2)));assert(days[1]-days[0]>=2&&days[2]-days[1]>=2)})
test('Alte Vorlagen und Checklisten werden migriert',()=>{const a=migrate({plans:[{id:'a',name:'A',type:'strength',count:2,exercises:['Test']}],sessions:[{id:'a',name:'A',type:'strength',day:week,exercises:['Test'],checked:[0],done:true}]});assert.equal(a.plans.length,2);assert.deepEqual(a.sessions[0].exercises[0].checks,[true])})

test('Freie Tage werden Schichttagen vorgezogen',()=>{
 const a=s();a.plans=[p('A'),p('B'),p('C')];
 for(const day of ['21','22','23','24'])a.busy['2026-12-'+day]=[{start:540,end:1020},{start:1080,end:1380}]
 const result=planWeek(a,week,now);
 assert.deepEqual(result.items.map(x=>x.day),['2026-12-25','2026-12-26','2026-12-27'])
 assert.equal(result.missing.length,0)
})
test('Neue Schicht verschiebt vorgeschlagenen Trainingstag',()=>{
 const a=s();a.plans=[p('A')];const before=planWeek(a,week,now).items[0].day;
 a.busy[before]=[{start:480,end:1260}];a.weeks[week]=[{...a.plans[0],day:before}];
 assert.notEqual(planWeek(a,week,now).items[0].day,before)
})
