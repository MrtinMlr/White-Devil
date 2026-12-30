// White Devil v8 level tests (audit5 level architecture + encounters).
// Reachability graph over real platform surfaces with the game's actual
// jump physics (simulated from level.js T), no-soft-lock exit paths,
// content-variety (the anti-template assertions), enemy placement not
// inside geometry, mechanism/miniboss/encounter data sanity, and the
// teach-by-doing tutorial predicates (every step completable).
import assert from 'node:assert/strict';

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
};
const ta = async (name, fn) => {
  try { await fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
};

const regions = await import('../js/world/regions/index.js');
const level = await import('../js/world/level.js');
const { T, TUTORIAL_STEPS, mechanismReleased } = level;
const GY = 318;

// ---- real jump physics, simulated from the tuning constants ----
function jumpSim() {
  let y = 0, vy = T.jumpV, time = 0, peak = 0;
  const dt = 1 / 600;
  while (time < 2) {
    const g = vy > 0 ? T.grav * T.fallMul
      : (Math.abs(vy) < 90 ? T.grav * T.apexMul : T.grav);
    vy += g * dt; y += vy * dt; time += dt;
    peak = Math.min(peak, y);
    if (y >= 0 && time > 0.1) break;
  }
  return { height: -peak, airtime: time, range: T.run * time };
}
const JUMP = jumpSim();
const MAX_RISE = 104;            // authored limit, margin under height
const MAX_GAP = 150;             // authored limit, margin under range
t('physics: jump height/range leave design margin', () => {
  assert.ok(JUMP.height > MAX_RISE + 15, `height ${JUMP.height}`);
  assert.ok(JUMP.range > MAX_GAP + 20, `range ${JUMP.range}`);
});

// ---- platform graph ----
// Nodes: every plat top surface + mover end positions + mechanism
// bridges. Edge A->B when the jump/fall between surfaces is inside the
// authored limits. Shortcut doors are teleport edges (both ways once
// open; the far side is reached on foot first, so no false progress).
function buildGraph(r) {
  const nodes = [];
  const add = (x, y, w, tag) => { nodes.push({ x, y, w, tag }); return nodes.length - 1; };
  for (const p of r.plats) add(p.x, p.y, p.w, 'plat');
  for (const w of r.walls || []) add(w.x, w.y, w.w, 'wall-top');
  const moverNodes = [];
  for (const m of r.movers || []) {
    const a = add(m.x, m.y, m.w, 'mover');
    const b = add(m.x + (m.dx || 0), m.y + (m.dy || 0), m.w, 'mover');
    moverNodes.push([a, b]);
  }
  const bridgeNodes = new Map();
  for (const m of r.mechanisms || []) if (m.bridge)
    bridgeNodes.set(m.id, add(m.bridge.x, m.bridge.y, m.bridge.w, 'bridge'));
  const gap = (a, b) => Math.max(0,
    Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)));
  const canReach = (a, b) => {
    const rise = a.y - b.y, g = gap(a, b);
    if (rise > MAX_RISE) return false;
    const maxGap = rise >= 0 ? MAX_GAP - rise * 0.35
      : MAX_GAP + Math.min(130, -rise * 0.55);
    return g <= maxGap;
  };
  const adj = nodes.map(() => []);
  for (let i = 0; i < nodes.length; i++)
    for (let j = 0; j < nodes.length; j++)
      if (i !== j && canReach(nodes[i], nodes[j])) adj[i].push(j);
  for (const [a, b] of moverNodes) { adj[a].push(b); adj[b].push(a); }
  return { nodes, adj, bridgeNodes };
}
function bfs(adj, starts) {
  const seen = new Set(starts), q = [...starts];
  while (q.length) {
    const n = q.shift();
    for (const m of adj[n]) if (!seen.has(m)) { seen.add(m); q.push(m); }
  }
  return seen;
}
// nearest surface node a point (feet at fy) can stand on / jump from
function nodeAt(nodes, x, fy) {
  let best = -1, bestScore = 1e9;
  nodes.forEach((n, i) => {
    if (x < n.x - 46 || x > n.x + n.w + 46) return;
    const dy = Math.abs(n.y - fy);
    if (dy > 140) return;
    const score = dy + Math.max(0, Math.max(n.x - x, x - (n.x + n.w)));
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}

const regs = [];
for (const id of regions.REGION_ORDER) regs.push(await regions.loadRegion(id));

for (const r of regs) {
  await ta(`levels ${r.id}: spawn reaches gate/shrines/content, no soft-lock`, () => {
    const { nodes, adj, bridgeNodes } = buildGraph(r);
    const spawn = nodeAt(nodes, r.spawn.x, GY);
    assert.ok(spawn >= 0, 'spawn surface');
    // mechanism bridges join the graph once their mechanism is reached
    let seen = bfs(adj, [spawn]);
    for (let iter = 0; iter < 4; iter++) {
      let grew = false;
      for (const m of r.mechanisms || []) {
        const at = nodeAt(nodes, m.x, m.y);
        const bridge = bridgeNodes.get(m.id);
        if (at >= 0 && seen.has(at) && bridge !== undefined &&
            !seen.has(bridge)) {
          seen = bfs(adj, [...seen, bridge]); grew = true;
        }
      }
      // shortcut teleport: far side reached on foot -> near side opens
      for (const sc of r.shortcuts || []) {
        const far = nodeAt(nodes, sc.farX, sc.farY ?? GY);
        const near = nodeAt(nodes, sc.nearX, sc.nearY ?? GY);
        if (far >= 0 && near >= 0 && seen.has(far) && !seen.has(near)) {
          seen = bfs(adj, [...seen, near]); grew = true;
        }
      }
      if (!grew) break;
    }
    const mustReach = [
      ['gate', r.gate.x, GY], ['exit', r.exit.x, GY],
      ...r.shrines.map((x, i) => [`shrine${i}`, x, GY]),
      ...r.npcs.map(n => [`npc ${n.id}`, n.x, GY]),
      ...r.pickups.map(p => [`pickup ${p.id}`, p.x, p.y + 30]),
      ...(r.mechanisms || []).map(m => [`mechanism ${m.id}`, m.x, m.y]),
      ...(r.secrets || []).map(s => [`secret ${s.id}`, s.x + s.w / 2, s.y + s.h]),
    ];
    if (r.miniboss) mustReach.push(['miniboss', r.miniboss.x,
      r.miniboss.y + 50]);
    for (const [label, x, fy] of mustReach) {
      const n = nodeAt(nodes, x, fy);
      assert.ok(n >= 0, `${label}: no surface near ${x},${fy}`);
      assert.ok(seen.has(n), `${label} unreachable from spawn`);
    }
    // no soft-lock: every reachable surface can get back to spawn or
    // onward to the gate (reverse BFS from both)
    const radj = nodes.map(() => []);
    adj.forEach((outs, i) => outs.forEach(j => radj[j].push(i)));
    const gate = nodeAt(nodes, r.gate.x, GY);
    const canExit = bfs(radj, [spawn, gate]);
    for (const n of seen)
      assert.ok(canExit.has(n),
        `soft-lock: surface ${JSON.stringify(nodes[n])} has no exit path`);
  });

  await ta(`levels ${r.id}: enemy placement not inside geometry`, () => {
    const solids = [...r.plats.filter(p => !p.oneway), ...(r.walls || [])];
    const specs = [...r.enemies,
      ...(r.encounters || []).flatMap(e => e.waves.flat()),
      ...(r.miniboss ? [{ type: r.miniboss.type, x: r.miniboss.x,
        y: r.miniboss.y }, ...(r.miniboss.adds || [])] : [])];
    const H = { brute: 50, shieldbearer: 44, ember: 44, shade: 34, wraith: 34 };
    for (const e of specs) {
      const h = H[e.type] || 40;
      for (const p of solids) {
        const overlapX = e.x + 9 > p.x && e.x - 9 < p.x + p.w;
        const overlapY = e.y + h > p.y + 4 && e.y < p.y + p.h - 4;
        assert.ok(!(overlapX && overlapY),
          `${e.type}@${e.x},${e.y} inside plat ${JSON.stringify(p)}`);
      }
    }
  });

  await ta(`levels ${r.id}: authored structure (puzzle/miniboss/arena/pacing)`, () => {
    assert.ok((r.mechanisms || []).length >= 2, 'mechanisms >= 2');
    assert.ok(r.miniboss && r.miniboss.arena[1] > r.miniboss.arena[0],
      'miniboss with arena');
    assert.ok((r.encounters || []).length >= 3, 'encounters >= 3');
    assert.ok((r.encounters || []).some(e => e.waves.length >= 2),
      'a reinforcement encounter');
    assert.ok((r.encounters || []).some(e => e.setpiece), 'a set piece');
    assert.ok((r.encounters || []).some(e => e.lock), 'a lock-in');
    const kinds = new Set((r.zones || []).map(z => z.kind));
    for (const k of ['quiet', 'explore', 'heavy'])
      assert.ok(kinds.has(k), `pacing kind ${k}`);
    assert.ok(r.rooms.length >= 5, 'rooms >= 5');
    assert.ok(r.rooms.every(rm => rm.y0 !== undefined && rm.y1 > rm.y0),
      'rooms are spatial 2D bounds');
    const heights = new Set(r.plats.filter(p => !p.oneway).map(p => p.y));
    assert.ok(heights.size >= 4, `ground heights varied: ${[...heights]}`);
    assert.ok(r.secrets.every(s => s.clue && s.id), 'secrets have clues+ids');
    if (r.boss) assert.ok(r.boss.arena[1] - r.boss.arena[0] >= 200,
      'bespoke boss arena bounds');
    const moverKinds = new Set((r.movers || []).map(m => m.kind));
    assert.ok(moverKinds.size >= 2, 'varied mover kinds');
  });
}

await ta('levels: regions are NOT one template (content variety)', () => {
  const vec = r => ({
    npcs: r.npcs.length, pickups: r.pickups.length,
    secrets: r.secrets.length, rooms: r.rooms.length,
    zones: r.zones.length, traps: r.traps.length,
    movers: r.movers.length, enemies: r.enemies.length,
    encounters: r.encounters.length, mechanisms: r.mechanisms.length,
    destructibles: r.destructibles.length, backtracks: r.backtracks.length,
    width: r.width,
  });
  const vecs = regs.map(vec);
  for (let i = 0; i < vecs.length; i++)
    for (let j = i + 1; j < vecs.length; j++) {
      const diff = Object.keys(vecs[i])
        .filter(k => vecs[i][k] !== vecs[j][k]).length;
      assert.ok(diff >= 5,
        `${regs[i].id} vs ${regs[j].id}: only ${diff} count differences`);
    }
  const trapRhythms = regs.map(r =>
    [...new Set(r.traps.map(t => t.period))].sort().join(','));
  assert.equal(new Set(trapRhythms).size, 5, 'trap rhythm per region');
  const mechKinds = regs.map(r =>
    [...new Set(r.mechanisms.map(m => m.kind))].sort().join(','));
  assert.ok(new Set(mechKinds).size >= 4, 'puzzle type per region');
  const minibossTypes = regs.map(r => r.miniboss.type);
  assert.ok(new Set(minibossTypes).size >= 4, 'miniboss identity per region');
});

t('tutorial: every teach-by-doing step completable, none auto-done', () => {
  const idle = { vx: 0, onG: true, vy: 0, atkT: undefined, atkKind: null,
    rollT: undefined, block: 0, healT: 0 };
  const g0 = { progress: { shrinesLit: [], choice: false } };
  for (const step of TUTORIAL_STEPS)
    assert.equal(step.done(idle, g0), false, `${step.id} not auto-done`);
  const doing = {
    move: { ...idle, vx: 200 },
    jump: { ...idle, onG: false, vy: -500 },
    attack: { ...idle, atkT: 0.1 },
    heavy: { ...idle, atkT: 0.1, atkKind: 'heavy' },
    roll: { ...idle, rollT: 0.1 },
    block: { ...idle, block: 1 },
    heal: { ...idle, healT: 0.5 },
    interact: idle,
  };
  for (const step of TUTORIAL_STEPS) {
    const g = step.id === 'interact'
      ? { progress: { shrinesLit: ['frostfall:260'], choice: false } } : g0;
    assert.equal(step.done(doing[step.id], g), true, `${step.id} completable`);
  }
  assert.ok(TUTORIAL_STEPS.length >= 7, 'tutorial covers core verbs');
});

t('mechanisms: grouped release needs every member (Three Bells)', () => {
  const bells = [1, 2, 3].map(i => ({ id: 'b' + i, group: 'bells',
    open: false }));
  assert.equal(mechanismReleased(bells[0], bells), false);
  bells[0].open = bells[1].open = true;
  assert.equal(mechanismReleased(bells[0], bells), false);
  bells[2].open = true;
  assert.equal(mechanismReleased(bells[0], bells), true);
  assert.equal(mechanismReleased({ id: 'solo', open: true }, []), true);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
