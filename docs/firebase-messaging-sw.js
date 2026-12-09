/* Recibe las notificaciones de verificación aunque la app esté cerrada. */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
importScripts('config.js');
firebase.initializeApp(self.FIREBASE_CONFIG);
firebase.messaging();
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL('./', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    for (const c of l) if (c.url.startsWith(url) && 'focus' in c) return c.focus();
    return clients.openWindow(url);
  }));
});
