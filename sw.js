// No quote caching and no background push configured.
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{const target=list.find(c=>c.url.startsWith(self.registration.scope));return target?target.focus():clients.openWindow(self.registration.scope);}));});
