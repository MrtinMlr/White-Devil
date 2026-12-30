// Global error surface + PWA registration (audit9 #99/#100). Loaded
// before the module graph: if an import fails, the player gets a
// reload button instead of a loading screen frozen forever.
(function () {
  var shown = false;
  function showError(msg) {
    if (shown) return; shown = true;
    var fa = document.documentElement.lang === 'fa';
    var box = document.createElement('div');
    box.id = 'bootError';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;' +
      'flex-direction:column;gap:14px;align-items:center;' +
      'justify-content:center;background:rgba(4,5,12,.94);' +
      'color:#ece1c8;font-family:Vazirmatn,Tahoma,sans-serif;' +
      'text-align:center;padding:24px';
    box.innerHTML = '<div style="font-size:34px;color:#f0d48a">◆</div>' +
      '<p>' + (fa ? 'بازی بارگذاری نشد. اتصال را بررسی کن و دوباره تلاش کن.'
        : 'The game failed to load. Check your connection and try again.') +
      '</p>' +
      (msg ? '<p style="opacity:.55;font-size:12px;max-width:520px">' +
        String(msg).slice(0, 200) + '</p>' : '') +
      '<button id="bootReload" style="padding:12px 34px;' +
      'border:1px solid #c9a44a;color:#ffe9b0;background:#1c1206;' +
      'font-size:16px;cursor:pointer">' +
      (fa ? 'بارگذاری دوباره' : 'Reload') + '</button>';
    document.body.appendChild(box);
    document.getElementById('bootReload').onclick = function () {
      location.reload();
    };
  }
  window.addEventListener('error', function (e) {
    // Only boot-critical failures surface; runtime errors after ready
    // are logged, not fatal (the game keeps running).
    if (!window.__wdReady) showError(e.message);
  });
  window.addEventListener('unhandledrejection', function (e) {
    if (!window.__wdReady) showError(e.reason && e.reason.message);
  });
  // Watchdog: module graph never became ready (blocked import etc.).
  setTimeout(function () {
    if (!window.__wdReady) showError('boot timeout');
  }, 20000);
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' ||
       location.hostname === 'localhost' ||
       location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
