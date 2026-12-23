import {key, add, onDay, timeOf} from './planner.mjs'

// Only paired timestamps from Shortcuts. Reject partially invalid lists
// so a bad import cannot silently free previously blocked time.
export function parseBusy(raw,buffer=0) {
  const busy={}
  const lines=raw.trim().split(/\r?\n/).filter(s=>s.trim())
  const stamp=/^\d{4}-\d{2}-\d{2}[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?$/
  if (!lines.length || lines.length>1500) throw Error('Bitte 1 bis 1500 Zeitpaare einfügen.')
  for(const [i,line] of lines.entries()) {
    const pair=line.split('|').map(s=>s.trim())
    const [a,b]=pair.map(s=>Date.parse(s.replace(' ','T')))
    if(pair.length!==2 || !pair.every(s=>stamp.test(s)) || !(b>a) || b-a>366*86400000)
      throw Error('Zeile '+(i+1)+' prüfen. Pro Zeile Anfang und Ende mit | trennen.')
    const start=new Date(a-buffer*60000),end=new Date(b+buffer*60000)
    const first=key(start),last=key(end)
    for(let day=first;day<=last;day=add(day,1)){
      const from=day===first?timeOf(start):0
      const to=day===last?timeOf(end):1440
      if(to>from) (busy[day]??=[]).push({start:from,end:to})
    }
  }
  return busy
}

const utc = ms => new Date(ms).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z'
const escape = s => s.replaceAll('\\','\\\\').replace(/\r?\n/g,'\\n').replace(/[,;]/g,c=>'\\'+c)
function fold(line) {
  const enc=new TextEncoder()
  let result='',length=0
  for(const c of line) {
    const bytes=enc.encode(c).length
    if(length+bytes>75){ result+='\r\n ';length=1 }
    result+=c
    length+=bytes
  }
  return result
}

export function calendar(items) {
  const stamp=utc(Date.now())
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SWELL//Training//DE','CALSCALE:GREGORIAN']
  for(const item of items) {
    lines.push('BEGIN:VEVENT','UID:'+item.id+'-'+item.day+'@swell-zeta-six.vercel.app',
      'DTSTAMP:'+stamp,'DTSTART:'+utc(onDay(item.day,item.start)),
      'DTEND:'+utc(onDay(item.day,item.end)),'SUMMARY:SWELL · '+escape(item.name),'END:VEVENT')
  }
  return [...lines,'END:VCALENDAR',''].map(fold).join('\r\n')
}
