// main.js — LANTERNFALL game state and rules: battle setup for the four modes,
// turn flow (player phase, animated enemy phase, tide and status ticks), combat
// resolution with forecasts, the twelve hero abilities, push/pull physics,
// objectives, XP upgrades, input (mouse + full keyboard), and the render loop.
// Drawing lives in render.js / ui.js; wraith planning in ai.js; tables in data.js.

import { W, H, HEROES, MISSIONS, UPGRADES, heroById, enemyById, TERRAIN } from './data.js';
import {
  key, manhattan, movementRange, inAttackRange, effectiveRange, computeLight,
  lightAt, terrainAt, elevationAt, unitAt, tilesInRadius, tilesFloodingBy,
  nearestFreeTile, seededRng, generateMap, screenToTile, tileToScreen, isStandable,
} from './board.js';
import { computeAllIntents, planEnemyTurn, livingHeroes, livingEnemies } from './ai.js';
import { drawBattle, unitScreenPos } from './render.js';
import {
  drawBattleHUD, drawMenu, drawCampaign, drawSkirmishSetup, drawHelp,
  drawEndOverlay, drawPause, drawIntro,
} from './ui.js';
import { sfx, toggleMute, unlockAudio } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

let nextId = 1;

const state = {
  screen: 'menu', // menu | campaign | skirmish | battle
  mode: 'campaign',
  modeLabel: '',
  missionName: '',
  missionIdx: 0,
  objective: 'defeat',
  objectiveText: '',
  introText: '',
  showIntro: false,
  map: MISSIONS[2].map,
  units: [],
  lanterns: [],
  flooded: new Set(),
  floodNext: new Set(),
  light: new Map(),
  lightBonus: 0,
  tideStart: 1,
  tideLevel: 1,
  floodPerRound: 4,
  round: 1,
  phase: 'player',
  selectedId: null,
  hover: null,
  hoverUnit: null,
  cursor: { x: 2, y: 3 },
  moveTiles: null,
  attackTiles: [],
  abilityTiles: [],
  aoePreview: [],
  pathPreview: [],
  intents: [],
  targeting: null, // 'attack' | ability index | null
  forecast: null,
  log: [],
  banner: null,
  floaters: [],
  particles: [],
  projectiles: [],
  rings: [],
  shake: 0,
  busy: false,
  paused: false,
  showHelp: false,
  result: null,
  resultText: '',
  resultStats: [],
  buttons: [],
  mouse: { x: -99, y: -99 },
  rng: Math.random,
  // Campaign persistence.
  campaignProgress: 0,
  level: 1,
  xp: 0,
  upgradesOwned: [],
  pendingUpgrade: null,
  mods: { hp: 0, move: 0, atk: 0, hit: 0, light: 0, shieldStart: 0 },
  skirmish: { size: 1, difficulty: 1, tide: 1 },
  wave: 1,
  score: 0,
  kills: 0,
  surviveRounds: 0,
  reinforcements: false,
  activeEnemyId: null,
  shot: shotName,
  frozen: !!shotName,
  time: 0,
};

function announce(msg) {
  if (statusEl) statusEl.textContent = msg;
}

function log(msg) {
  state.log.push(msg);
  if (state.log.length > 30) state.log.shift();
  announce(msg);
}

function banner(text, sub = '', life = 2.2) {
  state.banner = { text, sub, t: 0, life };
}

const wait = (ms) => new Promise((resolve) => {
  if (state.frozen) { resolve(); return; }
  const started = performance.now();
  const tick = () => {
    if (!state.paused && performance.now() - started >= ms) resolve();
    else setTimeout(tick, 30);
  };
  tick();
});

// ------------------------------------------------------------ unit factory
function makeHero(def, x, y) {
  const m = state.mods;
  return {
    id: nextId++, side: 'hero', kind: def.id, name: def.name, title: def.title,
    blurb: def.blurb, weapon: def.weapon, color: def.color, cloak: def.cloak,
    accent: def.accent, abilities: def.abilities,
    x, y, hp: def.hp + m.hp, maxHp: def.hp + m.hp,
    move: def.move + m.move, range: def.range, atk: def.atk + m.atk, speed: def.speed,
    moved: false, acted: false, cd: [0, 0],
    status: { burn: 0, soak: 0, stun: 0, root: 0, shield: m.shieldStart },
    flash: 0, lungeX: 0, lungeY: 0,
  };
}

function makeEnemy(kindId, x, y, scale = 1) {
  const def = enemyById(kindId);
  const hp = Math.round(def.hp * scale);
  return {
    id: nextId++, side: 'enemy', kind: def.id, name: def.name, title: def.blurb,
    blurb: def.blurb, shape: def.shape, boss: !!def.boss,
    color: def.color, cloak: def.cloak, accent: '#e6d9ff', abilities: [],
    x, y, hp, maxHp: hp,
    move: def.move, range: def.range, atk: def.atk + (scale > 1.15 ? 1 : 0), speed: def.speed,
    moved: false, acted: false, cd: [0, 0],
    status: { burn: 0, soak: 0, stun: 0, root: 0, shield: 0 },
    flash: 0, lungeX: 0, lungeY: 0,
  };
}

function collectLanterns(map) {
  const lanterns = [];
  map.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c === 'L') lanterns.push({ x, y, hp: 12, maxHp: 12 });
    });
  });
  return lanterns;
}

// ------------------------------------------------------------ battle setup
function setupBattle({ map, heroSpawns, enemySpawns, objective, objectiveText,
  missionName, introText = '', tideStart = 1, enemyScale = 1, surviveRounds = 0,
  reinforcements = false, showIntro = true }) {
  state.map = map;
  state.units = [];
  state.lanterns = collectLanterns(map);
  state.flooded = new Set();
  state.tideStart = tideStart;
  state.tideLevel = tideStart;
  state.round = 1;
  state.phase = 'player';
  state.objective = objective;
  state.objectiveText = objectiveText;
  state.missionName = missionName;
  state.introText = introText;
  state.showIntro = showIntro && !state.frozen;
  state.surviveRounds = surviveRounds;
  state.reinforcements = reinforcements;
  state.result = null;
  state.targeting = null;
  state.forecast = null;
  state.floaters = [];
  state.particles = [];
  state.projectiles = [];
  state.rings = [];
  state.log = [];
  state.kills = 0;
  state.lightBonus = state.mods.light;
  HEROES.forEach((def, i) => {
    const [x, y] = heroSpawns[i] || [1, 1 + i];
    state.units.push(makeHero(def, x, y));
  });
  for (const [kind, x, y] of enemySpawns) {
    state.units.push(makeEnemy(kind, x, y, enemyScale));
  }
  state.screen = 'battle';
  state.selectedId = state.units.find((u) => u.side === 'hero').id;
  updateFloodTelegraph();
  refreshDerived();
  log(`${missionName} — ${objectiveText}.`);
}

