import {key,date,add,monday,availability,timeOf} from './planner.mjs'
export const duration = p=>p.minutes||(p.type==='cardio'?0:Math.max(20,Math.ceil(p.exercises.filter(e=>e.kind!=='cardio').reduce((n,e)=>n+e.sets*3,5)/5)*5))+p.exercises.filter(e=>e.kind==='cardio').reduce((n,e)=>n+(e.minutes||25),0)
export const label = p=>p.type==='cardio'?'Cardio':p.type==='mixed'?'Kraft + Cardio':'Kraft'
export function migrate(s) {
 if (!s || !Array.isArray(s.plans)) return null
 if(s.schema===2)return s
 const exercises=p=>(p.exercises||[]).map(e=>typeof e==='string'?{name:e,sets:1,kind:p.type==='cardio'?'cardio':'strength'}:e)
 const convert=p=>({...p,exercises:exercises(p),groups:p.groups||[],count:1})
 return {...s,schema:2,plans:s.plans.flatMap(p=>Array.from({length:p.count??1},(_,i)=>({...convert(p),id:i?p.id+'-'+i:p.id}))),sessions:s.sessions.map(p=>({...convert(p),exercises:exercises(p).map((e,i)=>({...e,checks:[!!p.checked?.includes(i)]})),done:!!p.done})),weeks:s.weeks||{}}
}
const groups = p=>p.groups?.length?p.groups:[p.type==='cardio'?'cardio':p.id]
const diff=(a,b)=>Math.round((date(a)-date(b))/86400000)
export function slots(state,p,day,now) {
 const earliest=day===key(now)?timeOf(now):0
 let possible=availability(state,day).map(r=>({start:Math.max(r.start,earliest),end:r.end})).filter(r=>r.end>r.start)
 const strength=p.exercises.filter(e=>e.kind!=='cardio'),cardio=p.exercises.filter(e=>e.kind==='cardio')
 const total=duration(p)
 if(p.type==='mixed' && strength.length && cardio.length) {
   const c=cardio.reduce((n,e)=>n+(e.minutes||25),0),k=Math.max(5,total-c)
   for(const a of possible)if(a.end-a.start>=k){
      const first={start:a.start,end:a.start+k}
      for(const b of possible){const start=Math.max(b.start,first.end);if(b.end-start>=c)return [first,{start,end:start+c}]}
   }
   return null
 }
 const r=possible.find(r=>r.end-r.start>=total)
 return r?[{start:r.start,end:r.start+total}]:null
}
export function planWeek(state,week,now=new Date()) {
 const today=key(now),old=state.weeks?.[week]||[],done=state.sessions.filter(s=>s.day>=week&&s.day<add(week,7))
 // Past published proposals stay in place, even if missed. A new week starts fresh.
 const fixed=old.filter(s=>s.day<today&&!done.some(d=>d.day===s.day&&d.id===s.id))
 const locked=[...fixed,...done]
 const assigned=new Set(locked.map(s=>s.id))
 const rest=state.plans.filter(p=>!assigned.has(p.id))
 const history=state.sessions.filter(s=>s.day<week&&s.done)
 let paths=[{items:[],used:new Set(),score:0}]
 for(let i=0;i<7;i++){
   const day=add(week,i)
   if(day<today||locked.some(s=>s.day===day))continue
   const opts=rest.map(p=>({p,parts:slots(state,p,day,now)})).filter(x=>x.parts)
   let next=[]
   for(const path of paths){
     next.push(path)
     for(const {p,parts} of opts) {
       if(path.used.has(p.id))continue
       let score=10000-i*.1
       const previous=[...history,...locked.filter(s=>s.done),...path.items].filter(s=>s.day<day)
       for(const s of previous){
         const gap=diff(day,s.day)
         if(gap===1&&s.type!=='cardio'&&p.type!=='cardio')score-=12
         if(gap<3&&groups(p).some(g=>groups(s).includes(g)))score-=(3-gap)*36
       }
       const freeRanges=availability(state,day).map(r=>({start:Math.max(r.start,day===today?timeOf(now):0),end:r.end})).filter(r=>r.end>r.start)
       const free=freeRanges.reduce((n,r)=>n+r.end-r.start,0)
       const longest=Math.max(0,...freeRanges.map(r=>r.end-r.start))
       // Prefer genuinely free days over fitting a session into a short gap between shifts.
       score+=Math.min(14,free/60)*14+Math.min(12,longest/60)*4
       next.push({items:[...path.items,{...p,day,start:parts[0].start,end:parts.at(-1).end,parts}],used:new Set([...path.used,p.id]),score:path.score+score})
     }
   }
   const counts=new Map()
   paths=[]
   for(const x of next.sort((a,b)=>b.score-a.score)){
     const sig=[...x.used].sort().join(',')
     const c=counts.get(sig)||0;if(c>=4)continue
     counts.set(sig,c+1);paths.push(x);if(paths.length>=300)break
   }
 }
 const best=paths[0]
 return {items:[...locked,...best.items].sort((a,b)=>a.day.localeCompare(b.day)),missing:rest.filter(p=>!best.used.has(p.id))}
}
