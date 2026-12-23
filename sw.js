const CACHE='swell-v61-security';
const SHELL=['/','/index.html','/firebase-config.js','/surf-year-plan.js?v=46.0','/surf-year-plan-v4.js?v=48.0','/surf-year-plan-v5.js?v=53.0','/surf-year-plan-v6.js?v=55.0','/surf-year-plan-v7.js?v=60.1','/stretching.js?v=57.0','/stretching.css?v=44.0','/manifest.webmanifest','/icons/swell-icon.svg','/icons/swell-icon-192.png','/icons/swell-icon-512.png','/icons/apple-touch-icon.png'];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('swell-v')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin)return;
  const path=url.pathname+url.search;
  if(!SHELL.includes(path))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const response=await fetch(new Request(event.request,{cache:'no-store'}));
      if(response.ok&&!response.redirected)await cache.put(path,response.clone());
      return response;
    }catch{return (await cache.match(path))||Response.error()}
  })());
});