function startMission(idx) {
  const m = MISSIONS[idx];
  state.mode = 'campaign';
  state.modeLabel = 'Campaign';
  state.missionIdx = idx;
  state.rng = Math.random;
  state.floodPerRound = 4;
  setupBattle({
    map: m.map, heroSpawns: m.heroes, enemySpawns: m.enemies,
    objective: m.objective, objectiveText: m.objectiveText,
    missionName: m.name, introText: m.intro, tideStart: m.tideStart,
    surviveRounds: m.surviveRounds || 0, reinforcements: !!m.reinforcements,
  });
}

const ENEMY_POOL = ['thrall', 'thrall', 'lurker', 'spitter', 'eater', 'bellwraith', 'acolyte', 'revenant'];

function randomEnemySpawns(rng, count, map) {
  const spawns = [];
  let guard = 0;
  while (spawns.length < count && guard++ < 400) {
    const x = 7 + Math.floor(rng() * 4);
    const y = Math.floor(rng() * 8);
    const c = map[y][x];
    if (c === '~' || c === 'L') continue;
    if (spawns.some((s) => s[1] === x && s[2] === y)) continue;
    spawns.push([ENEMY_POOL[Math.floor(rng() * ENEMY_POOL.length)], x, y]);
  }
  return spawns;
}

function startDaily() {
  const now = new Date();
  const seed = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  const rng = seededRng(seed);
  state.mode = 'daily';
  state.modeLabel = 'Daily Seed';
  state.rng = rng;
  state.floodPerRound = 4;
  const map = generateMap(rng, 1);
  setupBattle({
    map, heroSpawns: [[1, 3], [2, 4], [1, 2], [2, 3], [1, 5], [3, 3]],
    enemySpawns: randomEnemySpawns(rng, 7, map),
    objective: 'defeat', objectiveText: `Defeat every wraith — seed ${seed}`,
    missionName: 'Daily Seed', introText: 'The same flooded court for every keeper today. Make the light count.',
    tideStart: 1,
  });
}

function startSkirmish() {
  const { size, difficulty, tide } = state.skirmish;
  const rng = seededRng((Math.random() * 1e9) | 0);
  state.mode = 'skirmish';
  state.modeLabel = 'Skirmish';
  state.rng = Math.random;
  state.floodPerRound = [2, 4, 6][tide];
  const map = generateMap(rng, [0.7, 1, 1.35][size]);
  setupBattle({
    map, heroSpawns: [[1, 3], [2, 4], [1, 2], [2, 3], [1, 5], [3, 3]],
    enemySpawns: randomEnemySpawns(rng, [5, 7, 9][size], map),
    objective: 'defeat', objectiveText: 'Defeat every wraith',
    missionName: 'Skirmish', introText: 'No prophecy, no choir — just a court, a tide, and the dark.',
    tideStart: 1, enemyScale: [0.85, 1, 1.25][difficulty],
  });
}

function startEndless() {
  const rng = seededRng((Math.random() * 1e9) | 0);
  state.mode = 'endless';
  state.modeLabel = 'Endless Waves';
  state.rng = Math.random;
  state.floodPerRound = 3;
  state.wave = 1;
  state.score = 0;
  const map = generateMap(rng, 1);
  setupBattle({
    map, heroSpawns: [[1, 3], [2, 4], [1, 2], [2, 3], [1, 5], [3, 3]],
    enemySpawns: randomEnemySpawns(rng, 5, map),
    objective: 'endless', objectiveText: 'Survive the waves — score for every wraith and round',
    missionName: 'Endless Waves', introText: 'They will keep coming up the steps. How long can the light hold?',
    tideStart: 1,
  });
}

// ------------------------------------------------------------ derived state
function selected() {
  return state.units.find((u) => u.id === state.selectedId && u.hp > 0) || null;
}

function updateFloodTelegraph() {
  const already = new Set(state.flooded);
  state.floodNext = new Set(
    tilesFloodingBy(state, state.tideLevel + 1)
      .map((t) => key(t.x, t.y))
      .filter((k) => !already.has(k)),
  );
}

function refreshDerived() {
  state.light = computeLight(state);
  state.intents = state.phase === 'player' ? computeAllIntents(state) : state.intents;
  refreshHighlights();
}

function refreshHighlights() {
  const u = selected();
  state.moveTiles = null;
  state.attackTiles = [];
  state.abilityTiles = [];
  state.aoePreview = [];
  state.pathPreview = [];
  if (!u || u.side !== 'hero' || state.phase !== 'player' || state.result) return;
  if (state.targeting === null && !u.moved && u.status.stun <= 0) {
    state.moveTiles = movementRange(state, u);
  }
  if (!u.acted && u.status.stun <= 0) {
    if (state.targeting === null || state.targeting === 'attack') {
      for (const e of livingEnemies(state)) {
        if (inAttackRange(state, u, e.x, e.y)) state.attackTiles.push({ x: e.x, y: e.y });
      }
    }
    if (typeof state.targeting === 'number') {
      const ab = u.abilities[state.targeting];
      state.abilityTiles = tilesInRadius(u.x, u.y, ab.range)
        .filter((t) => manhattan(u.x, u.y, t.x, t.y) <= ab.range);
      if (state.hover && ab.aoe > 0 && ab.target === 'tile') {
        state.aoePreview = tilesInRadius(state.hover.x, state.hover.y, ab.aoe);
      } else if (ab.target === 'self' && ab.aoe > 0) {
        state.aoePreview = tilesInRadius(u.x, u.y, ab.aoe);
      }
    }
  }
  if (state.hover && state.moveTiles) {
    const node = state.moveTiles.get(key(state.hover.x, state.hover.y));
    if (node && node.cost > 0) state.pathPreview = node.path;
  }
}

// ------------------------------------------------------------ effects helpers
function floaterAt(unit, text, color, size = 19) {
  const pos = unitScreenPos(state, unit);
  state.floaters.push({ x: pos.x, y: pos.y - 84, text, color, size, t: 0, life: 1.25 });
}

function floaterAtTile(x, y, text, color, size = 19) {
  const c = tileToScreen(x, y);
  state.floaters.push({ x: c.x, y: c.y - 60, text, color, size, t: 0, life: 1.25 });
}

function burst(x, y, color, count = 14, speed = 70) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 46,
      r: 1.8 + Math.random() * 2.6, color, t: 0, life: 0.55 + Math.random() * 0.5,
    });
  }
}

