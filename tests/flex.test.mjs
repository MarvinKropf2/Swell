import test from 'node:test'
import assert from 'node:assert/strict'
import {schedule,add,availability,intersects} from '../flex/planner.mjs'
import {calendar,parseBusy} from '../flex/calendar.mjs'

process.env.TZ='Europe/Zurich'
const mon='2026-12-21'
const now=new Date(mon+'T07:00:00')
const strength={id:'legs',name:'Beine',groups:['Beine'],type:'strength',count:3,minutes:60}
const cardio={id:'run',name:'Laufen',groups:[],type:'cardio',count:2,minutes:30}
const create=()=>({plans:[strength,cardio],sessions:[],days:{},hours:[{start:480,end:1260}],busy:{}})
const run=s=>schedule(s,mon,now)

test('3 strength days, 2 paired cardio sessions incl. a weekend slot',()=>{
  const {items,missing}=run(create())
  assert.equal(items.length,5)
  assert.deepEqual(missing,[])
  assert.equal(new Set(items.map(s=>s.day)).size,3)
  assert(items.some(s=>s.day>=add(mon,5)&&s.type==='cardio'))
})

test('shift splits a strength morning and cardio afternoon',()=>{
  const s=create()
  s.hours=[]
  s.days[mon]=[{start:480,end:1030}]
  s.busy=parseBusy('2026-12-21 09:00|2026-12-21 16:40')
  const {items,missing}=run(s)
  assert.deepEqual(items.map(i=>[i.id,i.start,i.end]),[['legs',480,540],['run',1000,1030]])
  assert.deepEqual(missing.map(i=>i.count),[2,1])
})

test('past days stay empty, started session preserved, no duplicate',()=>{
  const s=create()
  const session={...strength,day:add(mon,1),start:540,end:600,sid:'1',checked:[0]}
  s.sessions.push(session)
  const {items}=schedule(s,mon,new Date('2026-12-23T12:09:00'))
  assert.equal(items[0],session)
  assert.equal(items.filter(i=>i.id==='legs').length,3)
  assert(items.slice(1).every(i=>i.day>session.day))
  assert(items.filter(i=>i.day==='2026-12-23').every(i=>i.start>=735))
})

test('muscle history influences first choice across weeks',()=>{
  const s=create()
  s.plans=[{...strength,count:1},{...strength,id:'arms',groups:['Arme'],count:1}]
  s.sessions=[{...strength,id:'other',day:add(mon,-1),start:780,end:840,done:true}]
  assert.equal(run(s).items[0].id,'arms')
})

test('overnight calendar entries, buffer and invalid input',()=>{
  const s=create()
  s.busy=parseBusy('2026-12-21T18:00:00+01:00|2026-12-22T09:30:00+01:00',30)
  assert.deepEqual(availability(s,mon),[{start:480,end:1050}])
  assert.deepEqual(availability(s,add(mon,1)),[{start:600,end:1260}])
  assert.throws(()=>parseBusy('invalid'))
  assert.throws(()=>parseBusy('2026-12-21 19:00|2026-12-21 09:00'))
})

test('iCalendar uses UTC in summer and winter, escapes user text',()=>{
  const one={...cardio,start:480,end:510,name:'Cardio, 1; Übung\nTest'}
  const data=calendar([{...one,day:mon},{...one,day:'2026-07-05'}])
  assert(data.includes('DTSTART:20261221T070000Z'))
  assert(data.includes('DTSTART:20260705T060000Z'))
  assert(data.includes('Cardio\\, 1\\; Übung\\nTest'))
  assert(data.endsWith('END:VCALENDAR\r\n'))
})

test('varying availability never yields overlapping or out-of-window sessions',()=>{
  for(let n=0;n<25;n++) {
    const s=create()
    for(let i=0;i<7;i++) {
      const day=add(mon,i)
      s.days[day]=[{start:480,end:480+((i+n)*37)%150}]
      s.busy[day]=[{start:505+i*13,end:515+i*13}]
    }
    const {items,missing}=run(s)
    for(const item of items) {
      assert(availability(s,item.day).some(r=>r.start<=item.start&&r.end>=item.end))
      assert(!items.some(other=>other!==item&&other.day===item.day&&intersects(other,item)))
    }
    for(const p of s.plans) assert.equal(items.filter(i=>i.id===p.id).length+(missing.find(i=>i.id===p.id)?.count||0),p.count)
  }
})
