import { createHash } from 'node:crypto';
import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'

/**
 * Emits a small offline app-shell service worker during production build.
 * Caches only public app assets/HTML (no personal data, no external covers).
 * Cache version is tied to the built asset list, separate from IndexedDB migrations.
 */
function offlineShellPlugin(): Plugin {
  return {
    name: 'reading-tracker-offline-shell',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set<string>([
        '/',
        '/index.html',
        '/manifest.webmanifest',
        '/favicon.png',
        '/favicon.svg',
        '/icons/icon.svg',
        '/icons/icon-180.png',
        '/icons/icon-192.png',
        '/icons/icon-512.png',
        '/icons/icon-maskable-512.png',
      ]);
      for (const fileName of Object.keys(bundle)) {
        if (/\.(js|css|svg|png|woff2?)$/.test(fileName)) {
          assets.add(`/${fileName}`);
        }
      }
      const precache = [...assets].sort();
      const version = createHash('sha256')
        .update(precache.join('\n'))
        .digest('hex')
        .slice(0, 12);
      const cacheName = `reading-tracker-shell-${version}`;

      const sw = `const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('reading-tracker-shell-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/'))) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }))
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), offlineShellPlugin()],
})