function ringAt(unit, color, maxR = 86) {
  const pos = unitScreenPos(state, unit);
  state.rings.push({ x: pos.x, y: pos.y - 8, color, maxR, t: 0, life: 0.65 });
}

async function slideUnit(unit, path, stepMs = 130) {
  if (!path || path.length < 2) return;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    const steps = state.frozen ? 1 : 7;
    for (let s = 1; s <= steps; s++) {
      unit.animX = from.x + (to.x - from.x) * (s / steps);
      unit.animY = from.y + (to.y - from.y) * (s / steps);
      await wait(stepMs / steps);
    }
    unit.x = to.x;
    unit.y = to.y;
    sfx.step();
    refreshDerived();
  }
  delete unit.animX;
  delete unit.animY;
  refreshDerived();
}

async function lunge(unit, tx, ty) {
  const from = unitScreenPos(state, unit);
  const c = tileToScreen(tx, ty);
  const dx = (c.x - from.x) * 0.22;
  const dy = (c.y - 20 - from.y) * 0.22;
  const steps = state.frozen ? 1 : 5;
  for (let s = 1; s <= steps; s++) {
    unit.lungeX = dx * (s / steps);
    unit.lungeY = dy * (s / steps);
    await wait(26);
  }
  for (let s = steps; s >= 0; s--) {
    unit.lungeX = dx * (s / steps);
    unit.lungeY = dy * (s / steps);
    await wait(24);
  }
  unit.lungeX = 0;
  unit.lungeY = 0;
}

async function projectile(fromUnit, tx, ty, color) {
  const from = unitScreenPos(state, fromUnit);
  const c = tileToScreen(tx, ty);
  const p = {
    x0: from.x, y0: from.y - 44, x1: c.x, y1: c.y - 34,
    t: 0, color, arc: 30,
  };
  state.projectiles.push(p);
  const steps = state.frozen ? 1 : 9;
  for (let s = 1; s <= steps; s++) {
    p.t = s / steps;
    await wait(30);
  }
  state.projectiles = state.projectiles.filter((q) => q !== p);
}

// ------------------------------------------------------------ combat core
export function forecastAttack(attacker, defender, power = attacker.atk, opts = {}) {
  let hit = 86;
  const notes = [];
  if (attacker.side === 'hero') hit += state.mods.hit;
  const defTerrain = terrainAt(state, defender.x, defender.y);
  if (defTerrain.cover && attacker.range > 1) { hit -= defTerrain.cover; notes.push('Reeds cover'); }
  const elevDiff = elevationAt(state, attacker.x, attacker.y) - elevationAt(state, defender.x, defender.y);
  if (elevDiff > 0) { hit += 12; notes.push('High ground'); }
  if (elevDiff < 0) { hit -= 10; notes.push('Shooting uphill'); }
  if (attacker.status.soak > 0) { hit -= 20; notes.push('Attacker Soaked'); }
  let dmg = power;
  if (defender.side === 'enemy' && lightAt(state, defender.x, defender.y) >= 2) {
    dmg += 2; hit += 8; notes.push('In lantern light: +2 dmg');
  }
  if (attacker.side === 'enemy' && lightAt(state, attacker.x, attacker.y) >= 2) {
    hit -= 15; notes.push('Wraith dazzled by light');
  }
  if (attacker.kind === 'lurker' && terrainAt(state, attacker.x, attacker.y).cover) {
    dmg += 3; notes.push('Reed ambush +3');
  }
  if (opts.alwaysHit) hit = 100;
  hit = Math.max(30, Math.min(100, hit));
  return { hit, crit: 12, dmg, notes };
}

function damageUnit(unit, amount, opts = {}) {
  if (unit.hp <= 0 || amount <= 0) return 0;
  let remaining = amount;
  if (unit.status.shield > 0 && !opts.ignoreShield) {
    const absorbed = Math.min(unit.status.shield, remaining);
    unit.status.shield -= absorbed;
    remaining -= absorbed;
    if (absorbed > 0) floaterAt(unit, `-${absorbed} shield`, '#bfe9ff', 15);
  }
  unit.hp -= remaining;
  unit.flash = 0.22;
  const pos = unitScreenPos(state, unit);
  if (remaining > 0) {
    floaterAt(unit, opts.crit ? `${remaining} CRIT!` : `-${remaining}`,
      opts.crit ? '#ffd977' : (unit.side === 'hero' ? '#ff8a8a' : '#e6d9ff'),
      opts.crit ? 24 : 20);
    burst(pos.x, pos.y - 36, opts.color || (unit.side === 'hero' ? '#ff9a5c' : '#b7a6ff'), opts.crit ? 22 : 13);
  }
  if (unit.hp <= 0) {
    unit.hp = 0;
    unit.deathT = 0;
    if (unit.side === 'enemy') {
      state.kills++;
      state.score += unit.boss ? 500 : 100;
      sfx.wraithDie();
      burst(pos.x, pos.y - 34, '#c9a6ff', 30, 95);
      log(`${unit.name} dissolves into the flood.`);
    } else {
      sfx.heroDown();
      log(`${unit.name} has fallen!`);
      if (state.selectedId === unit.id) {
        const next = livingHeroes(state).find((h) => !h.acted) || livingHeroes(state)[0];
        state.selectedId = next ? next.id : null;
      }
    }
    setTimeout(() => { delete unit.deathT; }, state.frozen ? 0 : 850);
  }
  refreshDerived();
  return remaining;
}

function healUnit(unit, amount) {
  if (unit.hp <= 0) return;
  const healed = Math.min(amount, unit.maxHp - unit.hp);
  unit.hp += healed;
  if (healed > 0) {
    floaterAt(unit, `+${healed}`, '#7fe0a8', 19);
    const pos = unitScreenPos(state, unit);
    burst(pos.x, pos.y - 40, '#7fe0a8', 12, 44);
  }
}

function applyStatus(unit, status, turns = 2) {
  if (unit.hp <= 0) return;
  unit.status[status] = Math.max(unit.status[status], turns);
  floaterAt(unit, status.toUpperCase(), '#ffd977', 15);
}

/**
 * Shove a unit step by step. Deep water / flooded tiles deal 6 and Soak instead
 * of entry; walls and bodies cause 3 collision damage and stop the shove.
 */
