// Shared constants, math helpers, seeded RNG streams, tiny event bus.
export const W = 640, H = 360;
export const $ = id => document.getElementById(id);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const approach = (v, t, s) => v < t ? Math.min(v + s, t) : Math.max(v - s, t);
// audit2 #19: independent seeded streams (gameplay / fx / audio) so tests repeat.
function stream(seed) { let s = seed >>> 0 || 1;
  const f = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  f.reseed = v => { s = v >>> 0 || 1; }; f.range = (a, b) => a + f() * (b - a);
  f.pick = arr => arr[Math.floor(f() * arr.length)]; return f; }
export const rnd = stream(987654321);       // gameplay
export const rndFx = stream(123456789);     // particles/weather
export const rndAudio = stream(555777999);  // sfx variation
export const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const Bus = { m: {}, on(e, f) { (this.m[e] = this.m[e] || []).push(f); },
  emit(e, d) { (this.m[e] || []).forEach(f => { try { f(d); } catch (err) {} }); } };
