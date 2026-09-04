self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => self.clients.claim());
self.addEventListener('fetch', e => {
  // Geen offline-caching, alleen aanwezig zodat Chrome de app installeerbaar acht.
});