async function shove(unit, dx, dy, distance) {
  for (let i = 0; i < distance; i++) {
    const nx = unit.x + dx;
    const ny = unit.y + dy;
    const terrain = terrainAt(state, nx, ny);
    if (terrain.water || state.flooded.has(key(nx, ny))) {
      sfx.splash();
      const c = tileToScreen(nx, ny);
      burst(c.x, c.y - 6, '#7fdcff', 26, 85);
      floaterAt(unit, 'INTO THE FLOOD!', '#7fdcff', 17);
      damageUnit(unit, 6, { color: '#7fdcff' });
      applyStatus(unit, 'soak', 2);
      log(`${unit.name} is shoved into deep water (+6, Soaked).`);
      return;
    }
    if (!isStandable(state, nx, ny) || unitAt(state, nx, ny)) {
      floaterAt(unit, 'CRASH -3', '#ffb84c', 16);
      damageUnit(unit, 3);
      return;
    }
    await slideUnit(unit, [{ x: unit.x, y: unit.y }, { x: nx, y: ny }], 110);
  }
}

async function resolveAttack(attacker, defender, power = attacker.atk, opts = {}) {
  const fc = forecastAttack(attacker, defender, power, opts);
  if (attacker.range > 1 || opts.projectile) {
    sfx[attacker.kind === 'archer' ? 'arrow' : 'swing']();
    await projectile(attacker, defender.x, defender.y,
      attacker.side === 'hero' ? '#ffb84c' : '#a8e063');
  } else {
    sfx.swing();
    await lunge(attacker, defender.x, defender.y);
  }
  const roll = state.rng() * 100;
  if (roll > fc.hit) {
    floaterAt(defender, 'MISS', '#cfe8e2', 18);
    sfx.miss();
    log(`${attacker.name} misses ${defender.name} (${fc.hit}% to hit).`);
    return { hit: false };
  }
  const crit = state.rng() * 100 < fc.crit;
  const dmg = crit ? Math.round(fc.dmg * 1.6) : fc.dmg;
  if (crit) sfx.crit(); else sfx.hit();
  if (defender.boss) state.shake = Math.max(state.shake, 0.7);
  damageUnit(defender, dmg, { crit });
  log(`${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' (crit!)' : ''}.`);
  // Signature riders.
  if (defender.hp > 0) {
    if (attacker.kind === 'spitter') applyStatus(defender, 'soak', 2);
    if (attacker.kind === 'bellwraith' && state.rng() < 0.45) {
      applyStatus(defender, 'stun', 1);
      sfx.bell();
      log(`${defender.name} is Stunned by the toll!`);
    }
    if (attacker.kind === 'revenant') {
      const dx = Math.sign(defender.x - attacker.x);
      const dy = Math.sign(defender.y - attacker.y);
      if (dx || dy) await shove(defender, dx, dy, 1);
    }
    if (attacker.kind === 'archer') applyStatus(defender, 'burn', 2);
  }
  return { hit: true, crit, dmg };
}

// ------------------------------------------------------------ abilities
async function resolveAbility(caster, ability, tx, ty) {
  const targetUnit = unitAt(state, tx, ty);
  const pos = unitScreenPos(state, caster);
  log(`${caster.name} uses ${ability.name}!`);
  switch (ability.effect) {
    case 'shieldall': {
      sfx.shield();
      ringAt(caster, '#bfe9ff', 70);
      for (const u of state.units) {
        if (u.side === 'hero' && u.hp > 0 && manhattan(caster.x, caster.y, u.x, u.y) <= ability.aoe) {
          u.status.shield += ability.power;
          floaterAt(u, `+${ability.power} SHIELD`, '#bfe9ff', 15);
        }
      }
      break;
    }
    case 'heal': {
      sfx.heal();
      await projectile(caster, tx, ty, '#ffd977');
      if (targetUnit) {
        healUnit(targetUnit, ability.power);
        targetUnit.status.burn = 0;
        targetUnit.status.root = 0;
      }
      break;
    }
    case 'healall': {
      sfx.bell();
      ringAt(caster, '#7fe0a8', 110);
      for (const u of state.units) {
        if (u.side === 'hero' && u.hp > 0 && manhattan(caster.x, caster.y, u.x, u.y) <= ability.aoe) {
          healUnit(u, ability.power);
          u.status.shield += 4;
        }
      }
      break;
    }
    case 'aoestun': {
      sfx.toll();
      ringAt(caster, '#c9a6ff', 130);
      state.shake = Math.max(state.shake, 0.45);
      for (const e of livingEnemies(state)) {
        if (manhattan(caster.x, caster.y, e.x, e.y) <= ability.aoe) {
          damageUnit(e, ability.power + (lightAt(state, e.x, e.y) >= 2 ? 2 : 0));
          applyStatus(e, 'stun', 1);
        }
      }
      break;
    }
    case 'aoe': {
      sfx.flare();
      await projectile(caster, tx, ty, '#ffb84c');
      const c = tileToScreen(tx, ty);
      burst(c.x, c.y - 18, '#ffb84c', 34, 110);
      state.rings.push({ x: c.x, y: c.y - 6, color: '#ffb84c', maxR: 92, t: 0, life: 0.6 });
      for (const e of livingEnemies(state)) {
        if (manhattan(tx, ty, e.x, e.y) <= ability.aoe) {
          damageUnit(e, ability.power + (lightAt(state, e.x, e.y) >= 2 ? 2 : 0), { color: '#ffb84c' });
          if (ability.status) applyStatus(e, ability.status, 2);
        }
      }
      break;
    }
    case 'aoepush': {
      sfx.splash();
      await projectile(caster, tx, ty, '#4fd8e8');
      const c = tileToScreen(tx, ty);
      burst(c.x, c.y - 14, '#7fdcff', 36, 115);
      state.rings.push({ x: c.x, y: c.y - 6, color: '#4fd8e8', maxR: 96, t: 0, life: 0.6 });
      const victims = livingEnemies(state).filter((e) => manhattan(tx, ty, e.x, e.y) <= ability.aoe);
      for (const e of victims) {
        damageUnit(e, ability.power, { color: '#7fdcff' });
        if (e.hp > 0) {
          const dx = Math.sign(e.x - tx);
          const dy = Math.sign(e.y - ty);
          if (dx || dy) await shove(e, dx, dy, ability.push);
        }
      }
      break;
    }
    case 'push': {
      sfx.push();
      await lunge(caster, tx, ty);
      if (targetUnit) {
        damageUnit(targetUnit, ability.power);
        if (targetUnit.hp > 0) {
          const dx = Math.sign(targetUnit.x - caster.x);
          const dy = Math.sign(targetUnit.y - caster.y);
          await shove(targetUnit, dx, dy, ability.push);
        }
      }
      break;
    }
    case 'pull': {
      sfx.net();
      await projectile(caster, tx, ty, '#7fe0a8');
      if (targetUnit) {
        damageUnit(targetUnit, ability.power);
        if (targetUnit.hp > 0) {
          const dx = Math.sign(caster.x - targetUnit.x);
          const dy = Math.sign(caster.y - targetUnit.y);
          // Pull along the dominant axis so the victim ends beside the caster.
          if (Math.abs(caster.x - targetUnit.x) >= Math.abs(caster.y - targetUnit.y)) {
            await shove(targetUnit, dx, 0, ability.push);
          } else {
            await shove(targetUnit, 0, dy, ability.push);
          }
          if (ability.id === 'undertow') applyStatus(targetUnit, 'soak', 2);
        }
      }
      break;
    }
    case 'root': {
      sfx.net();
      await projectile(caster, tx, ty, '#7fe0a8');
      if (targetUnit) {
        damageUnit(targetUnit, ability.power);
        applyStatus(targetUnit, 'root', 1);
      }
      break;
    }
    case 'snipe': {
      sfx.arrow();
      await projectile(caster, tx, ty, '#ffd977');
      if (targetUnit) {
        const bonus = lightAt(state, targetUnit.x, targetUnit.y) >= 2 ? 2 : 0;
        damageUnit(targetUnit, ability.power + bonus, { color: '#ffd977' });
        applyStatus(targetUnit, 'burn', 2);
      }
      break;
    }
    default:
      break;
  }
  burst(pos.x, pos.y - 46, caster.color, 10, 50);
  refreshDerived();
}

