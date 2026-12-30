// Storage adapter (audit2 #2): every localStorage touch goes through here.
// SecurityError / QuotaExceeded / private-mode never crash the game.
const mem = new Map();
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return mem.has(k) ? mem.get(k) : null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; }
    catch (e) { mem.set(k, String(v)); return false; } },
  remove(k) { try { localStorage.removeItem(k); } catch (e) {} mem.delete(k); },
  getJSON(k, dflt) { try { const v = store.get(k); return v == null ? dflt : JSON.parse(v); }
    catch (e) { return dflt; } },
  setJSON(k, v) { try { return store.set(k, JSON.stringify(v)); } catch (e) { return false; } },
};
