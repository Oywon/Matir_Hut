// The build prepends a content version and an explicit list of public assets.
const shell = 'mh-shell-' + self.release
const prices = 'mh-prices-v1'
const publicRoutes = new Set(['/api/v1/prices/fair-range','/api/v1/public/market-summary'])
const routes = new Set(['/', '/register', '/login', '/app', '/market', '/community','/process','/terms','/privacy','/content-policy','/takedown-and-appeal'])
self.addEventListener('install', event => event.waitUntil(
  caches.open(shell).then(cache => cache.addAll(self.assets))
))
self.addEventListener('message', e => {
  if (e.data === 'activate') e.waitUntil(self.skipWaiting())
  if (typeof e.data?.warm === 'string') {
    const url=new URL(e.data.warm,self.location.origin)
    if (url.origin===self.location.origin && publicRoutes.has(url.pathname)) {
      e.waitUntil(price(new Request(url,{credentials:'omit',cache:'no-store'})))
    }
  }
})
self.addEventListener('activate', event => event.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name.startsWith('mh-shell-') && name !== shell) await caches.delete(name)
  await self.clients.claim()
})()))
async function price(request) {
  const cache=await caches.open(prices)
  try {
    const r=await fetch(request)
    if(r.ok && !r.redirected && r.headers.get('content-type')?.includes('application/json') &&
       !/private|no-store/.test(r.headers.get('cache-control')||'')) {
      const headers=new Headers(r.headers)
      headers.set('X-Saved-At', new Date().toISOString())
      const saved=new Response(await r.clone().arrayBuffer(),{headers})
      await cache.put(request.url,saved)
      const all=await cache.keys()
      for (const old of all.slice(0,Math.max(0,all.length-15))) await cache.delete(old)
    }
    return r
  } catch {
    return await cache.match(request.url) || Response.error()
  }
}
self.addEventListener('fetch', event=>{
  const r=event.request
  const u=new URL(r.url)
  if(r.method!=='GET'||u.origin!==self.location.origin||r.headers.has('Authorization'))return
  if(publicRoutes.has(u.pathname)) {
    event.respondWith(price(r))
  } else if(r.mode==='navigate' && routes.has(u.pathname)) {
    event.respondWith(fetch(r).catch(async()=> (await caches.open(shell)).match('/index.html')))
  } else if(self.assets.includes(u.pathname) && !u.search) {
    event.respondWith(caches.open(shell).then(async cache=>await cache.match(u.pathname)||fetch(r)))
  }
})