// ------------------------------------------------------------ turn flow
function checkBattleEnd() {
  if (state.result) return true;
  const heroes = livingHeroes(state);
  const enemies = livingEnemies(state);
  if (!heroes.length) {
    endBattle(false, 'The last lantern gutters out. The court belongs to the river now.');
    return true;
  }
  if (state.objective === 'protect') {
    const lit = state.lanterns.filter((l) => l.hp > 0).length;
    if (lit < 2) {
      endBattle(false, 'Too many lanterns have gone dark. The wraiths own the night.');
      return true;
    }
  }
  if (state.objective === 'boss' && !enemies.some((e) => e.boss)) {
    endBattle(true, 'The hymn breaks. The river, robbed of its singer, slides back from the steps.');
    return true;
  }
  if ((state.objective === 'defeat' || state.objective === 'protect') && !enemies.length) {
    endBattle(true, 'Silence, and lamplight on wet stone. The shrine endures another night.');
    return true;
  }
  if (state.objective === 'survive' && state.round > state.surviveRounds) {
    endBattle(true, 'Dawn. The wraiths fold back into the flood like a closing book.');
    return true;
  }
  return false;
}

function endBattle(win, text) {
  state.result = win ? 'win' : 'lose';
  state.resultText = text;
  const heroesAlive = livingHeroes(state).length;
  state.resultStats = [
    `Rounds: ${state.round}   Wraiths dissolved: ${state.kills}   Keepers standing: ${heroesAlive}/6`,
  ];
  if (state.mode === 'endless') {
    state.resultStats.push(`Waves survived: ${state.wave}   Final score: ${state.score}`);
  }
  if (win) {
    sfx.victory();
    if (state.mode === 'campaign') {
      state.xp += 100;
      state.campaignProgress = Math.max(state.campaignProgress, state.missionIdx + 1);
      state.level = 1 + state.campaignProgress;
      const pool = UPGRADES.filter((u) => !state.upgradesOwned.includes(u.name));
      const shuffled = [...pool].sort(() => Math.random() - 0.5);
      state.pendingUpgrade = shuffled.slice(0, 3);
      state.resultStats.push('+100 XP — choose a squad blessing on the campaign map.');
    }
  } else {
    sfx.defeat();
  }
  log(win ? 'Victory — the light holds.' : 'Defeat — the tide takes the shrine.');
  refreshDerived();
}

async function heroMove(unit, node) {
  state.busy = true;
  sfx.move();
  unit.moved = true;
  await slideUnit(unit, node.path, 120);
  state.busy = false;
  refreshDerived();
  checkBattleEnd();
}

async function heroAttack(unit, target) {
  state.busy = true;
  unit.acted = true;
  state.targeting = null;
  await resolveAttack(unit, target);
  state.busy = false;
  refreshDerived();
  if (!checkBattleEnd()) autoSelectNext(unit);
}

async function heroAbility(unit, abilityIdx, tx, ty) {
  const ability = unit.abilities[abilityIdx];
  state.busy = true;
  unit.acted = true;
  unit.cd[abilityIdx] = ability.cd;
  state.targeting = null;
  await resolveAbility(unit, ability, tx, ty);
  state.busy = false;
  refreshDerived();
  if (!checkBattleEnd()) autoSelectNext(unit);
}

function autoSelectNext(justActed) {
  if (justActed.hp > 0 && !justActed.moved) return; // may still move after acting
  const next = livingHeroes(state).find((h) => !h.acted && h.status.stun <= 0);
  if (next) {
    state.selectedId = next.id;
    refreshDerived();
  }
}

