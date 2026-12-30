// Storage adapter (audit2 #2, audit3 #14): every localStorage touch goes
// through here. Backend consistency: once a write falls back to memory
// (quota / private mode / SecurityError), that key is memory-authoritative
// for the rest of the session — reads never return the stale localStorage
// value, and later writes keep going to memory so a save can never split
// across backends. Quota failures are surfaced, not swallowed: store.onQuota
// callback + store.lastError + store.status() for a UI warning.
const mem = new Map();
const memKeys = new Set(); // keys whose authoritative backend is memory
let lastError = null;
let quotaWarned = false;

function backend() {
  try {
    const t = '__wd_probe__';
    localStorage.setItem(t, '1');
    localStorage.removeItem(t);
    return 'localStorage';
  } catch (e) { return 'memory'; }
}
let probed = null;

export const store = {
  onQuota: null, // assign (key, err) => toast(...) in the UI layer
  get lastError() { return lastError; },
  get(k) {
    if (memKeys.has(k)) return mem.has(k) ? mem.get(k) : null;
    try { return localStorage.getItem(k); }
    catch (e) { lastError = e; return mem.has(k) ? mem.get(k) : null; }
  },
  set(k, v) {
    const val = String(v);
    if (memKeys.has(k)) { mem.set(k, val); return false; }
    try { localStorage.setItem(k, val); return true; }
    catch (e) {
      lastError = e;
      memKeys.add(k); mem.set(k, val); // memory becomes authoritative
      if (!quotaWarned) {
        quotaWarned = true;
        try { store.onQuota?.(k, e); } catch (err) {}
      }
      return false;
    }
  },
  remove(k) {
    mem.delete(k); memKeys.delete(k);
    try { localStorage.removeItem(k); } catch (e) { lastError = e; }
  },
  getJSON(k, dflt) {
    try { const v = store.get(k); return v == null ? dflt : JSON.parse(v); }
    catch (e) { return dflt; }
  },
  setJSON(k, v) {
    try { return store.set(k, JSON.stringify(v)); }
    catch (e) { lastError = e; return false; }
  },
  // Diagnostics for a settings/save warning row.
  status() {
    if (probed === null) probed = backend();
    let used = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        used += (k?.length || 0) + (localStorage.getItem(k)?.length || 0);
      }
    } catch (e) {}
    return { backend: memKeys.size ? 'memory-fallback' : probed,
      persistent: probed === 'localStorage' && memKeys.size === 0,
      fallbackKeys: [...memKeys], usedChars: used,
      lastError: lastError ? String(lastError.name || lastError) : null };
  },
  // Test seam: forget fallback state (Node tests simulate quota).
  _reset() { mem.clear(); memKeys.clear(); lastError = null;
    quotaWarned = false; probed = null; },
};
