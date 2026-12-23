const CACHE='swell-flex-v1'
const files=['/flex','/flex/style.css?v=1','/flex/app.mjs?v=1','/flex/sea.svg',
  '/flex/planner.mjs?v=1','/flex/calendar.mjs?v=1','/flex/cloud.mjs?v=1',
  '/flex/manifest.webmanifest','/flex/icon.png','/flex/icon.svg','/firebase-config.js']
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(c=>c.addAll(files)).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('swell-flex-')&&k!==CACHE)
    .map(k=>caches.delete(k)))).then(()=>self.clients.claim()))
})
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(event.request.method!=='GET'||url.origin!==self.location.origin) return
  const path=url.pathname==='/flex'?'/flex':url.pathname+url.search
  if(!files.includes(path)) return
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE)
    try {
      const response=await fetch(event.request)
      if(response.ok) await cache.put(path,response.clone())
      return response
    } catch { return await cache.match(path)||Response.error() }
  })())
})