async function endPlayerTurn() {
  if (state.phase !== 'player' || state.busy || state.result) return;
  state.busy = true;
  state.targeting = null;
  state.phase = 'enemy';
  banner('THE WRAITHS MOVE', 'Hold the light', 1.4);
  sfx.turn();
  refreshDerived();
  await wait(650);

  const order = livingEnemies(state).sort((a, b) => b.speed - a.speed || a.id - b.id);
  for (const enemy of order) {
    if (enemy.hp <= 0 || state.result) continue;
    state.activeEnemyId = enemy.id;
    const plan = planEnemyTurn(state, enemy);
    if (plan.action.reason === 'stunned') {
      floaterAt(enemy, 'STUNNED', '#ffd977', 16);
      await wait(380);
      continue;
    }
    if (plan.path) await slideUnit(enemy, plan.path, 115);
    const action = plan.action;
    if (action.type === 'attack' && action.target.hp > 0) {
      await resolveAttack(enemy, action.target);
      await wait(240);
    } else if (action.type === 'lantern' && action.lantern.hp > 0) {
      await lunge(enemy, action.lantern.x, action.lantern.y);
      action.lantern.hp -= enemy.atk;
      floaterAtTile(action.lantern.x, action.lantern.y, `-${enemy.atk}`, '#ffd977', 19);
      if (action.lantern.hp <= 0) {
        action.lantern.hp = 0;
        sfx.lanternOut();
        banner('A LANTERN GOES DARK', 'The court dims', 1.6);
        log('A lantern post is eaten! The light shrinks.');
      } else {
        sfx.hit();
      }
      refreshDerived();
      await wait(260);
    } else if (action.type === 'summon') {
      enemy.cd[0] = enemy.boss ? 3 : 3;
      sfx.bell();
      ringAt(enemy, '#c9a6ff', 80);
      for (let i = 0; i < (action.count || 1); i++) {
        const spot = nearestFreeTile(state, enemy.x, enemy.y, 2);
        if (spot) {
          const thrall = makeEnemy(action.kind || 'thrall', spot.x, spot.y);
          state.units.push(thrall);
          floaterAt(thrall, 'RISES!', '#c9a6ff', 16);
          const p = unitScreenPos(state, thrall);
          burst(p.x, p.y - 30, '#c9a6ff', 20, 70);
        }
      }
      log(`${enemy.name} raises the drowned!`);
      refreshDerived();
      await wait(420);
    } else if (action.type === 'shieldAlly') {
      enemy.cd[1] = 2;
      sfx.shield();
      await projectile(enemy, action.target.x, action.target.y, '#c9a6ff');
      action.target.status.shield += action.power;
      floaterAt(action.target, `+${action.power} SHIELD`, '#bfe9ff', 15);
      await wait(200);
    } else if (action.type === 'blast') {
      sfx.toll();
      banner('FLOOD HYMN', 'The Cantor sings the river higher', 1.5);
      await projectile(enemy, action.tx, action.ty, '#ffd977');
      const c = tileToScreen(action.tx, action.ty);
      burst(c.x, c.y - 16, '#7fdcff', 40, 120);
      state.rings.push({ x: c.x, y: c.y - 6, color: '#ffd977', maxR: 110, t: 0, life: 0.7 });
      state.shake = Math.max(state.shake, 0.8);
      for (const hero of livingHeroes(state)) {
        if (manhattan(action.tx, action.ty, hero.x, hero.y) <= 1) {
          damageUnit(hero, action.power, { color: '#7fdcff' });
          applyStatus(hero, 'soak', 2);
        }
      }
      await wait(380);
    }
    refreshDerived();
    if (checkBattleEnd()) break;
  }
  state.activeEnemyId = null;
  // Enemy stun/root expire after their phase.
  for (const e of livingEnemies(state)) {
    if (e.status.stun > 0) e.status.stun--;
    if (e.status.root > 0) e.status.root--;
    e.cd = e.cd.map((c) => Math.max(0, c - 1));
  }
  state.busy = false;
  if (!state.result) await startNextRound();
}

async function startNextRound() {
  state.round++;
  state.tideLevel++;
  if (state.mode === 'endless') state.score += 25;
  banner(`ROUND ${state.round}`, 'The tide rises…', 1.7);
  sfx.tide();
  await wait(520);

  // Flood the telegraphed tiles.
  const flooding = tilesFloodingBy(state, state.tideLevel)
    .filter((t) => !state.flooded.has(key(t.x, t.y)));
  for (const t of flooding) {
    state.flooded.add(key(t.x, t.y));
    const c = tileToScreen(t.x, t.y);
    burst(c.x, c.y - 4, '#7fdcff', 12, 60);
  }
  if (flooding.length) {
    sfx.splash();
    log(`The tide floods ${flooding.length} more tiles!`);
  }
  // Units caught by the flood are hurt and washed to dry ground.
  for (const unit of state.units) {
    if (unit.hp <= 0) continue;
    if (state.flooded.has(key(unit.x, unit.y))) {
      floaterAt(unit, 'FLOODED -4', '#7fdcff', 17);
      damageUnit(unit, 4, { color: '#7fdcff' });
      applyStatus(unit, 'soak', 2);
      const dry = nearestFreeTile(state, unit.x, unit.y, 3);
      if (dry && unit.hp > 0) {
        await slideUnit(unit, [{ x: unit.x, y: unit.y }, dry], 160);
      }
    }
  }
  updateFloodTelegraph();

  // Status ticks: burning hurts; soak/burn durations decay.
  for (const unit of state.units) {
    if (unit.hp <= 0) continue;
    if (unit.status.burn > 0) {
      floaterAt(unit, 'BURN -3', '#ff9a5c', 16);
      damageUnit(unit, 3, { color: '#ff9a5c' });
      unit.status.burn--;
    }
    if (unit.status.soak > 0) unit.status.soak--;
  }

  // Reinforcements / endless waves.
  if (state.reinforcements && state.round <= state.surviveRounds && livingEnemies(state).length < 7) {
    const spots = [[10, 2], [10, 5], [0, 3], [9, 0]];
    for (const [x, y] of spots.slice(0, 2)) {
      if (isStandable(state, x, y) && !unitAt(state, x, y)) {
        const kind = ENEMY_POOL[Math.floor(Math.random() * ENEMY_POOL.length)];
        const e = makeEnemy(kind, x, y);
        state.units.push(e);
        floaterAt(e, 'RISES!', '#c9a6ff', 16);
      }
    }
    log('More wraiths climb the steps!');
  }
  if (state.mode === 'endless' && !livingEnemies(state).length) {
    state.wave++;
    state.score += 200;
    banner(`WAVE ${state.wave}`, 'They keep coming', 1.8);
    sfx.bell();
    const rng = seededRng(state.wave * 7919 + 13);
    const spawns = randomEnemySpawns(rng, 4 + state.wave, state.map);
    for (const [kind, x, y] of spawns) {
      if (!unitAt(state, x, y)) state.units.push(makeEnemy(kind, x, y, 1 + state.wave * 0.06));
    }
    for (const hero of livingHeroes(state)) healUnit(hero, 4);
    log(`Wave ${state.wave} rises. Keepers recover 4 HP.`);
  }

  // Fresh player phase.
  state.phase = 'player';
  for (const hero of livingHeroes(state)) {
    hero.moved = hero.status.stun > 0;
    hero.acted = hero.status.stun > 0;
    hero.cd = hero.cd.map((c) => Math.max(0, c - 1));
    if (hero.status.stun > 0) {
      floaterAt(hero, 'STUNNED', '#ffd977', 16);
      hero.status.stun--;
    }
    if (hero.status.root > 0) {
      hero.moved = true;
      floaterAt(hero, 'ROOTED', '#7fe0a8', 15);
      hero.status.root--;
    }
  }
  const first = livingHeroes(state).find((h) => !h.acted) || livingHeroes(state)[0];
  if (first) state.selectedId = first.id;
  sfx.turn();
  refreshDerived();
  checkBattleEnd();
}

// ------------------------------------------------------------ input
function selectHero(unit) {
  if (!unit || unit.side !== 'hero' || unit.hp <= 0) return;
  state.selectedId = unit.id;
  state.targeting = null;
  state.cursor = { x: unit.x, y: unit.y };
  sfx.select();
  refreshDerived();
}

function cycleHero() {
  const heroes = livingHeroes(state);
  if (!heroes.length) return;
  const idx = heroes.findIndex((h) => h.id === state.selectedId);
  for (let step = 1; step <= heroes.length; step++) {
    const candidate = heroes[(idx + step) % heroes.length];
    if (!candidate.acted || step === heroes.length) {
      selectHero(candidate);
      return;
    }
  }
}

