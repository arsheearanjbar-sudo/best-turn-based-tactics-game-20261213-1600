// render.js — all canvas painting of the battle scene for LANTERNFALL: the night
// shrine backdrop, isometric terrain with elevation faces, lantern-light pools,
// movement/attack/AoE highlights, intent arrows, hand-drawn unit figures (hooded
// heroes and wraith shapes, no emoji, no images), projectiles, particles, floating
// damage numbers and screen shake. UI panels live in ui.js.

import { W, H, COLS, ROWS, PALETTE, STATUS_INFO } from './data.js';
import { tileToScreen, diamondPoints, terrainAt, key, TILE_W, TILE_H } from './board.js';

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function diamondPath(ctx, x, y, shrink = 0) {
  const pts = diamondPoints(x, y, shrink);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  return pts;
}

// Deterministic pseudo-random from tile coords, so decoration never flickers.
function tileRand(x, y, salt = 0) {
  let n = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  n = (n ^ (n >> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

export function drawBackdrop(ctx, time, opts = {}) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#071e33');
  g.addColorStop(0.45, '#0a3448');
  g.addColorStop(0.78, '#0d4a5c');
  g.addColorStop(1, '#06222e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Stars.
  ctx.save();
  for (let i = 0; i < 90; i++) {
    const sx = tileRand(i, 7, 1) * W;
    const sy = tileRand(i, 13, 2) * 190;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i * 1.7));
    ctx.globalAlpha = 0.5 * tw;
    ctx.fillStyle = '#dff4ff';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.restore();

  // The moon and its halo, top right.
  const mx = 1150;
  const my = 62;
  const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 120);
  halo.addColorStop(0, 'rgba(255,240,200,0.5)');
  halo.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - 130, my - 130, 260, 260);
  ctx.fillStyle = '#fdf3d0';
  ctx.beginPath(); ctx.arc(mx, my, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(210,190,140,0.5)';
  ctx.beginPath(); ctx.arc(mx - 8, my - 5, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + 9, my + 8, 4, 0, Math.PI * 2); ctx.fill();

  // Distant shrine silhouette: tiered roofs and a bell tower on the horizon.
  ctx.fillStyle = 'rgba(4,24,36,0.85)';
  const roof = (cx, baseY, w, h) => {
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, baseY);
    ctx.quadraticCurveTo(cx - w / 4, baseY - h * 0.7, cx, baseY - h);
    ctx.quadraticCurveTo(cx + w / 4, baseY - h * 0.7, cx + w / 2, baseY);
    ctx.quadraticCurveTo(cx, baseY - h * 0.32, cx - w / 2, baseY);
    ctx.fill();
  };
  roof(640, 150, 560, 74);
  roof(640, 112, 400, 60);
  roof(640, 78, 240, 48);
  ctx.fillRect(632, 8, 16, 34); // bell tower
  roof(640, 16, 74, 22);
  roof(210, 168, 300, 52);
  roof(1070, 168, 300, 52);
  // Lit windows in the silhouette.
  ctx.fillStyle = 'rgba(255,196,86,0.85)';
  for (let i = 0; i < 26; i++) {
    const wx = 400 + tileRand(i, 31, 3) * 480;
    const wy = 96 + tileRand(i, 37, 4) * 52;
    const flick = 0.6 + 0.4 * Math.sin(time * 3 + i * 2.3);
    ctx.globalAlpha = flick;
    ctx.fillRect(wx, wy, 5, 7);
  }
  ctx.globalAlpha = 1;

  // Flood water at the bottom with moving glints.
  const wg = ctx.createLinearGradient(0, 392, 0, H);
  wg.addColorStop(0, 'rgba(27,127,158,0.0)');
  wg.addColorStop(1, 'rgba(14,84,110,0.85)');
  ctx.fillStyle = wg;
  ctx.fillRect(0, 392, W, H - 392);
  ctx.strokeStyle = 'rgba(160,230,240,0.35)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 34; i++) {
    const wy = 402 + tileRand(i, 41, 5) * 66;
    const wx = ((tileRand(i, 43, 6) * W + time * (10 + (i % 5) * 4)) % (W + 80)) - 40;
    const len = 14 + tileRand(i, 47, 7) * 30;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + len / 2, wy - 2.4, wx + len, wy);
    ctx.stroke();
  }
  if (opts.vignette !== false) {
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.62);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,6,12,0.55)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
}

// ------------------------------------------------------------ terrain
const TILE_COLORS = {
  '.': ['#2e6b74', '#255a63'],
  s: ['#4a8a8f', '#3a7378'],
  S: ['#d9a84e', '#b98a38'],
  r: ['#2c7a5e', '#22634c'],
  L: ['#2e6b74', '#255a63'],
  '~': ['#146b8a', '#0f5873'],
  ',': ['#3d7d84', '#326a70'],
};

