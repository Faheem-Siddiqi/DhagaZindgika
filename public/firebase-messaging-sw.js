self.addEventListener('push',event=>{event.waitUntil(self.registration.showNotification('Dhaga',{body:'You have a new private update.',tag:'dhaga-update',icon:'/icon.svg'}));});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(clients.openWindow('/staff'));});