function beginTargeting(action) {
  const u = selected();
  if (!u || u.acted || state.phase !== 'player' || state.busy) { sfx.denied(); return; }
  if (action === 'attack') {
    state.targeting = state.targeting === 'attack' ? null : 'attack';
  } else {
    const idx = Number(action);
    if (u.cd[idx] > 0) { sfx.denied(); log(`${u.abilities[idx].name} is on cooldown (${u.cd[idx]}).`); return; }
    const ab = u.abilities[idx];
    if (ab.target === 'self') {
      heroAbility(u, idx, u.x, u.y);
      return;
    }
    state.targeting = state.targeting === idx ? null : idx;
  }
  sfx.select();
  refreshDerived();
  updateForecast();
}

function abilityTargetValid(caster, ability, tx, ty) {
  if (manhattan(caster.x, caster.y, tx, ty) > ability.range) return false;
  const target = unitAt(state, tx, ty);
  if (ability.target === 'enemy') return !!target && target.side === 'enemy';
  if (ability.target === 'ally') return !!target && target.side === 'hero';
  if (ability.target === 'tile') return true;
  return false;
}

async function handleTileClick(tx, ty) {
  if (state.screen !== 'battle' || state.busy || state.result || state.showIntro) return;
  if (state.phase !== 'player') return;
  const u = selected();
  const clicked = unitAt(state, tx, ty);

  if (typeof state.targeting === 'number' && u) {
    const ab = u.abilities[state.targeting];
    if (abilityTargetValid(u, ab, tx, ty)) {
      await heroAbility(u, state.targeting, tx, ty);
    } else {
      sfx.denied();
      log(`${ab.name}: invalid target.`);
    }
    return;
  }
  if (clicked && clicked.side === 'hero') {
    selectHero(clicked);
    return;
  }
  if (clicked && clicked.side === 'enemy' && u && !u.acted && u.status.stun <= 0) {
    if (inAttackRange(state, u, tx, ty)) {
      await heroAttack(u, clicked);
    } else {
      sfx.denied();
      log(`${clicked.name} is out of ${u.name}'s range (${effectiveRange(state, u)}). Move closer or pick another target.`);
      state.hoverUnit = clicked;
    }
    return;
  }
  if (u && !u.moved && u.status.stun <= 0 && state.moveTiles) {
    const node = state.moveTiles.get(key(tx, ty));
    if (node && node.cost > 0) {
      await heroMove(u, node);
      return;
    }
  }
  if (clicked) state.hoverUnit = clicked;
}

function updateForecast() {
  state.forecast = null;
  if (state.screen !== 'battle' || !state.hover) return;
  const u = selected();
  const target = unitAt(state, state.hover.x, state.hover.y);
  const pos = tileToScreen(state.hover.x, state.hover.y);
  if (u && target && target.side === 'enemy' && state.phase === 'player') {
    if (typeof state.targeting === 'number') {
      const ab = u.abilities[state.targeting];
      if (abilityTargetValid(u, ab, target.x, target.y)) {
        state.forecast = {
          x: pos.x, y: pos.y,
          title: `${ab.name} → ${target.name}`,
          lines: [
            ['Effect', ab.desc.split('.')[0]],
            ['Target HP', `${Math.ceil(target.hp)}/${target.maxHp}`],
            ['In lantern light', lightAt(state, target.x, target.y) >= 2 ? 'YES (+2 dmg)' : 'no'],
          ],
        };
        return;
      }
    }
    if (!u.acted && inAttackRange(state, u, target.x, target.y)) {
      const fc = forecastAttack(u, target);
      state.forecast = {
        x: pos.x, y: pos.y,
        title: `${u.name} → ${target.name}`,
        lines: [
          ['Hit chance', `${fc.hit}%`],
          ['Damage', `${fc.dmg}  (crit ${Math.round(fc.dmg * 1.6)}, ${fc.crit}%)`],
          ['Target HP after', `${Math.max(0, Math.ceil(target.hp - fc.dmg))}/${target.maxHp}`],
          ...fc.notes.slice(0, 2).map((n) => ['Note', n]),
        ],
      };
      return;
    }
    const intent = state.intents.find((it) => it.enemyId === target.id);
    state.forecast = {
      x: pos.x, y: pos.y,
      title: target.name,
      lines: [
        ['HP', `${Math.ceil(target.hp)}/${target.maxHp}`],
        ['Intent', intent ? intent.label : '—'],
        ['In lantern light', lightAt(state, target.x, target.y) >= 2 ? 'YES — vulnerable' : 'no'],
      ],
    };
    return;
  }
  // Terrain readout for empty tiles.
  const t = terrainAt(state, state.hover.x, state.hover.y);
  const bits = [];
  if (t.elev > 0) bits.push(`elevation +${t.elev} (ranged +1 range)`);
  if (t.cover) bits.push(`cover -${t.cover}% vs ranged`);
  if (t.water) bits.push('impassable — push wraiths in!');
  if (t.low) bits.push(state.floodNext.has(key(state.hover.x, state.hover.y)) ? 'FLOODS NEXT ROUND' : 'low court — floods as tide rises');
  if (state.flooded.has(key(state.hover.x, state.hover.y))) bits.push('flooded');
  if (lightAt(state, state.hover.x, state.hover.y) >= 2) bits.push('bright lantern light');
  if (bits.length) {
    state.forecast = {
      x: pos.x, y: pos.y, title: t.name,
      lines: bits.slice(0, 3).map((b) => ['•', b]),
    };
  }
}

