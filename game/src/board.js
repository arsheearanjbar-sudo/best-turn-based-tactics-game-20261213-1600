// board.js — the isometric grid: projection and picking, terrain queries, Dijkstra
// movement range with path reconstruction, line of sight, lantern-light field, and
// the tide's flood schedule. All functions take the battle state explicitly.

import { COLS, ROWS, TERRAIN } from './data.js';

// Isometric diamond geometry. The board is centred between the two HUD panels.
export const TILE_W = 82;
export const TILE_H = 40;
export const ORIGIN_X = 640;
export const ORIGIN_Y = 74;

export const key = (x, y) => `${x},${y}`;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const chebyshev = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

/** Grid tile centre -> screen point (the diamond's centre). */
export function tileToScreen(x, y) {
  return {
    x: ORIGIN_X + (x - y) * (TILE_W / 2),
    y: ORIGIN_Y + (x + y) * (TILE_H / 2),
  };
}

/** Screen point -> nearest grid tile, or null when clearly off the board. */
export function screenToTile(px, py) {
  const dx = (px - ORIGIN_X) / (TILE_W / 2);
  const dy = (py - ORIGIN_Y) / (TILE_H / 2);
  const x = Math.round((dx + dy) / 2);
  const y = Math.round((dy - dx) / 2);
  if (!inBounds(x, y)) return null;
  // Reject clicks far outside the diamond even if rounding lands in bounds.
  const c = tileToScreen(x, y);
  if (Math.abs(px - c.x) / (TILE_W / 2) + Math.abs(py - c.y) / (TILE_H / 2) > 1.35) return null;
  return { x, y };
}

/** The four corners of a tile diamond, for canvas paths. */
export function diamondPoints(x, y, shrink = 0) {
  const c = tileToScreen(x, y);
  const hw = TILE_W / 2 - shrink;
  const hh = TILE_H / 2 - shrink / 2;
  return [
    [c.x, c.y - hh], [c.x + hw, c.y], [c.x, c.y + hh], [c.x - hw, c.y],
  ];
}

export function terrainAt(state, x, y) {
  if (!inBounds(x, y)) return TERRAIN['~'];
  return TERRAIN[state.map[y][x]] || TERRAIN['.'];
}

export function elevationAt(state, x, y) {
  return terrainAt(state, x, y).elev;
}

export function isFlooded(state, x, y) {
  return state.flooded.has(key(x, y));
}

/** Can a unit stand here right now? (Terrain, flood, lantern posts.) */
export function isStandable(state, x, y) {
  if (!inBounds(x, y)) return false;
  if (isFlooded(state, x, y)) return false;
  return terrainAt(state, x, y).passable;
}

export function unitAt(state, x, y) {
  return state.units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
}

export function lanternAt(state, x, y) {
  return state.lanterns.find((l) => l.x === x && l.y === y) || null;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Dijkstra movement range for a unit: every reachable tile with its cost and the
 * path to it. Climbing costs +1 per elevation step; reeds and low court cost 1;
 * other units block (allies may be passed through but not stopped on).
 */
export function movementRange(state, unit) {
  const budget = unit.status.root > 0 ? 0 : unit.move;
  const best = new Map();
  const start = key(unit.x, unit.y);
  best.set(start, { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] });
  const queue = [best.get(start)];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!isStandable(state, nx, ny)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const climb = Math.max(0, elevationAt(state, nx, ny) - elevationAt(state, cur.x, cur.y));
      const cost = cur.cost + 1 + climb;
      if (cost > budget) continue;
      const k = key(nx, ny);
      if (!best.has(k) || cost < best.get(k).cost) {
        const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
        best.set(k, node);
        queue.push(node);
      }
    }
  }
  // Cannot stop on an ally.
  for (const [k, node] of [...best]) {
    const occ = unitAt(state, node.x, node.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

/** Shortest path (ignoring move budget) from a tile to any tile satisfying goal. */
export function findPath(state, unit, goalFn, maxCost = 99) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (goalFn(cur.x, cur.y) && !(cur.x === unit.x && cur.y === unit.y)) return cur;
    if (cur.cost >= maxCost) continue;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!isStandable(state, nx, ny)) continue;
      const occ = unitAt(state, nx, ny);
      if (occ && occ !== unit) continue;
      const climb = Math.max(0, elevationAt(state, nx, ny) - elevationAt(state, cur.x, cur.y));
      const cost = cur.cost + 1 + climb;
      const k = key(nx, ny);
      if (!best.has(k) || cost < best.get(k).cost) {
        const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
        best.set(k, node);
        queue.push(node);
      }
    }
  }
  return null;
}

/** Bresenham line of sight: lantern posts and the dais block ranged shots. */
export function hasLineOfSight(state, ax, ay, bx, by) {
  let x = ax;
  let y = ay;
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 40; guard++) {
    if (x === bx && y === by) return true;
    if (!(x === ax && y === ay)) {
      const t = terrainAt(state, x, y);
      if (t.lantern) return false;
      if (t.elev >= 2 && elevationAt(state, ax, ay) < 2) return false;
    }
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return true;
}

