// Region registry + lazy loader. Region modules are NOT imported statically:
// each loads on demand via dynamic import() when its story begins, so the
// game stays light. REGION_META is the only always-resident data (map/menu).
//
// Coordinate conventions (all regions, matching js/world/level.js):
//   canvas 640x360, GY=318 is the main floor line, player height 42.
//   v8 levels are vertical: floors from y~80 (roofs) to y=438
//   (basements; pit death at y>470). Jump: height ~127, range ~180;
//   authored rises <=104, main-path gaps <=150 (tests/levels.test.mjs).
//   plats   {x,y,w,h,oneway?,solid?} top-left; solid unless oneway.
//           Stacked 18px bands render as strata cliffs (render depth).
//   walls   {x,y,w,h} indestructible stone (building shells, pillars).
//   enemies {type,x,y,elite?,hp?,poise?,souls?,patrol?} y = TOP of body.
//   shrines [x,...] on GY (registry-pinned). npcs {id,x} on GY.
//   pickups {id,kind,x,y} y = centre; kind: souls|flask|key|shard|consumable.
//   traps   {kind,x,y,w,period?,offset?,activeDur?,warnDur?} rhythm data.
//   movers  {kind,x,y,w,dx,dy,period} kind: pingpong|falling|elevator|
//           activated (+activatedBy mechanism id).
//   mechanisms {id,kind:lever|bell|crank|rune|plate,x,y(floor),name,
//           group?,bridge?{x,y,w,h,oneway?},barrier?{x,y,w,h},reward?}
//           grouped mechanisms release together (Three Bells).
//   encounters {id,name,x0,x1,y0?,y1?,waves:[[spec]],lock?,lockY?,
//           reward?,setpiece?} trigger volumes, reinforcements, lock-in.
//   miniboss {id,type,x,y,hp,poise,souls,arena:[x0,x1],lockY,adds,reward}
//   secrets {id,x,y,w,h,reward,clue:{x,y,text}} alcove + world clue.
//   rooms/zones {x0,x1,y0?,y1?,kind} spatial 2D bounds; kind = pacing
//           (quiet|explore|fight|rest|heavy|puzzle|risk|boss).
//   shortcuts {nearX,farX,nearY?,farY?,kind} opens from the far side.
//   mainBoss {id,x,arena:[x0,x1]} | null — the region's ONE main boss.
//           id is canonical (level.js BOSS_DEFS / registry BOSS_IDS);
//           hp/name/souls/poise come from BOSS_DEFS only, never from
//           region data. null = authored no-main-boss design (Crimson:
//           miniboss + dash gate). Distinct from miniboss {id,...}.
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
  if (!cache.has(id)) cache.set(id, LOADERS[id]().then(m => {
    const data = m.default;
    // Deprecated read-only alias for legacy consumers that still read
    // data.boss (loop.js cathedral gate check, levels test reachability):
    // SAME object as mainBoss, never a second authored boss. New code
    // must read mainBoss; spawn code does. Integrator: drop the alias
    // once loop.js/levels.test.mjs read mainBoss.
    if (data.mainBoss && !data.boss) data.boss = data.mainBoss;
    return data;
  }));
  return cache.get(id);
}