function handleButton(id) {
  unlockAudio();
  if (id === 'ui:help') { state.showHelp = true; return; }
  if (id === 'ui:closehelp') { state.showHelp = false; return; }
  if (id === 'ui:mute') { toggleMute(); return; }
  if (id === 'ui:pause') { state.paused = !state.paused; return; }
  if (id === 'ui:menu') {
    state.screen = 'menu';
    state.result = null;
    state.paused = false;
    state.showHelp = false;
    return;
  }
  if (id === 'mode:campaign') { state.screen = 'campaign'; sfx.select(); return; }
  if (id === 'mode:daily') { startDaily(); return; }
  if (id === 'mode:skirmish') { state.screen = 'skirmish'; sfx.select(); return; }
  if (id === 'mode:endless') { startEndless(); return; }
  if (id.startsWith('mission:')) { startMission(Number(id.split(':')[1])); return; }
  if (id.startsWith('upgrade:')) {
    applyUpgrade(id.split(':')[1]);
    return;
  }
  if (id === 'skirmish:size') { state.skirmish.size = (state.skirmish.size + 1) % 3; sfx.select(); return; }
  if (id === 'skirmish:difficulty') { state.skirmish.difficulty = (state.skirmish.difficulty + 1) % 3; sfx.select(); return; }
  if (id === 'skirmish:tide') { state.skirmish.tide = (state.skirmish.tide + 1) % 3; sfx.select(); return; }
  if (id === 'skirmish:start') { startSkirmish(); return; }
  if (id === 'intro:begin') { state.showIntro = false; banner(state.missionName, state.objectiveText, 2); return; }
  if (id === 'end:continue') { state.screen = 'campaign'; state.result = null; return; }
  if (id === 'end:retry') {
    state.result = null;
    if (state.mode === 'campaign') startMission(state.missionIdx);
    else if (state.mode === 'daily') startDaily();
    else if (state.mode === 'skirmish') startSkirmish();
    else startEndless();
    return;
  }
  if (id.startsWith('hero:')) {
    const unit = state.units.find((u) => u.id === Number(id.split(':')[1]));
    selectHero(unit);
    return;
  }
  if (id === 'act:attack') { beginTargeting('attack'); return; }
  if (id.startsWith('act:ability:')) { beginTargeting(id.split(':')[2]); return; }
  if (id === 'act:wait') {
    const u = selected();
    if (u && state.phase === 'player' && !state.busy) {
      u.acted = true;
      u.moved = true;
      state.targeting = null;
      log(`${u.name} waits, lantern high.`);
      refreshDerived();
      autoSelectNext(u);
    }
    return;
  }
  if (id === 'act:endturn') { endPlayerTurn(); }
}

function applyUpgrade(id) {
  const up = UPGRADES.find((u) => u.id === id);
  if (!up) return;
  if (id === 'vigor') state.mods.hp += 4;
  if (id === 'swift') state.mods.move += 1;
  if (id === 'bright') state.mods.light += 1;
  if (id === 'keen') state.mods.hit += 10;
  if (id === 'heavy') state.mods.atk += 1;
  if (id === 'ward') state.mods.shieldStart += 6;
  state.upgradesOwned.push(up.name);
  state.pendingUpgrade = null;
  sfx.heal();
  log(`Blessing chosen: ${up.name}.`);
}

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (W / rect.width),
    y: (event.clientY - rect.top) * (H / rect.height),
  };
}

canvas.addEventListener('mousemove', (event) => {
  const p = canvasPos(event);
  state.mouse = p;
  if (state.screen === 'battle') {
    state.hover = screenToTile(p.x, p.y);
    state.hoverUnit = state.hover ? unitAt(state, state.hover.x, state.hover.y) : null;
    if (state.hover) state.cursor = { ...state.hover };
    refreshHighlights();
    updateForecast();
  }
});

canvas.addEventListener('click', (event) => {
  unlockAudio();
  const p = canvasPos(event);
  state.mouse = p;
  const hit = [...state.buttons].reverse()
    .find((b) => !b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (hit) { handleButton(hit.id); return; }
  if (state.showHelp || state.paused) return;
  const tile = screenToTile(p.x, p.y);
  if (tile) handleTileClick(tile.x, tile.y);
});

window.addEventListener('keydown', (event) => {
  unlockAudio();
  const k = event.key.toLowerCase();
  if (k === 'h') { state.showHelp = !state.showHelp; return; }
  if (k === 'm') { toggleMute(); return; }
  if (k === 'p' && state.screen === 'battle') { state.paused = !state.paused; return; }
  if (state.showHelp) { if (k === 'escape') state.showHelp = false; return; }
  if (state.screen !== 'battle' || state.paused) return;
  if (k === 'escape') {
    if (state.showIntro) state.showIntro = false;
    state.targeting = null;
    refreshDerived();
    return;
  }
  if (state.showIntro) { if (k === ' ' || k === 'enter') handleButton('intro:begin'); return; }
  if (k === 'tab') { event.preventDefault(); cycleHero(); return; }
  if (k === ' ') { event.preventDefault(); endPlayerTurn(); return; }
  if (k === '1') { beginTargeting('attack'); return; }
  if (k === '2') { beginTargeting('0'); return; }
  if (k === '3') { beginTargeting('1'); return; }
  if (k === '4') { handleButton('act:wait'); return; }
  const moves = {
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
  };
  if (moves[k]) {
    event.preventDefault();
    const [dx, dy] = moves[k];
    state.cursor = {
      x: Math.max(0, Math.min(10, state.cursor.x + dx)),
      y: Math.max(0, Math.min(7, state.cursor.y + dy)),
    };
    state.hover = { ...state.cursor };
    state.hoverUnit = unitAt(state, state.cursor.x, state.cursor.y);
    refreshHighlights();
    updateForecast();
    return;
  }
  if (k === 'enter') handleTileClick(state.cursor.x, state.cursor.y);
});

// ------------------------------------------------------------ main loop
function update(dt) {
  if (state.frozen || state.paused) return;
  state.time += dt;
  state.shake = Math.max(0, state.shake - dt * 2.2);
  for (const u of state.units) {
    if (u.flash > 0) u.flash -= dt;
    if (u.deathT !== undefined) u.deathT += dt;
  }
  for (const f of state.floaters) f.t += dt;
  state.floaters = state.floaters.filter((f) => f.t < f.life);
  for (const p of state.particles) {
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 190 * dt;
  }
  state.particles = state.particles.filter((p) => p.t < p.life);
  for (const r of state.rings) r.t += dt;
  state.rings = state.rings.filter((r) => r.t < r.life);
  if (state.banner) state.banner.t += dt;
}

function draw() {
  const time = state.frozen ? 2.35 : state.time;
  ctx.clearRect(0, 0, W, H);
  if (state.screen === 'menu') {
    drawMenu(ctx, state, time);
  } else if (state.screen === 'campaign') {
    drawCampaign(ctx, state, time);
  } else if (state.screen === 'skirmish') {
    drawSkirmishSetup(ctx, state, time);
  } else {
    drawBattle(ctx, state, time);
    drawBattleHUD(ctx, state, time);
    if (state.showIntro) drawIntro(ctx, state);
    if (state.result) drawEndOverlay(ctx, state, time);
    if (state.paused) drawPause(ctx, state);
  }
  if (state.showHelp) drawHelp(ctx, state, time);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------ boot
if (shotName) {
  applyShot(shotName, {
    state, startMission, setupBattle, selectHero, refreshDerived,
    updateForecast, floaterAt, floaterAtTile, damageUnit, applyStatus,
    banner, log, beginTargeting,
  });
} else {
  // A living battlefield behind the menu would be lovely, but the menu has its
  // own animated shrine; start clean.
  state.screen = 'menu';
}
requestAnimationFrame(frame);
