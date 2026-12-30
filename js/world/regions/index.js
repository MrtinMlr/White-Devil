// Region registry + lazy loader. Region modules are NOT imported statically:
// each loads on demand via dynamic import() when its story begins, so the
// game stays light. REGION_META is the only always-resident data (map/menu).
//
// Coordinate conventions (all regions, matching js/world/level.js):
//   canvas 640x360, ground top GY=318, player height 42 (spawn y = 276).
//   plats   {x,y,w,h,oneway?} top-left; ground h=120 solid, ledges h=12
//           oneway at y 196-260. Ground gaps <=120px, ledge rises <=72px.
//   enemies {type,x,y,elite?} y = TOP of body: ground walkers 278, brute
//           268, wraith hover 198; ledge enemies y = ledgeY - 40.
//           types: husk, cultist (level.js internal name: 'cult'), brute,
//           wraith + new acolyte, thorn, ember, shade (coordinator FSMs).
//   shrines [x,...] ground-line centres. npcs {id,x} on the ground line.
//   pickups {id,kind,x,y} y = centre; kind: souls|flask|key|shard|consumable.
//   traps   {kind,x,y,w} y = surface line it sits on, drawn upward.
//   movers  {x,y,w,dx,dy,period} top-left start; ping-pongs by (dx,dy)
//           over `period` seconds (one full there-and-back cycle).
//   secrets {x,y,w,h,reward} hidden alcove rect; reward 'relic:<id>'|'souls:<n>'.
//   gate    {x,kind:'boss'|'seal'|'dash',boss?} blocks exit until cleared.
//   exit    {x,to} next region id, or 'ending' after the Abyss.
//   landmarks {kind,x} / decor {kind,x,y} y = base line it stands on.
//   palette sky = band colours top->horizon; fog = rgba() string.
//   music   {root: tonic Hz, mode, tempo: bpm}.
export const REGION_ORDER = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'];

export const REGION_META = [
  { id: 'frostfall', name: { fa: 'گذرگاه یخبندان', en: 'Frostfall Pass' }, accent: '#eccb7c' },
  { id: 'cathedral', name: { fa: 'کلیسای توخالی', en: 'Hollow Cathedral' }, accent: '#f0c476' },
  { id: 'crimson', name: { fa: 'جنگل سرخ', en: 'Crimson Forest' }, accent: '#e5484d' },
  { id: 'ashen', name: { fa: 'دژ خاکستر', en: 'Ashen Fortress' }, accent: '#f59a3c' },
  { id: 'abyss', name: { fa: 'مغاک', en: 'The Abyss' }, accent: '#a678ff' },
];

const LOADERS = {
  frostfall: () => import('./frostfall.js'),
  cathedral: () => import('./cathedral.js'),
  crimson: () => import('./crimson.js'),
  ashen: () => import('./ashen.js'),
  abyss: () => import('./abyss.js'),
};

const cache = new Map();

// loadRegion(id) -> Promise<region object>. Cached: repeat calls return the
// same promise/object, so fast-travel back never re-downloads a region.
export function loadRegion(id) {
  if (!LOADERS[id]) return Promise.reject(new Error('unknown region: ' + id));
  if (!cache.has(id)) cache.set(id, LOADERS[id]().then(m => m.default));
  return cache.get(id);
}
