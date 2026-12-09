/* Service worker do CRM: so recebe os avisos (push) do celular/computador. Nao guarda cache. */
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function(e){
  var d = {};
  try{ d = e.data ? e.data.json() : {}; }catch(err){}
  e.waitUntil((async function(){
    try{ if(self.navigator && self.navigator.setAppBadge && d.total) await self.navigator.setAppBadge(d.total); }catch(err){}
    await self.registration.showNotification(d.titulo || 'AGCentral CRM', {
      body: d.corpo || '', icon: 'icons/icon-192.png', badge: 'icons/favicon-32.png', tag: 'agcentral-diario'
    });
  })());
});
self.addEventListener('notificationclick', function(e){
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type:'window', includeUncontrolled:true }).then(function(lista){
    for(var i=0;i<lista.length;i++){ if('focus' in lista[i]) return lista[i].focus(); }
    return self.clients.openWindow('./index.html');
  }));
});