/** Effective attack range: high ground grants +1 range to ranged units. */
export function effectiveRange(state, unit) {
  let r = unit.range;
  if (r > 1 && elevationAt(state, unit.x, unit.y) >= 1) r += 1;
  return r;
}

export function inAttackRange(state, unit, tx, ty) {
  const d = manhattan(unit.x, unit.y, tx, ty);
  if (d === 0 || d > effectiveRange(state, unit)) return false;
  if (unit.range > 1 && !hasLineOfSight(state, unit.x, unit.y, tx, ty)) return false;
  return true;
}

/** Tiles within a radius (Manhattan), clipped to the board. */
export function tilesInRadius(cx, cy, radius) {
  const out = [];
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (inBounds(x, y) && manhattan(cx, cy, x, y) <= radius) out.push({ x, y });
    }
  }
  return out;
}

/**
 * The lantern-light field: a Map of tile key -> strength (1 dim, 2 bright).
 * Sources: lit lantern posts (radius 2 + bonus), the Lanternbearer (3 + bonus),
 * every other hero carries a small hand-lamp (radius 1).
 */
export function computeLight(state) {
  const light = new Map();
  const add = (cx, cy, radius, strength) => {
    for (const t of tilesInRadius(cx, cy, radius)) {
      const k = key(t.x, t.y);
      light.set(k, Math.max(light.get(k) || 0, strength));
    }
  };
  for (const l of state.lanterns) {
    if (l.hp > 0) add(l.x, l.y, 2 + state.lightBonus, 2);
  }
  for (const u of state.units) {
    if (u.hp <= 0 || u.side !== 'hero') continue;
    if (u.kind === 'lantern') add(u.x, u.y, 3 + state.lightBonus, 2);
    else add(u.x, u.y, 1, 1);
  }
  return light;
}

export function lightAt(state, x, y) {
  return state.light.get(key(x, y)) || 0;
}

/**
 * Which low tiles flood at the start of the NEXT round, given the tide level.
 * The tide claims low tiles in a fixed order (nearest the water first), a few
 * more each round, so the telegraph is honest and readable.
 */
export function floodSchedule(state) {
  const lows = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (state.map[y][x] === ',') {
        // Distance to the nearest deep-water tile decides flood order.
        let d = 99;
        for (let wy = 0; wy < ROWS; wy++) {
          for (let wx = 0; wx < COLS; wx++) {
            if (state.map[wy][wx] === '~') d = Math.min(d, manhattan(x, y, wx, wy));
          }
        }
        lows.push({ x, y, d });
      }
    }
  }
  lows.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  return lows;
}

export function tilesFloodingBy(state, tideLevel) {
  const perRound = state.floodPerRound || 4;
  const count = Math.max(0, tideLevel - state.tideStart) * perRound;
  return floodSchedule(state).slice(0, count);
}

/** Nearest standable, unoccupied tile (for flood push-out and summons). */
export function nearestFreeTile(state, x, y, maxRadius = 3) {
  for (let r = 0; r <= maxRadius; r++) {
    for (const t of tilesInRadius(x, y, r)) {
      if (manhattan(x, y, t.x, t.y) !== r) continue;
      if (isStandable(state, t.x, t.y) && !unitAt(state, t.x, t.y)) return t;
    }
  }
  return null;
}

/** Deterministic seeded RNG (mulberry32) for daily / skirmish generation. */
export function seededRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Procedural shrine court for Daily Seed / Skirmish / Endless. */
export function generateMap(rng, density = 1) {
  const rows = [];
  for (let y = 0; y < ROWS; y++) {
    let row = '';
    for (let x = 0; x < COLS; x++) {
      const edge = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
      const r = rng();
      let c = '.';
      if (edge && r < 0.45 * density) c = '~';
      else if (r < 0.10 * density) c = ',';
      else if (r < 0.10 * density + 0.09) c = 'r';
      else if (r < 0.10 * density + 0.13) c = 's';
      row += c;
    }
    rows.push(row.split(''));
  }
  // The dais and steps at the heart, lantern posts at the quarters.
  const put = (x, y, c) => { rows[y][x] = c; };
  put(5, 3, 'S'); put(5, 4, 's'); put(4, 3, 's'); put(6, 3, 's'); put(5, 2, 's');
  put(2, 2, 'L'); put(8, 2, 'L'); put(2, 5, 'L'); put(8, 5, 'L');
  // Guarantee a dry hero deployment zone on the west side.
  for (const [x, y] of [[1, 2], [1, 3], [1, 4], [1, 5], [2, 3], [2, 4]]) {
    if (rows[y][x] === '~' || rows[y][x] === 'L') rows[y][x] = '.';
  }
  return rows.map((r) => r.join(''));
}
