const test=require('node:test'),assert=require('node:assert/strict')
const handle=require('../api/flex-calendar.js')
const XML='<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">'
const mult=body=>XML+body+'</D:multistatus>'
const resp=(url,properties)=>'<D:response><D:href>'+url+'</D:href><D:propstat><D:prop>'+properties+'</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>'
const calendar=(url,name)=>resp(url,'<D:displayname>'+name+'</D:displayname><D:resourcetype><C:calendar/></D:resourcetype>')
process.env.SWELL_FLEX_CALENDAR_KEY='ab'.repeat(32)
let token='',write=false,writes=[]
async function call(body,origin='https://swell-zeta-six.vercel.app'){
 const req={method:'POST',body,headers:{'content-type':'application/json',origin,host:'swell-zeta-six.vercel.app',cookie:token}}
 const out={code:200,status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')token=v.split(';')[0]},json(b){this.body=b;return this}}
 await handle(req,out);return out
}
test('iCloud discovery, cookie encryption, read, write and disconnect using mock CalDAV',async()=>{
 const original=global.fetch
 global.fetch=async(url,opt)=>{
  const u=new URL(url),method=opt.method,path=u.pathname
  assert.equal(u.hostname,'caldav.icloud.com')
  if(method==='PROPFIND'&&path==='/')return new Response(mult(resp('/','<D:current-user-principal><D:href>/principal/</D:href></D:current-user-principal>')),{status:207})
  if(method==='PROPFIND'&&path==='/principal/')return new Response(mult(resp(path,'<C:calendar-home-set><D:href>/home/</D:href></C:calendar-home-set>')),{status:207})
  if(method==='PROPFIND'&&path==='/home/')return new Response(mult(calendar('/home/work/','Work')+(write?calendar('/home/swellflex-training/','Swellflex'):'')),{status:207})
  if(method==='MKCALENDAR'){write=true;return new Response('',{status:201})}
  if(method==='REPORT'&&path==='/home/work/')return new Response(mult(resp('/home/work/event.ics','<C:calendar-data>BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:shift\r\nDTSTART:20261223T070000Z\r\nDTEND:20261223T150000Z\r\nSUMMARY:private\r\nEND:VEVENT\r\nEND:VCALENDAR</C:calendar-data>')),{status:207})
  if(method==='REPORT'&&path==='/home/swellflex-training/')return new Response(mult(''),{status:207})
  if(method==='PUT'){writes.push(opt.body);return new Response('',{status:201})}
  throw Error(method+' '+path)
 }
 try {
  assert.equal((await call({action:'connect',email:'test@example.test',password:'abcd-efgh-ijkl-mnop'})).code,200)
  assert(!token.includes('test@example.test')&&!token.includes('abcd-efgh'))
  assert.equal((await call({action:'status'})).body.connected,true)
  const range={from:'2026-12-21',to:'2026-12-28',zone:'Europe/Zurich'}
  const sync=await call({action:'sync',...range})
  assert.deepEqual(sync.body.busy,{'2026-12-23':[{start:480,end:960}]})
  assert.equal((await call({action:'enable',enabled:true})).body.write,true)
  assert.equal((await call({action:'write',...range,events:[{id:'x',name:'Kraft',day:'2026-12-24',parts:[{start:600,end:660}]}]})).body.ok,true)
  assert(writes[0].includes('DTSTART:20261224T090000Z'))
  assert.equal((await call({action:'write',...range,events:[{id:'day',name:'Gym',day:'2026-12-25',allDay:true}]})).body.ok,true)
  assert(writes[1].includes('DTSTART;VALUE=DATE:20261225')&&writes[1].includes('TRANSP:TRANSPARENT'))
  assert.equal((await call({action:'status'},'https://other.example')).code,403)
  await call({action:'disconnect'});assert.equal((await call({action:'status'})).body.connected,false)
 }finally{global.fetch=original}
})

test('pasted Apple credentials are normalized before discovery and saved in canonical form',async t=>{
 const expected='Basic '+Buffer.from('test@example.test:abcd-efgh-ijkl-mnop').toString('base64')
 t.mock.method(global,'fetch',async(url,opt)=>{
  assert.equal(opt.headers.Authorization,expected)
  const path=new URL(url).pathname
  if(path==='/')return new Response(mult(resp(path,'<D:current-user-principal><D:href>/principal/</D:href></D:current-user-principal>')),{status:207})
  if(path==='/principal/')return new Response(mult(resp(path,'<C:calendar-home-set><D:href>/home/</D:href></C:calendar-home-set>')),{status:207})
  assert.equal(path,'/home/')
  return new Response(mult(''),{status:207})
 })
 for(const password of ['abcd-efgh-ijkl-mnop ', 'abcd\u2011efgh\u2013ijkl\u2212mnop\u200b','abcd efgh\u00a0ijkl mnop','abcdefghijklmnop']){
  const connected=await call({action:'connect',email:'\u200b test@example.test \u00a0',password})
  assert.deepEqual(connected.body,{connected:true,write:false})
  const sync=await call({action:'sync',from:'2026-12-21',to:'2026-12-28',zone:'Europe/Zurich'})
  assert.deepEqual(sync.body,{busy:{},write:false})
  await call({action:'disconnect'})
 }
})

test('invalid Apple credentials fail locally and identify the field',async t=>{
 const fetchMock=t.mock.method(global,'fetch',async()=>{throw Error('unexpected request')})
 for(const password of [null,123,'abcd-efgh-ijkl-mno','abcd-efgh-ijkl-mnopq','abcd--efgh-ijkl-mnop','abcd-efgh-ijkl-mno!']){
  const result=await call({action:'connect',email:'test@example.test',password})
  assert.equal(result.code,400)
  assert.match(result.body.error,/App-spezifische Passwort/)
 }
 const result=await call({action:'connect',email:'bad email@example.test',password:'abcd-efgh-ijkl-mnop'})
 assert.equal(result.code,400)
 assert.match(result.body.error,/E-Mail/)
 assert.equal(fetchMock.mock.callCount(),0)
 assert.equal((await call({action:'status'})).body.connected,false)
})
