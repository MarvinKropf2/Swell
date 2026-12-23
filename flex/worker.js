const CACHE='swell-flex-v4-security'
const files=['/flex','/flex/style.css?v=3','/flex/app.mjs?v=3','/flex/weekly.mjs',
  '/flex/planner.mjs','/flex/cloud.mjs?v=3',
  '/flex/manifest.webmanifest','/icons/swell-icon-192.png','/icons/swell-icon-512.png','/icons/apple-touch-icon.png','/icons/swell-icon.svg','/firebase-config.js']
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
