// Calendar keys and slot boundaries are local wall time, including on DST weekends.
export const pad = n => String(n).padStart(2,'0')
export const key = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
export const date = k => new Date(k+'T12:00:00')
export function add(k,n) {
  const d = date(k)
  d.setDate(d.getDate()+n)
  return key(d)
}
export const monday = k => add(k,-((date(k).getDay()+6)%7))
export const clock = n => pad(Math.floor(n/60))+':'+pad(n%60)
export const mins = s => Number(s.slice(0,2))*60+Number(s.slice(3,5))
export const timeOf = d => d.getHours()*60+d.getMinutes()
export const onDay = (day,time) => new Date(day+'T00:00:00').setMinutes(time)
export const intersects = (a,b) => a.start < b.end && b.start < a.end

export function cut(ranges,blocks) {
  return blocks.reduce((free,block) => free.flatMap(r => {
    if (!intersects(r,block)) return [r]
    const result = []
    if (r.start < block.start) result.push({start:r.start,end:block.start})
    if (r.end > block.end) result.push({start:block.end,end:r.end})
    return result
  }),ranges)
}

export function availability(state,day) {
  const ranges = state.days[day] ?? state.hours
  const blocks = state.busy[day] ?? []
  return cut(ranges,blocks)
}

function optionsForDay(state,day,now,history) {
  const fixed = history.filter(s => s.day===day)
  const earliest = day===key(now) ? 15*Math.ceil(timeOf(now)/15) : 0
  const ranges = cut(availability(state,day),[...fixed,{start:0,end:earliest}])
  const types = ['strength','cardio'].map(type => fixed.some(s=>s.type===type) ? [] :
    state.plans.filter(p=>p.type===type && p.count>0))
  const options = [[]]
  function place(plan,slots) {
    const range = slots.find(r => r.end-r.start>=plan.minutes)
    if (!range) return null
    return {...plan,day,start:range.start,end:range.start+plan.minutes}
  }
  for (const list of types) for (const plan of list) {
    const item = place(plan,ranges)
    if (item) options.push([item])
  }
  for (const strength of types[0]) for (const cardio of types[1]) {
    for (const [a,b] of [[strength,cardio],[cardio,strength]]) {
      const first = place(a,ranges)
      if (!first) continue
      const second = place(b,cut(ranges,[first]))
      if (second) {
        options.push([first,second].sort((x,y)=>x.start-y.start))
        break
      }
    }
  }
  return options
}

const tags = p => [p.type, 'plan-'+p.id, ...(p.groups||[])]
function remember(last,s) {
  for (const tag of tags(s)) last[tag] = s.day
}

// Keep alternatives across the week so short sessions don't consume the
// only slots long enough for a longer workout. Completed work is immutable.
export function schedule(state,week,now=new Date(),prior=[]) {
  const today = key(now), end = add(week,7)
  const history = [...prior,...state.sessions].filter(s=>s.day<end).sort((a,b)=>a.day.localeCompare(b.day))
  const fixed = history.filter(s=>s.day>=week)
  const remaining = Object.fromEntries(state.plans.map(p=>[p.id,Math.max(0,p.count-fixed.filter(s=>s.id===p.id).length)]))
  const last = {}
  for (const s of history) if (s.day<week) remember(last,s)
  let paths = [{items:[],left:remaining,last,score:0}]
  for (let i=0;i<7;i++) {
    const day = add(week,i)
    const existing = fixed.filter(s=>s.day===day)
    if (day<today) {
      existing.forEach(s=>remember(paths[0].last,s))
      continue
    }
    const options = optionsForDay(state,day,now,history)
    const candidates = []
    for (const path of paths) for (const items of options) {
      if (items.some(p=>!path.left[p.id])) continue
      const left = {...path.left}, recent = {...path.last}
      let score = path.score
      for (const p of items) {
        left[p.id]--
        score += 1000 - i*0.65
        const age = tag => recent[tag] ? Math.round((date(day)-date(recent[tag]))/86400000) : 60
        score += Math.min(10,age('plan-'+p.id))*2
        if (p.groups?.length) score += Math.min(5,...p.groups.map(age))*2
        if (age(p.type)===1) score -= 25
        if (age('plan-'+p.id)===1 || p.groups?.some(g=>age(g)===1)) score -= 62
        if (p.type==='cardio' && i>=5) score += 14
      }
      const all = [...existing,...items]
      if (items.length && all.length===2) score += 42
      all.forEach(p=>remember(recent,p))
      candidates.push({items:path.items.concat(items),left,last:recent,score})
    }
    // Keep several histories per quota. A single global cut would discard
    // every path that leaves space for a preferred weekend session.
    const buckets = new Map()
    paths = []
    for (const candidate of candidates.sort((a,b)=>b.score-a.score)) {
      const signature = Object.values(candidate.left).join(',')
      const count = buckets.get(signature)||0
      if (count===5) continue
      paths.push(candidate)
      buckets.set(signature,count+1)
      if (paths.length>=240) break
    }
  }
  const best = paths[0]
  return {items:fixed.concat(best.items).sort((a,b)=>a.day.localeCompare(b.day)||a.start-b.start),
    missing:state.plans.filter(p=>best.left[p.id]).map(p=>({...p,count:best.left[p.id]}))}
}