function drawTile(ctx, state, x, y, time) {
  const code = state.map[y][x];
  const t = terrainAt(state, x, y);
  const c = tileToScreen(x, y);
  const lift = t.elev > 0 ? t.elev * 9 : 0;
  const flooded = state.flooded.has(key(x, y));
  const checker = (x + y) % 2 === 0;

  // Elevation side faces first (south-west and south-east skirts).
  if (lift > 0) {
    const pts = diamondPoints(x, y, 1);
    ctx.fillStyle = code === 'S' ? '#7a5a24' : '#173f47';
    ctx.beginPath();
    ctx.moveTo(pts[3][0], pts[3][1] - lift);
    ctx.lineTo(pts[2][0], pts[2][1] - lift);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.lineTo(pts[3][0], pts[3][1]);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = code === 'S' ? '#93702e' : '#1d4c55';
    ctx.beginPath();
    ctx.moveTo(pts[2][0], pts[2][1] - lift);
    ctx.lineTo(pts[1][0], pts[1][1] - lift);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.closePath(); ctx.fill();
  }

  ctx.save();
  ctx.translate(0, -lift);
  diamondPath(ctx, x, y, 1);
  const [a, b] = TILE_COLORS[code] || TILE_COLORS['.'];
  ctx.fillStyle = flooded ? '#1b7f9e' : (checker ? a : b);
  ctx.fill();
  ctx.strokeStyle = 'rgba(6,30,40,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Inner sheen / stone joints.
  diamondPath(ctx, x, y, 7);
  ctx.strokeStyle = flooded ? 'rgba(190,240,250,0.35)' : 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (code === '~' || flooded) {
    // Animated water glints.
    ctx.strokeStyle = 'rgba(190,240,250,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 2; i++) {
      const ph = time * 1.6 + tileRand(x, y, i) * 6.28;
      const gx = c.x - 14 + tileRand(x, y, i + 9) * 28 + Math.sin(ph) * 3;
      const gy = c.y - 5 + i * 9;
      ctx.beginPath();
      ctx.moveTo(gx - 8, gy);
      ctx.quadraticCurveTo(gx, gy - 2.6, gx + 8, gy);
      ctx.stroke();
    }
  }
  if (code === 'r' && !flooded) {
    // Reed clumps swaying.
    for (let i = 0; i < 7; i++) {
      const rx = c.x - 22 + tileRand(x, y, i + 20) * 44;
      const ry = c.y + 6 - tileRand(x, y, i + 30) * 10;
      const sway = Math.sin(time * 1.8 + rx * 0.05) * 2.4;
      const hgt = 15 + tileRand(x, y, i + 40) * 13;
      ctx.strokeStyle = i % 2 ? '#3fae72' : '#2c8a58';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + sway * 0.4, ry - hgt * 0.6, rx + sway, ry - hgt);
      ctx.stroke();
      ctx.fillStyle = '#8a6b3a';
      ctx.beginPath();
      ctx.ellipse(rx + sway, ry - hgt - 2, 2.2, 4.4, sway * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if ((code === '.' || code === 's') && tileRand(x, y, 55) > 0.72 && !flooded) {
    // Carved shrine glyph dot pattern on some stones.
    ctx.fillStyle = 'rgba(255,224,150,0.35)';
    ctx.beginPath(); ctx.arc(c.x, c.y, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(c.x - 9, c.y + 3, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(c.x + 9, c.y + 3, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Tide telegraph: this tile floods at the next round.
  if (state.floodNext.has(key(x, y)) && !flooded) {
    ctx.save();
    diamondPath(ctx, x, y, 3);
    ctx.fillStyle = `rgba(64,190,230,${0.30 + 0.16 * Math.sin(time * 4)})`;
    ctx.fill();
    ctx.strokeStyle = '#7fdcff';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Wave glyph.
    ctx.strokeStyle = '#eafaff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(c.x - 11, c.y + 1);
    ctx.quadraticCurveTo(c.x - 5, c.y - 6, c.x, c.y + 1);
    ctx.quadraticCurveTo(c.x + 5, c.y + 8, c.x + 11, c.y + 1);
    ctx.stroke();
    ctx.restore();
  }
}

function drawLightPools(ctx, state, time) {
  for (const [k, strength] of state.light) {
    const [x, y] = k.split(',').map(Number);
    if (state.map[y][x] === '~') continue;
    const c = tileToScreen(x, y);
    const lift = Math.max(0, terrainAt(state, x, y).elev) * 9;
    const flicker = 0.92 + 0.08 * Math.sin(time * 7 + x * 1.3 + y * 2.1);
    const alpha = (strength >= 2 ? 0.34 : 0.18) * flicker;
    ctx.save();
    ctx.translate(0, -lift);
    diamondPath(ctx, x, y, 0);
    const g = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, TILE_W * 0.62);
    g.addColorStop(0, `rgba(255,205,92,${alpha + 0.16})`);
    g.addColorStop(1, `rgba(255,180,60,${alpha * 0.25})`);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }
}

function drawHighlights(ctx, state, time) {
  const pulse = 0.72 + 0.28 * Math.sin(time * 5);
  const paint = (tiles, fill, stroke, shrink = 3) => {
    for (const t of tiles) {
      const lift = Math.max(0, terrainAt(state, t.x, t.y).elev) * 9;
      ctx.save();
      ctx.translate(0, -lift);
      diamondPath(ctx, t.x, t.y, shrink);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.restore();
    }
  };
  if (state.moveTiles) {
    paint([...state.moveTiles.values()].filter((n) => n.cost > 0),
      `rgba(110,230,190,${0.20 * pulse + 0.10})`, 'rgba(140,255,210,0.65)');
  }
  if (state.attackTiles && state.attackTiles.length) {
    paint(state.attackTiles, `rgba(255,80,80,${0.20 * pulse + 0.08})`, 'rgba(255,110,110,0.8)');
  }
  if (state.abilityTiles && state.abilityTiles.length) {
    paint(state.abilityTiles, `rgba(255,196,86,${0.22 * pulse + 0.08})`, 'rgba(255,214,120,0.9)');
  }
  if (state.aoePreview && state.aoePreview.length) {
    paint(state.aoePreview, 'rgba(255,120,40,0.55)', '#ffd977', 1);
  }
  // Path preview dots.
  if (state.pathPreview && state.pathPreview.length > 1) {
    ctx.fillStyle = '#eafff4';
    for (const p of state.pathPreview.slice(1)) {
      const c = tileToScreen(p.x, p.y);
      const lift = Math.max(0, terrainAt(state, p.x, p.y).elev) * 9;
      ctx.beginPath();
      ctx.arc(c.x, c.y - lift, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,90,70,0.8)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
  // Keyboard cursor.
  if (state.cursor && state.phase === 'player') {
    const lift = Math.max(0, terrainAt(state, state.cursor.x, state.cursor.y).elev) * 9;
    ctx.save();
    ctx.translate(0, -lift);
    diamondPath(ctx, state.cursor.x, state.cursor.y, 0);
    ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.35 * Math.sin(time * 6)})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }
  // Hover tile.
  if (state.hover) {
    const lift = Math.max(0, terrainAt(state, state.hover.x, state.hover.y).elev) * 9;
    ctx.save();
    ctx.translate(0, -lift);
    diamondPath(ctx, state.hover.x, state.hover.y, 0);
    ctx.strokeStyle = 'rgba(255,240,200,0.95)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
  }
}

function drawIntentArrows(ctx, state, time) {
  if (state.phase !== 'player') return;
  for (const intent of state.intents || []) {
    const enemy = state.units.find((u) => u.id === intent.enemyId);
    if (!enemy || enemy.hp <= 0) continue;
    const from = unitScreenPos(state, enemy);
    const tc = tileToScreen(intent.tx, intent.ty);
    const tLift = Math.max(0, terrainAt(state, intent.tx, intent.ty).elev) * 9;
    const to = { x: tc.x, y: tc.y - tLift - 14 };
    const start = { x: from.x, y: from.y - 46 };
    const midX = (start.x + to.x) / 2;
    const midY = Math.min(start.y, to.y) - 34 - Math.abs(to.x - start.x) * 0.08;
    ctx.save();
    ctx.strokeStyle = intent.kind === 'stunned' ? 'rgba(180,190,200,0.7)' : 'rgba(255,70,70,0.92)';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 4.2;
    ctx.setLineDash([8, 5]);
    ctx.lineDashOffset = -time * 26;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo(midX, midY, to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Arrow head along the curve's end tangent.
    const ang = Math.atan2(to.y - midY, to.x - midX);
    ctx.beginPath();
    ctx.moveTo(to.x + Math.cos(ang) * 4, to.y + Math.sin(ang) * 4);
    ctx.lineTo(to.x + Math.cos(ang + 2.55) * 13, to.y + Math.sin(ang + 2.55) * 13);
    ctx.lineTo(to.x + Math.cos(ang - 2.55) * 13, to.y + Math.sin(ang - 2.55) * 13);
    ctx.closePath();
    ctx.fill();
    // Damage badge at the target.
    const label = intent.kind === 'stunned' ? 'STUN' : String(intent.dmg || '!');
    ctx.font = 'bold 13px Georgia, serif';
    const w = Math.max(24, ctx.measureText(label).width + 12);
    roundRect(ctx, to.x - w / 2, to.y - 30, w, 19, 9);
    ctx.fillStyle = intent.kind === 'stunned' ? 'rgba(70,80,90,0.95)' : 'rgba(150,24,24,0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,220,0.8)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, to.x, to.y - 20);
    ctx.restore();
  }
}

// ------------------------------------------------------------ figures
/** Screen position of a unit's feet, honouring slide/lunge animation offsets. */
export function unitScreenPos(state, unit) {
  const gx = unit.animX !== undefined ? unit.animX : unit.x;
  const gy = unit.animY !== undefined ? unit.animY : unit.y;
  const c = tileToScreen(gx, gy);
  const lift = Math.max(0, terrainAt(state, Math.round(gx), Math.round(gy)).elev) * 9;
  return { x: c.x + (unit.lungeX || 0), y: c.y - lift + (unit.lungeY || 0) };
}

function drawWeapon(ctx, weapon, color, accent, flip, time, scale) {
  ctx.save();
  ctx.scale(flip * scale, scale);
  ctx.lineCap = 'round';
  if (weapon === 'shield') {
    ctx.fillStyle = '#8a5a1d';
    ctx.beginPath();
    ctx.moveTo(10, -34); ctx.lineTo(24, -30); ctx.lineTo(23, -8);
    ctx.quadraticCurveTo(17, 0, 11, -4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(17, -20, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-12, -26); ctx.lineTo(-22, -42); ctx.stroke();
  } else if (weapon === 'lantern') {
    ctx.strokeStyle = '#5c3d12'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, -30); ctx.lineTo(20, -38); ctx.stroke();
    const sway = Math.sin(time * 2.4) * 2;
    const lx = 21 + sway;
    const glow = ctx.createRadialGradient(lx, -28, 1, lx, -28, 30);
    glow.addColorStop(0, 'rgba(255,220,130,0.95)');
    glow.addColorStop(1, 'rgba(255,190,70,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lx, -28, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2a10';
    roundRect(ctx, lx - 6, -37, 12, 17, 3); ctx.fill();
    ctx.fillStyle = '#ffd977';
    roundRect(ctx, lx - 4, -34, 8, 11, 2); ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath(); ctx.arc(lx, -28, 2.6, 0, Math.PI * 2); ctx.fill();
  } else if (weapon === 'staff') {
    ctx.strokeStyle = '#2a5c66'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(17, -52); ctx.stroke();
    const glow = ctx.createRadialGradient(17, -56, 1, 17, -56, 17);
    glow.addColorStop(0, 'rgba(140,240,255,0.95)');
    glow.addColorStop(1, 'rgba(80,200,230,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(17, -56, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bff4ff';
    ctx.beginPath();
    ctx.moveTo(17, -64); ctx.quadraticCurveTo(23, -54, 17, -47);
    ctx.quadraticCurveTo(11, -54, 17, -64);
    ctx.fill();
  } else if (weapon === 'bell') {
    ctx.strokeStyle = '#4a3570'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(10, -32); ctx.lineTo(19, -40); ctx.stroke();
    const sway = Math.sin(time * 2.0) * 2.6;
    ctx.save();
    ctx.translate(20, -40);
    ctx.rotate(sway * 0.03);
    const bg = ctx.createLinearGradient(-8, 0, 8, 0);
    bg.addColorStop(0, '#8f6fd8'); bg.addColorStop(0.5, '#e6d9ff'); bg.addColorStop(1, '#7a5ac0');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.lineTo(8, 14);
    ctx.quadraticCurveTo(0, 18, -8, 14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd977';
    ctx.beginPath(); ctx.arc(sway * 0.5, 17, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (weapon === 'net') {
    ctx.strokeStyle = 'rgba(220,255,235,0.9)'; ctx.lineWidth = 1.4;
    const cx = 18; const cy = -24;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + i * 5);
      ctx.quadraticCurveTo(cx, cy + i * 6.4, cx + 11, cy + i * 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + i * 5, cy - 11);
      ctx.quadraticCurveTo(cx + i * 6.4, cy, cx + i * 5, cy + 11);
      ctx.stroke();
    }
    ctx.strokeStyle = color; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(cx, cy, 12.5, 0, Math.PI * 2); ctx.stroke();
  } else if (weapon === 'bow') {
    ctx.strokeStyle = '#6b3d1e'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(13, -28, 19, -1.25, 1.25);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,220,0.85)'; ctx.lineWidth = 1.2;
    const topX = 13 + 19 * Math.cos(-1.25); const topY = -28 + 19 * Math.sin(-1.25);
    const botX = 13 + 19 * Math.cos(1.25); const botY = -28 + 19 * Math.sin(1.25);
    ctx.beginPath(); ctx.moveTo(topX, topY); ctx.lineTo(11, -28); ctx.lineTo(botX, botY); ctx.stroke();
    ctx.strokeStyle = '#ffb84c'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(8, -28); ctx.lineTo(30, -28); ctx.stroke();
    ctx.fillStyle = '#ffd977';
    ctx.beginPath();
    ctx.moveTo(35, -28); ctx.lineTo(27, -32); ctx.lineTo(27, -24);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw one unit figure with its feet at (x, y). Heroes are hooded lantern-keepers
 * with a class weapon; wraiths are tattered silhouettes whose shape varies by kind.
 * opts: {scale, flip, ghost (0..1 alpha), selected, exhausted, time}
 */
export function drawFigure(ctx, unit, x, y, opts = {}) {
  const time = opts.time || 0;
  const scale = (opts.scale || 1) * (unit.boss ? 1.45 : 1);
  const flip = opts.flip || (unit.side === 'enemy' ? -1 : 1);
  const bob = Math.sin(time * 2.6 + unit.id * 1.7) * 1.6;
  const exhausted = opts.exhausted;
  ctx.save();
  ctx.globalAlpha = opts.ghost !== undefined ? opts.ghost : 1;
  if (exhausted) ctx.globalAlpha *= 0.62;

  // Ground shadow + side ring.
  ctx.fillStyle = 'rgba(2,16,22,0.5)';
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 19 * scale, 7 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? 'rgba(255,196,86,0.9)' : 'rgba(183,166,255,0.85)';
  ctx.lineWidth = opts.selected ? 3.4 : 2;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 20 * scale, 7.6 * scale, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (opts.selected) {
    ctx.strokeStyle = `rgba(255,255,255,${0.6 + 0.4 * Math.sin(time * 6)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 25 * scale, 9.6 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);
  const flash = unit.flash > 0;
  const cloak = flash ? '#ffffff' : unit.cloak;
  const color = flash ? '#ffffff' : unit.color;

  if (unit.side === 'hero') {
    // Cloak body: a tapered bell with a bright sash.
    const cg = ctx.createLinearGradient(0, -52, 0, 0);
    cg.addColorStop(0, color);
    cg.addColorStop(1, cloak);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(0, -50);
    ctx.quadraticCurveTo(14, -44, 15, -22);
    ctx.quadraticCurveTo(16, -6, 13, 1);
    ctx.lineTo(-13, 1);
    ctx.quadraticCurveTo(-16, -6, -15, -22);
    ctx.quadraticCurveTo(-14, -44, 0, -50);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,30,36,0.6)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Sash + trim.
    ctx.strokeStyle = unit.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-11, -24);
    ctx.quadraticCurveTo(0, -19, 11, -25);
    ctx.stroke();
    ctx.fillStyle = unit.accent;
    ctx.beginPath(); ctx.arc(0, -21.5, 3, 0, Math.PI * 2); ctx.fill();
    // Hood and face.
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.arc(0, -52, 11.5, Math.PI * 0.95, Math.PI * 2.05);
    ctx.quadraticCurveTo(10, -40, 6, -39);
    ctx.lineTo(-6, -39);
    ctx.quadraticCurveTo(-10, -40, -11.5, -52);
    ctx.fill();
    ctx.fillStyle = '#f2c99a';
    ctx.beginPath(); ctx.arc(flip * 1.5, -48, 7.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#20303a';
    ctx.beginPath(); ctx.arc(flip * 4.4, -49, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, -51, 11, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    drawWeapon(ctx, unit.weapon, color, unit.accent, flip, time, 1);
  } else {
    // Wraith: tattered, translucent, floating hem.
    const hover = Math.sin(time * 2.2 + unit.id * 2.3) * 2.4;
    ctx.translate(0, hover - 3);
    ctx.globalAlpha *= 0.94;
    const wg = ctx.createLinearGradient(0, -56, 0, 2);
    wg.addColorStop(0, color);
    wg.addColorStop(0.55, cloak);
    wg.addColorStop(1, 'rgba(20,30,60,0.25)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.quadraticCurveTo(15, -50, 14, -26);
    // Tattered hem spikes.
    const spikes = 6;
    for (let i = 0; i <= spikes; i++) {
      const sx = 14 - (28 / spikes) * i;
      const sy = -8 - (i % 2) * 9 + Math.sin(time * 3 + i * 1.4 + unit.id) * 1.6;
      ctx.lineTo(sx, sy);
    }
    ctx.quadraticCurveTo(-15, -26, -14, -44);
    ctx.quadraticCurveTo(-12, -54, 0, -56);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200,190,255,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Hollow face with glowing eyes.
    ctx.fillStyle = 'rgba(8,12,28,0.92)';
    ctx.beginPath(); ctx.ellipse(flip * 1.5, -48, 8, 9.5, 0, 0, Math.PI * 2); ctx.fill();
    const eyeGlow = 0.75 + 0.25 * Math.sin(time * 4 + unit.id);
    ctx.fillStyle = unit.boss ? '#ffd977' : '#aef4ff';
    ctx.globalAlpha *= eyeGlow;
    ctx.beginPath(); ctx.arc(flip * 4.6 - 3.4, -49, 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(flip * 4.6 + 2.6, -49, 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = opts.ghost !== undefined ? opts.ghost : 1;
    // Kind-specific silhouettes.
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    if (unit.shape === 'lurker') {
      ctx.lineWidth = 2.4;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 4, -56);
        ctx.quadraticCurveTo(i * 5.4, -68, i * 6.4 + Math.sin(time * 3 + i) * 2, -76);
        ctx.stroke();
      }
    } else if (unit.shape === 'spitter') {
      ctx.beginPath(); ctx.ellipse(flip * 3, -38, 6.5, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dfffc4';
      ctx.beginPath(); ctx.arc(flip * 6, -38, 2.4, 0, Math.PI * 2); ctx.fill();
    } else if (unit.shape === 'eater') {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(flip * 6, -42);
      ctx.quadraticCurveTo(flip * 18, -40, flip * 20, -30);
      ctx.stroke();
      ctx.fillStyle = '#ffd977';
      ctx.beginPath(); ctx.arc(flip * 20, -28, 3.4, 0, Math.PI * 2); ctx.fill();
    } else if (unit.shape === 'wraith' || unit.shape === 'acolyte') {
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(flip * 10, -34);
      ctx.lineTo(flip * 18, -46);
      ctx.stroke();
      const bg = ctx.createLinearGradient(flip * 12, -52, flip * 24, -36);
      bg.addColorStop(0, '#e6d9ff'); bg.addColorStop(1, '#7a5ac0');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(flip * 15, -52);
      ctx.lineTo(flip * 21, -52);
      ctx.lineTo(flip * 24, -40);
      ctx.quadraticCurveTo(flip * 18, -36, flip * 12, -40);
      ctx.closePath(); ctx.fill();
    } else if (unit.shape === 'revenant') {
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(flip * 9, -36);
      ctx.lineTo(flip * 24, -28);
      ctx.stroke();
      ctx.fillStyle = '#bff4ff';
      ctx.beginPath();
      ctx.moveTo(flip * 30, -26);
      ctx.lineTo(flip * 21, -32);
      ctx.lineTo(flip * 22, -22);
      ctx.closePath(); ctx.fill();
      // Horns.
      ctx.strokeStyle = color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-7, -56); ctx.quadraticCurveTo(-14, -64, -11, -70); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, -56); ctx.quadraticCurveTo(14, -64, 11, -70); ctx.stroke();
    } else if (unit.shape === 'boss') {
      // The Cantor: halo ring, tall mitre, choir-book.
      ctx.strokeStyle = 'rgba(255,217,119,0.95)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, -66, 15, 5.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#241a4d';
      ctx.beginPath();
      ctx.moveTo(-9, -54); ctx.lineTo(0, -78); ctx.lineTo(9, -54);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffd977'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffd977';
      ctx.beginPath(); ctx.arc(0, -66, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#efe4ff';
      roundRect(ctx, flip * 12 - 7, -36, 14, 17, 2); ctx.fill();
      ctx.strokeStyle = '#8f6fd8'; ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(flip * 12 - 4.5, -31 + i * 4.4);
        ctx.lineTo(flip * 12 + 4.5, -31 + i * 4.4);
        ctx.stroke();
      }
    } else {
      // Thrall claws.
      ctx.lineWidth = 2.8;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 11, -32);
        ctx.quadraticCurveTo(s * 18, -26, s * 19, -18);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Shield bubble.
  if (unit.status && unit.status.shield > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(190,240,255,0.75)';
    ctx.fillStyle = 'rgba(150,220,255,0.10)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y - 30 * scale, 24 * scale, 34 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawUnitOverhead(ctx, state, unit, pos) {
  const w = unit.boss ? 64 : 46;
  const x = pos.x - w / 2;
  const y = pos.y - (unit.boss ? 132 : 90);
  // HP bar.
  ctx.fillStyle = 'rgba(4,18,24,0.85)';
  roundRect(ctx, x - 1, y - 1, w + 2, 9, 4);
  ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = unit.side === 'hero'
    ? (frac > 0.35 ? '#7fe0a8' : '#ffb84c')
    : (frac > 0.35 ? '#c9a6ff' : '#ff5d5d');
  if (frac > 0) {
    roundRect(ctx, x, y, Math.max(4, w * frac), 7, 3.5);
    ctx.fill();
  }
  if (unit.status.shield > 0) {
    ctx.fillStyle = 'rgba(190,240,255,0.9)';
    const sw = Math.min(w, (unit.status.shield / unit.maxHp) * w);
    roundRect(ctx, x, y - 5, Math.max(3, sw), 3.6, 1.8);
    ctx.fill();
  }
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 3;
  const label = `${Math.ceil(unit.hp)}`;
  ctx.strokeText(label, pos.x, y + 3.6);
  ctx.fillText(label, pos.x, y + 3.6);

  // Status pips under the bar.
  const active = Object.entries(unit.status || {})
    .filter(([k, v]) => k !== 'shield' && v > 0);
  if (unit.status.shield > 0) active.push(['shield', unit.status.shield]);
  active.forEach(([k], i) => {
    const info = STATUS_INFO[k];
    if (!info) return;
    const px = pos.x + (i - (active.length - 1) / 2) * 30;
    ctx.fillStyle = 'rgba(4,18,24,0.88)';
    roundRect(ctx, px - 14, y + 10, 28, 14, 7);
    ctx.fill();
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = info.color;
    ctx.font = 'bold 9.5px Georgia, serif';
    ctx.fillText(info.short, px, y + 17.4);
  });

  // "In light" marker on wraiths: a small sun pip — vulnerable!
  if (unit.side === 'enemy' && (state.light.get(key(unit.x, unit.y)) || 0) >= 2) {
    const sx = x + w + 9;
    const sy = y + 3;
    ctx.strokeStyle = '#ffd977';
    ctx.fillStyle = '#ffd977';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(sx, sy, 3.6, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * 5.4, sy + Math.sin(a) * 5.4);
      ctx.lineTo(sx + Math.cos(a) * 8, sy + Math.sin(a) * 8);
      ctx.stroke();
    }
  }
}

function drawLanternPost(ctx, state, lantern, time) {
  const c = tileToScreen(lantern.x, lantern.y);
  const lit = lantern.hp > 0;
  // Stone base + post.
  ctx.fillStyle = '#1d4c55';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + 3, 17, 6.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#12333d';
  roundRect(ctx, c.x - 3.4, c.y - 52, 6.8, 54, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Crossbar and hanging lantern.
  ctx.strokeStyle = '#12333d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(c.x - 13, c.y - 50);
  ctx.lineTo(c.x + 13, c.y - 50);
  ctx.stroke();
  if (lit) {
    const flicker = 0.9 + 0.1 * Math.sin(time * 8 + lantern.x * 2.7 + lantern.y);
    const glow = ctx.createRadialGradient(c.x, c.y - 38, 2, c.x, c.y - 38, 52 * flicker);
    glow.addColorStop(0, 'rgba(255,224,140,0.85)');
    glow.addColorStop(0.4, 'rgba(255,190,80,0.32)');
    glow.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c.x, c.y - 38, 52 * flicker, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#2a1e0c';
  roundRect(ctx, c.x - 9, c.y - 50, 18, 24, 4);
  ctx.fill();
  ctx.strokeStyle = lit ? '#ffc456' : '#4a5560';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = lit ? '#ffd977' : '#2c3840';
  roundRect(ctx, c.x - 6, c.y - 46, 12, 16, 3);
  ctx.fill();
  if (lit) {
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath(); ctx.arc(c.x, c.y - 38, 3.6, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(200,215,225,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x - 5, c.y - 44); ctx.lineTo(c.x + 5, c.y - 32);
    ctx.moveTo(c.x + 5, c.y - 44); ctx.lineTo(c.x - 5, c.y - 32);
    ctx.stroke();
  }
  // Roof cap.
  ctx.fillStyle = '#0e2c36';
  ctx.beginPath();
  ctx.moveTo(c.x - 14, c.y - 50);
  ctx.lineTo(c.x, c.y - 61);
  ctx.lineTo(c.x + 14, c.y - 50);
  ctx.closePath(); ctx.fill();
  // HP pips.
  if (lit && lantern.hp < lantern.maxHp) {
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd977';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 3;
    const label = `${lantern.hp}/${lantern.maxHp}`;
    ctx.strokeText(label, c.x, c.y - 68);
    ctx.fillText(label, c.x, c.y - 68);
  }
}

function drawEffects(ctx, state, time) {
  // Projectiles: glowing orbs / arrows with trails.
  for (const p of state.projectiles || []) {
    const t = Math.min(1, p.t);
    const x = p.x0 + (p.x1 - p.x0) * t;
    const y = p.y0 + (p.y1 - p.y0) * t - Math.sin(t * Math.PI) * (p.arc || 26);
    ctx.save();
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 3;
    ctx.beginPath();
    const bt = Math.max(0, t - 0.16);
    ctx.moveTo(p.x0 + (p.x1 - p.x0) * bt, p.y0 + (p.y1 - p.y0) * bt - Math.sin(bt * Math.PI) * (p.arc || 26));
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(x, y, 0.5, x, y, 13);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, p.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Particles.
  for (const p of state.particles || []) {
    const a = Math.max(0, 1 - p.t / p.life);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (p.grow ? 1 + p.t * 2 : 1), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Expanding rings (bell tolls, flares).
  for (const r of state.rings || []) {
    const t = Math.min(1, r.t / r.life);
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.85;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3.4 * (1 - t) + 0.8;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.maxR * t, r.maxR * t * 0.46, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // Floating combat text.
  for (const f of state.floaters || []) {
    const t = Math.min(1, f.t / f.life);
    const y = f.y - t * 44;
    ctx.save();
    ctx.globalAlpha = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
    ctx.font = `bold ${f.size || 19}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(2,14,20,0.9)';
    ctx.lineWidth = 4.4;
    ctx.strokeText(f.text, f.x, y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, y);
    ctx.restore();
  }
}

/** Paint the whole battle scene (not the HUD panels). */
export function drawBattle(ctx, state, time) {
  drawBackdrop(ctx, time);
  ctx.save();
  if (state.shake > 0) {
    const s = state.shake * 7;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s * 0.6);
  }
  // Tiles back to front.
  for (let sum = 0; sum <= COLS + ROWS - 2; sum++) {
    for (let x = 0; x < COLS; x++) {
      const y = sum - x;
      if (y < 0 || y >= ROWS) continue;
      drawTile(ctx, state, x, y, time);
    }
  }
  drawLightPools(ctx, state, time);
  drawHighlights(ctx, state, time);

  // Entities sorted by depth so nearer figures overlap farther ones.
  const entities = [];
  for (const l of state.lanterns) entities.push({ depth: l.x + l.y, lantern: l });
  for (const u of state.units) {
    if (u.hp > 0 || u.deathT !== undefined) {
      entities.push({ depth: (u.animX ?? u.x) + (u.animY ?? u.y), unit: u });
    }
  }
  entities.sort((a, b) => a.depth - b.depth);
  for (const e of entities) {
    if (e.lantern) {
      drawLanternPost(ctx, state, e.lantern, time);
    } else {
      const u = e.unit;
      const pos = unitScreenPos(state, u);
      const ghost = u.deathT !== undefined ? Math.max(0, 1 - u.deathT / 0.8) : 1;
      const exhausted = u.side === 'hero' && state.phase === 'player' && u.acted && u.moved;
      drawFigure(ctx, u, pos.x, pos.y, {
        time, ghost, exhausted, scale: 1.14,
        selected: state.selectedId === u.id,
      });
      if (u.hp > 0) drawUnitOverhead(ctx, state, u, pos);
    }
  }
  drawIntentArrows(ctx, state, time);
  drawEffects(ctx, state, time);
  ctx.restore();

  // Ambient fireflies over the court.
  ctx.save();
  for (let i = 0; i < 22; i++) {
    const fx = 260 + tileRand(i, 61, 8) * 760 + Math.sin(time * 0.6 + i * 2.1) * 16;
    const fy = 130 + tileRand(i, 67, 9) * 270 + Math.cos(time * 0.8 + i * 1.3) * 10;
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(time * 1.4 + i * 2.7));
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(fx, fy, 2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  if (state.shot === 'cover') {
    // Cover plate: the game's name over the battle.
    ctx.save();
    const w = 584;
    const x = W / 2 - w / 2;
    roundRect(ctx, x, 60, w, 52, 12);
    ctx.fillStyle = 'rgba(3,20,28,0.88)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText('L A N T E R N F A L L', W / 2, 88);
    ctx.fillStyle = PALETTE.dim;
    ctx.font = 'italic 13.5px Georgia, serif';
    ctx.fillText('Tactics of the Flooded Shrine — light weakens wraiths, the tide is rising', W / 2, 106);
    ctx.restore();
  }
}
