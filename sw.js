// White Devil service worker (audit9 #99): offline shell + versioned
// audio. Bump VERSION with js/core/state.js VERSION on every release:
// old caches are deleted on activate, so a new deploy never serves a
// stale mix of shell/audio.
const VERSION = '9.0';
const SHELL_CACHE = 'wd-shell-' + VERSION;
const AUDIO_CACHE = 'wd-audio-' + VERSION;
const SHELL = [
 "./",
 "index.html",
 "css/style.css",
 "manifest.webmanifest",
 "assets/fonts/fonts.css",
 "assets/fonts/vazirmatn-arabic.woff2",
 "assets/fonts/vazirmatn-latin.woff2",
 "assets/fonts/cinzel-600.woff2",
 "assets/fonts/cinzel-700.woff2",
 "assets/icon-192.png",
 "assets/icon-512.png",
 "assets/icon-180.png",
 "assets/audio/manifest.json",
 "assets/sprites/manifest.json",
 "assets/sprites/hero-longsword.png",
 "js/audio.js",
 "js/boot-guard.js",
 "js/input.js",
 "js/main.js",
 "js/render.js",
 "js/core/i18n.js",
 "js/core/state.js",
 "js/core/storage.js",
 "js/core/utils.js",
 "js/core/viewport.js",
 "js/art/background.js",
 "js/art/pixel.js",
 "js/art/regions-art.js",
 "js/art/sprites.js",
 "js/entities/boss.js",
 "js/entities/enemies.js",
 "js/entities/player.js",
 "js/world/level.js",
 "js/world/regions/abyss.js",
 "js/world/regions/ashen.js",
 "js/world/regions/cathedral.js",
 "js/world/regions/crimson.js",
 "js/world/regions/frostfall.js",
 "js/world/regions/index.js",
 "js/ui/hud.js",
 "js/ui/menu.js",
 "js/systems/collect.js",
 "js/systems/difficulty.js",
 "js/systems/extras.js",
 "js/systems/live.js",
 "js/systems/morality.js",
 "js/systems/narrative.js",
 "js/systems/particles.js",
 "js/systems/progression.js",
 "js/systems/quests.js",
 "js/systems/registry.js",
 "js/systems/save.js",
 "js/engine/loop.js",
 "js/engine/physics.js"
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL_CACHE)
    .then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k !== SHELL_CACHE && k !== AUDIO_CACHE)
    .map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const isAudio = url.pathname.includes('/assets/audio/') &&
    !url.pathname.endsWith('manifest.json');
  if (isAudio) {
    // Audio: cache-first (17MB never re-downloads), fill on miss.
    e.respondWith(caches.open(AUDIO_CACHE).then(async cache => {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  // Shell/code: stale-while-revalidate so updates land next visit
  // while offline still boots instantly.
  e.respondWith(caches.open(SHELL_CACHE).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(res => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
