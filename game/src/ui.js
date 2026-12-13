// ui.js — every panel and screen around the battle for LANTERNFALL: the squad
// cards, selected-unit panel with ability buttons, initiative ribbon, tide meter,
// objective/log bar, damage-forecast card, title menu, campaign map with level-up
// choices, skirmish setup, help overlay and win/lose screens. Drawing registers
// clickable buttons into state.buttons for main.js to hit-test.

import { W, H, PALETTE, HEROES, ENEMIES, MISSIONS, HOW_TO, STATUS_INFO } from './data.js';
import { drawBackdrop, drawFigure, roundRect } from './render.js';
import { isMuted } from './audio.js';

export const LEFT_W = 196;
export const RIGHT_X = 1084;
export const TOP_H = 56;
export const BOTTOM_Y = 436;

function panel(ctx, x, y, w, h, fill = PALETTE.panel) {
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, str, x, y, { size = 14, color = PALETTE.ink, bold = false, align = 'left', italic = false } = {}) {
  ctx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px Georgia, serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function wrapText(ctx, str, x, y, maxW, lineH, opts = {}) {
  const words = String(str).split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    ctx.font = `${opts.italic ? 'italic ' : ''}${opts.bold ? 'bold ' : ''}${opts.size || 13.5}px Georgia, serif`;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, cy, opts);
      line = word;
      cy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, cy, opts);
  return cy + lineH;
}

export function button(ctx, state, id, x, y, w, h, label, opts = {}) {
  const hover = state.mouse.x >= x && state.mouse.x <= x + w && state.mouse.y >= y && state.mouse.y <= y + h;
  const disabled = !!opts.disabled;
  roundRect(ctx, x, y, w, h, 9);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  if (disabled) { g.addColorStop(0, '#24333c'); g.addColorStop(1, '#18242c'); }
  else if (opts.primary) { g.addColorStop(0, hover ? '#ffd977' : '#ffc456'); g.addColorStop(1, '#e08a1e'); }
  else if (hover) { g.addColorStop(0, '#17586b'); g.addColorStop(1, '#0e4252'); }
  else { g.addColorStop(0, '#0e4252'); g.addColorStop(1, '#09303e'); }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = disabled ? 'rgba(150,170,180,0.35)' : PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 0.5, {
    size: opts.size || 15,
    bold: true,
    align: 'center',
    color: disabled ? '#7d929c' : (opts.primary ? '#3a2405' : PALETTE.ink),
  });
  state.buttons.push({ id, x, y, w, h, disabled });
  return hover;
}

// ------------------------------------------------------------ battle HUD
function drawSquadCards(ctx, state, time) {
  panel(ctx, 6, TOP_H + 4, LEFT_W - 10, BOTTOM_Y - TOP_H - 8);
  text(ctx, 'THE LANTERN KEEPERS', LEFT_W / 2 - 2, TOP_H + 19, { size: 13, bold: true, color: PALETTE.gold, align: 'center' });
  const heroes = state.units.filter((u) => u.side === 'hero');
  heroes.forEach((u, i) => {
    const y = TOP_H + 32 + i * 57.5;
    const x = 12;
    const w = LEFT_W - 22;
    const selected = state.selectedId === u.id;
    const dead = u.hp <= 0;
    roundRect(ctx, x, y, w, 52, 8);
    ctx.fillStyle = selected ? 'rgba(255,196,86,0.20)' : 'rgba(255,255,255,0.045)';
    ctx.fill();
    ctx.strokeStyle = selected ? PALETTE.gold : 'rgba(159,196,189,0.35)';
    ctx.lineWidth = selected ? 2.2 : 1.1;
    ctx.stroke();
    // Portrait: the hero's own figure, small.
    ctx.save();
    roundRect(ctx, x + 3, y + 3, 40, 46, 7);
    ctx.clip();
    ctx.fillStyle = 'rgba(10,52,72,0.9)';
    ctx.fillRect(x + 3, y + 3, 40, 46);
    drawFigure(ctx, u, x + 23, y + 50, { time, scale: 0.56, ghost: dead ? 0.3 : 1, exhausted: u.acted && u.moved });
    ctx.restore();
    text(ctx, u.name, x + 48, y + 13, { size: 14.5, bold: true, color: dead ? '#7d929c' : PALETTE.ink });
    // HP bar + numbers.
    const bw = w - 56;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, x + 48, y + 21, bw, 9, 4.5); ctx.fill();
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = frac > 0.35 ? '#7fe0a8' : '#ffb84c';
    if (frac > 0) { roundRect(ctx, x + 48, y + 21, Math.max(4, bw * frac), 9, 4.5); ctx.fill(); }
    text(ctx, dead ? 'FALLEN' : `${Math.ceil(u.hp)}/${u.maxHp}`, x + 48, y + 41, { size: 12.5, color: PALETTE.dim });
    // AP dots: move + act.
    for (let d = 0; d < 2; d++) {
      const spent = d === 0 ? u.moved : u.acted;
      ctx.beginPath();
      ctx.arc(x + w - 26 + d * 15, y + 41, 5.4, 0, Math.PI * 2);
      ctx.fillStyle = spent || dead ? 'rgba(120,140,150,0.35)' : PALETTE.gold;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // Cooldown pips.
    u.cd.forEach((cd, ci) => {
      if (cd > 0) {
        text(ctx, `CD${cd}`, x + 86 + ci * 34, y + 41, { size: 11.5, bold: true, color: '#ff9a5c' });
      }
    });
    state.buttons.push({ id: `hero:${u.id}`, x, y, w, h: 52, disabled: dead });
  });
}

function drawSelectedPanel(ctx, state, time) {
  const x = RIGHT_X;
  const w = W - RIGHT_X - 6;
  panel(ctx, x, TOP_H + 4, w, BOTTOM_Y - TOP_H - 8);
  const u = state.units.find((unit) => unit.id === state.selectedId) || state.hoverUnit;
  if (!u) {
    text(ctx, 'Select a hero', x + w / 2, TOP_H + 40, { size: 15, bold: true, align: 'center', color: PALETTE.gold });
    wrapText(ctx, 'Click a keeper, or press Tab. Red arrows show what each wraith will do next.', x + 14, TOP_H + 70, w - 28, 19, { size: 13.5, color: PALETTE.dim });
    return;
  }
  const isHero = u.side === 'hero';
  // Portrait + name.
  ctx.save();
  roundRect(ctx, x + 8, TOP_H + 12, 56, 66, 8);
  ctx.clip();
  ctx.fillStyle = 'rgba(10,52,72,0.95)';
  ctx.fillRect(x + 8, TOP_H + 12, 56, 66);
  drawFigure(ctx, u, x + 36, TOP_H + 76, { time, scale: 0.92 });
  ctx.restore();
  ctx.strokeStyle = u.color;
  ctx.lineWidth = 1.6;
  roundRect(ctx, x + 8, TOP_H + 12, 56, 66, 8);
  ctx.stroke();
  text(ctx, u.name, x + 72, TOP_H + 24, { size: u.name.length > 15 ? 14 : 16, bold: true, color: u.color });
  text(ctx, u.title || '', x + 72, TOP_H + 43, { size: 12, italic: true, color: PALETTE.dim });
  text(ctx, `HP ${Math.ceil(u.hp)}/${u.maxHp}`, x + 72, TOP_H + 61, { size: 13.5, bold: true });
  if (u.status.shield > 0) text(ctx, `Shield ${u.status.shield}`, x + 72, TOP_H + 77, { size: 12.5, color: '#bfe9ff' });

  const stats = [
    ['Move', u.move], ['Range', u.range], ['Attack', u.atk], ['Speed', u.speed],
  ];
  stats.forEach(([label, val], i) => {
    const sx = x + 12 + i * 45;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(ctx, sx, TOP_H + 88, 41, 34, 7); ctx.fill();
    text(ctx, String(val), sx + 20.5, TOP_H + 99, { size: 16, bold: true, align: 'center', color: PALETTE.gold });
    text(ctx, label, sx + 20.5, TOP_H + 114, { size: 11, align: 'center', color: PALETTE.dim });
  });

  const active = Object.entries(u.status).filter(([, v]) => v > 0);
  let sy = TOP_H + 136;
  if (active.length) {
    for (const [k, v] of active) {
      const info = STATUS_INFO[k];
      text(ctx, `${info.label} (${v})`, x + 12, sy, { size: 12.5, bold: true, color: info.color });
      sy += 16;
    }
  }
  if (u.blurb) {
    sy = wrapText(ctx, u.blurb, x + 12, Math.max(sy, TOP_H + 140), w - 24, 16.5, { size: 12.5, italic: true, color: PALETTE.dim });
  }

  if (!isHero) {
    const intent = (state.intents || []).find((it) => it.enemyId === u.id);
    if (intent) {
      panel(ctx, x + 10, BOTTOM_Y - 92, w - 20, 52, 'rgba(90,16,16,0.85)');
      text(ctx, 'INTENT', x + 20, BOTTOM_Y - 76, { size: 12, bold: true, color: '#ffb3b3' });
      text(ctx, intent.label, x + 20, BOTTOM_Y - 56, { size: 15, bold: true, color: '#fff' });
    }
    return;
  }

  // Action buttons: Attack, two abilities, Wait.
  const by = BOTTOM_Y - 196;
  const bw = w - 20;
  const targeting = state.targeting;
  const actions = [
    { id: 'act:attack', label: `1  Attack  (${u.atk} dmg, rng ${u.range})`, disabled: u.acted || state.phase !== 'player', active: targeting === 'attack' },
    ...u.abilities.map((ab, i) => ({
      id: `act:ability:${i}`,
      label: `${i + 2}  ${ab.name}${u.cd[i] > 0 ? `  (CD ${u.cd[i]})` : ''}`,
      disabled: u.acted || u.cd[i] > 0 || state.phase !== 'player',
      active: targeting === i,
      desc: ab.desc,
    })),
    { id: 'act:wait', label: '4  Wait', disabled: state.phase !== 'player', active: false },
  ];
  actions.forEach((a, i) => {
    const yy = by + i * 40;
    const hover = button(ctx, state, a.id, x + 10, yy, bw, 34, a.label, {
      disabled: a.disabled, size: 14, primary: a.active,
    });
    if ((hover || a.active) && a.desc) {
      panel(ctx, x - 236, yy - 6, 228, 52, 'rgba(3,22,30,0.96)');
      wrapText(ctx, a.desc, x - 224, yy + 8, 204, 16, { size: 12.5, color: PALETTE.ink });
    }
  });
  button(ctx, state, 'act:endturn', x + 10, BOTTOM_Y - 44, bw, 38,
    state.phase === 'player' ? 'END TURN  (Space)' : 'WRAITHS ARE MOVING…',
    { primary: state.phase === 'player', disabled: state.phase !== 'player', size: 15 });
}

function drawTopBar(ctx, state, time) {
  panel(ctx, 6, 5, W - 12, TOP_H - 8);
  text(ctx, 'LANTERNFALL', 18, 20, { size: 19, bold: true, color: PALETTE.gold });
  text(ctx, state.missionName || state.modeLabel || '', 18, 40, { size: 12.5, italic: true, color: PALETTE.dim });

  // Initiative ribbon: every living unit in speed order.
  const order = [...state.units].filter((u) => u.hp > 0)
    .sort((a, b) => b.speed - a.speed || a.id - b.id);
  const rx = 300;
  text(ctx, 'TURN ORDER', rx, 15, { size: 11, bold: true, color: PALETTE.dim });
  order.slice(0, 15).forEach((u, i) => {
    const cx = rx + 22 + i * 37;
    const cy = 36;
    const active = state.phase === 'player'
      ? (u.side === 'hero' && !u.acted)
      : state.activeEnemyId === u.id;
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fillStyle = u.side === 'hero' ? 'rgba(255,196,86,0.20)' : 'rgba(183,166,255,0.20)';
    ctx.fill();
    ctx.strokeStyle = active ? '#fff' : u.color;
    ctx.lineWidth = active ? 2.6 : 1.6;
    ctx.stroke();
    text(ctx, u.name.replace('THE ', '').slice(0, 2).toUpperCase(), cx, cy + 0.5,
      { size: 11.5, bold: true, align: 'center', color: u.color });
    if (u.side === 'hero' && u.acted && u.moved) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy + 7); ctx.lineTo(cx - 1, cy + 11); ctx.lineTo(cx + 7, cy - 6);
      ctx.stroke();
    }
  });

  // Round, phase, tide meter.
  const tx = 892;
  text(ctx, `Round ${state.round}`, tx, 18, { size: 15, bold: true });
  text(ctx, state.phase === 'player' ? 'Your move' : 'Wraiths move',
    tx + 86, 18, { size: 13.5, bold: true, color: state.phase === 'player' ? PALETTE.good : '#c9a6ff' });
  text(ctx, 'TIDE', tx, 39, { size: 11.5, bold: true, color: '#7fdcff' });
  for (let i = 0; i < 8; i++) {
    const segX = tx + 40 + i * 17;
    roundRect(ctx, segX, 32, 14, 13, 3);
    ctx.fillStyle = i < state.tideLevel ? '#2ea8cf' : 'rgba(127,220,255,0.16)';
    ctx.fill();
    if (i === state.tideLevel) {
      ctx.strokeStyle = `rgba(255,120,120,${0.6 + 0.4 * Math.sin(time * 5)})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  }
  text(ctx, state.floodNext.size ? `${state.floodNext.size} tiles flood next` : 'tide holding',
    tx + 182, 39, { size: 12, color: state.floodNext.size ? '#ffb3b3' : PALETTE.dim });
}

function drawBottomBar(ctx, state) {
  panel(ctx, 6, BOTTOM_Y + 4, W - 12, H - BOTTOM_Y - 10);
  // Objective.
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(24, BOTTOM_Y + 19, 5, 0, Math.PI * 2); ctx.fill();
  text(ctx, state.objectiveText || '', 38, BOTTOM_Y + 19, { size: 14.5, bold: true, color: PALETTE.gold });
  if (state.mode === 'endless') {
    text(ctx, `Wave ${state.wave}   Score ${state.score}`, 430, BOTTOM_Y + 19, { size: 14, bold: true, color: '#7fdcff' });
  }
  // Latest log lines.
  const lines = state.log.slice(-2);
  if (lines.length) {
    text(ctx, lines[lines.length - 1], 560, BOTTOM_Y + 19, { size: 13.5, italic: true, color: PALETTE.ink });
  }
  // Small controls.
  const bw = 74;
  button(ctx, state, 'ui:help', W - bw * 3 - 26, BOTTOM_Y + 10, bw, 26, 'Help (H)', { size: 12.5 });
  button(ctx, state, 'ui:pause', W - bw * 2 - 18, BOTTOM_Y + 10, bw, 26, state.paused ? 'Resume' : 'Pause', { size: 12.5 });
  button(ctx, state, 'ui:mute', W - bw - 10, BOTTOM_Y + 10, bw, 26, isMuted() ? 'Unmute' : 'Mute (M)', { size: 12.5 });
}

export function drawForecast(ctx, state) {
  const f = state.forecast;
  if (!f) return;
  const w = 252;
  const h = 34 + f.lines.length * 19;
  let x = f.px !== undefined ? f.px : Math.min(Math.max(f.x + 18, LEFT_W + 8), RIGHT_X - w - 10);
  let y = f.py !== undefined ? f.py : Math.min(Math.max(f.y - h - 16, TOP_H + 8), BOTTOM_Y - h - 8);
  panel(ctx, x, y, w, h, 'rgba(3,22,30,0.97)');
  text(ctx, f.title, x + 12, y + 17, { size: 14.5, bold: true, color: PALETTE.gold });
  f.lines.forEach((line, i) => {
    const [label, value] = line;
    text(ctx, label, x + 12, y + 40 + i * 19, { size: 13, color: PALETTE.dim });
    text(ctx, value, x + w - 12, y + 40 + i * 19, { size: 13.5, bold: true, align: 'right' });
  });
}

export function drawBattleHUD(ctx, state, time) {
  state.buttons = [];
  drawTopBar(ctx, state, time);
  drawSquadCards(ctx, state, time);
  drawSelectedPanel(ctx, state, time);
  drawBottomBar(ctx, state);
  drawForecast(ctx, state);
  if (state.banner && state.banner.t < state.banner.life) {
    const t = state.banner.t / state.banner.life;
    const alpha = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    panel(ctx, W / 2 - 250, 64, 500, 54, 'rgba(3,22,30,0.92)');
    text(ctx, state.banner.text, W / 2, 84, { size: 21, bold: true, align: 'center', color: PALETTE.gold });
    if (state.banner.sub) text(ctx, state.banner.sub, W / 2, 105, { size: 13.5, italic: true, align: 'center', color: PALETTE.dim });
    ctx.restore();
  }
}

// ------------------------------------------------------------ menu screens
function drawClassStrip(ctx, state, time, y) {
  HEROES.forEach((h, i) => {
    const x = 196 + i * 152;
    panel(ctx, x, y, 140, 108, 'rgba(4,26,34,0.82)');
    const fake = { ...h, side: 'hero', id: 100 + i, hp: h.hp, maxHp: h.hp, status: { shield: 0 }, flash: 0, kind: h.id };
    drawFigure(ctx, fake, x + 70, y + 78, { time, scale: 0.95 });
    text(ctx, h.name, x + 70, y + 94, { size: 14, bold: true, align: 'center', color: h.color });
  });
}

export function drawMenu(ctx, state, time) {
  drawBackdrop(ctx, time);
  state.buttons = [];
  // Animated lanterns strung across the top.
  for (let i = 0; i < 9; i++) {
    const lx = 90 + i * 138;
    const ly = 34 + Math.sin(i * 1.4) * 10 + Math.sin(time * 1.6 + i) * 3;
    ctx.strokeStyle = 'rgba(255,220,150,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, ly - 12); ctx.stroke();
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 40);
    glow.addColorStop(0, 'rgba(255,224,140,0.9)');
    glow.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lx, ly, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd977';
    roundRect(ctx, lx - 7, ly - 10, 14, 20, 4); ctx.fill();
    ctx.strokeStyle = '#8a5a1d'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  text(ctx, 'L A N T E R N F A L L', W / 2, 96, { size: 54, bold: true, align: 'center', color: PALETTE.gold });
  text(ctx, 'Tactics of the Flooded Shrine', W / 2, 130, { size: 19, italic: true, align: 'center', color: PALETTE.ink });
  text(ctx, 'Six lantern-keepers. Seven kinds of wraith. One rising tide.',
    W / 2, 154, { size: 14.5, align: 'center', color: PALETTE.dim });

  const bx = W / 2 - 330;
  const modes = [
    ['mode:campaign', 'CAMPAIGN — 5 missions'],
    ['mode:daily', 'DAILY SEED'],
    ['mode:skirmish', 'SKIRMISH'],
    ['mode:endless', 'ENDLESS WAVES'],
  ];
  modes.forEach(([id, label], i) => {
    button(ctx, state, id, bx + (i % 2) * 340, 178 + Math.floor(i / 2) * 52, 320, 42, label,
      { primary: i === 0, size: 16.5 });
  });
  button(ctx, state, 'ui:help', W / 2 - 110, 288, 220, 34, 'How to play  (H)', { size: 14.5 });
  drawClassStrip(ctx, state, time, 336);
  text(ctx, 'Mouse or WASD/arrows + Tab + 1-4 + Space.  Light weakens wraiths — the tide floods marked tiles each round.',
    W / 2, 466, { size: 13.5, align: 'center', color: PALETTE.dim });
}

export function drawCampaign(ctx, state, time) {
  drawBackdrop(ctx, time);
  state.buttons = [];
  text(ctx, 'THE FLOODED SHRINE', W / 2, 40, { size: 32, bold: true, align: 'center', color: PALETTE.gold });
  text(ctx, `Campaign — squad level ${state.level} · ${state.xp} XP · upgrades: ${state.upgradesOwned.length ? state.upgradesOwned.join(', ') : 'none yet'}`,
    W / 2, 68, { size: 14.5, align: 'center', color: PALETTE.dim });

  // Winding path of mission nodes.
  const nodes = MISSIONS.map((m, i) => ({ x: 170 + i * 235, y: 168 + (i % 2 ? 44 : -6), m }));
  ctx.strokeStyle = 'rgba(255,196,86,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  nodes.forEach((n, i) => { if (i === 0) ctx.moveTo(n.x, n.y); else ctx.quadraticCurveTo((nodes[i - 1].x + n.x) / 2, Math.min(nodes[i - 1].y, n.y) - 34, n.x, n.y); });
  ctx.stroke();
  ctx.setLineDash([]);
  nodes.forEach((n, i) => {
    const done = i < state.campaignProgress;
    const current = i === state.campaignProgress;
    const locked = i > state.campaignProgress;
    const glow = ctx.createRadialGradient(n.x, n.y, 2, n.x, n.y, 52);
    glow.addColorStop(0, done || current ? 'rgba(255,214,110,0.8)' : 'rgba(120,150,170,0.35)');
    glow.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(n.x, n.y, 52, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(n.x, n.y, 27, 0, Math.PI * 2);
    ctx.fillStyle = done ? '#e8b64c' : current ? '#ffd977' : '#22333e';
    ctx.fill();
    ctx.strokeStyle = current && Math.sin(time * 4) > 0 ? '#fff' : PALETTE.panelEdge;
    ctx.lineWidth = current ? 3 : 1.6;
    ctx.stroke();
    text(ctx, done ? '✓' : String(i + 1), n.x, n.y + 1, {
      size: 20, bold: true, align: 'center', color: locked ? '#7d929c' : '#3a2405',
    });
    text(ctx, n.m.name, n.x, n.y + 44, { size: 14.5, bold: true, align: 'center', color: locked ? '#7d929c' : PALETTE.ink });
    text(ctx, n.m.objectiveText, n.x, n.y + 63, { size: 12, italic: true, align: 'center', color: PALETTE.dim });
    state.buttons.push({ id: `mission:${i}`, x: n.x - 34, y: n.y - 34, w: 68, h: 68, disabled: locked });
  });

  // Selected mission briefing + squad strip, or the level-up choice.
  if (state.pendingUpgrade) {
    panel(ctx, 150, 300, W - 300, 158, 'rgba(3,22,30,0.95)');
    text(ctx, 'LEVEL UP — choose one blessing for the whole squad', W / 2, 326,
      { size: 18, bold: true, align: 'center', color: PALETTE.gold });
    state.pendingUpgrade.forEach((up, i) => {
      const x = 196 + i * 310;
      panel(ctx, x, 346, 288, 92, 'rgba(14,66,82,0.9)');
      text(ctx, up.name, x + 144, 368, { size: 16, bold: true, align: 'center', color: PALETTE.gold });
      wrapText(ctx, up.desc, x + 18, 392, 252, 17, { size: 13.5, color: PALETTE.ink });
      state.buttons.push({ id: `upgrade:${up.id}`, x, y: 346, w: 288, h: 92, disabled: false });
    });
  } else {
    const idx = Math.min(state.campaignProgress, MISSIONS.length - 1);
    const m = MISSIONS[idx];
    panel(ctx, 150, 300, W - 300, 128, 'rgba(3,22,30,0.92)');
    text(ctx, state.campaignProgress >= MISSIONS.length ? 'The shrine is saved. Dawn holds.' : `Next: ${m.name}`,
      186, 328, { size: 19, bold: true, color: PALETTE.gold });
    wrapText(ctx, m.intro, 186, 354, 640, 19, { size: 14, italic: true, color: PALETTE.ink });
    text(ctx, `Objective: ${m.objectiveText}`, 186, 404, { size: 14, bold: true, color: '#7fdcff' });
    if (state.campaignProgress < MISSIONS.length) {
      button(ctx, state, `mission:${idx}`, 880, 336, 220, 48, 'BEGIN MISSION', { primary: true, size: 16 });
    }
    button(ctx, state, 'ui:menu', 880, 392, 220, 32, 'Back to menu', { size: 13.5 });
  }
  // Squad level strip.
  HEROES.forEach((h, i) => {
    const x = 330 + i * 108;
    const fake = { ...h, side: 'hero', id: 200 + i, hp: h.hp, maxHp: h.hp, status: { shield: 0 }, flash: 0, kind: h.id };
    drawFigure(ctx, fake, x, 468, { time, scale: 0.58 });
  });
}

export function drawSkirmishSetup(ctx, state, time) {
  drawBackdrop(ctx, time);
  state.buttons = [];
  text(ctx, 'SKIRMISH', W / 2, 84, { size: 40, bold: true, align: 'center', color: PALETTE.gold });
  text(ctx, 'A single battle on a shrine court raised by chance.', W / 2, 116,
    { size: 15, italic: true, align: 'center', color: PALETTE.dim });
  const rows = [
    ['skirmish:size', 'Court size', ['Compact', 'Classic', 'Grand'][state.skirmish.size]],
    ['skirmish:difficulty', 'Wraith host', ['Gentle', 'Hungry', 'Drowned'][state.skirmish.difficulty]],
    ['skirmish:tide', 'Tide speed', ['Slow', 'Steady', 'Relentless'][state.skirmish.tide]],
  ];
  rows.forEach(([id, label, value], i) => {
    const y = 168 + i * 62;
    text(ctx, label, W / 2 - 260, y + 21, { size: 17, bold: true });
    button(ctx, state, id, W / 2 + 40, y, 220, 42, `${value}  ▸`, { size: 16 });
  });
  button(ctx, state, 'skirmish:start', W / 2 - 150, 372, 300, 48, 'TO BATTLE', { primary: true, size: 18 });
  button(ctx, state, 'ui:menu', W / 2 - 110, 432, 220, 32, 'Back to menu', { size: 13.5 });
}

export function drawHelp(ctx, state, time) {
  ctx.fillStyle = 'rgba(2,12,18,0.82)';
  ctx.fillRect(0, 0, W, H);
  state.buttons = state.buttons.filter((b) => b.id === 'ui:help');
  panel(ctx, 240, 36, 800, 408, 'rgba(3,24,32,0.98)');
  text(ctx, 'HOW TO KEEP THE LIGHT', W / 2, 68, { size: 26, bold: true, align: 'center', color: PALETTE.gold });
  HOW_TO.forEach((line, i) => {
    text(ctx, '•', 282, 104 + i * 34, { size: 16, bold: true, color: PALETTE.gold });
    wrapText(ctx, line, 304, 104 + i * 34, 700, 19, { size: 14.5 });
  });
  // Status legend.
  let lx = 282;
  for (const info of Object.values(STATUS_INFO)) {
    text(ctx, `${info.short} ${info.label}`, lx, 322, { size: 13, bold: true, color: info.color });
    lx += 150;
  }
  wrapText(ctx, 'Heroes: Warden (push + shield) · Lanternbearer (light + heal) · Tidecaller (surge + pull) · Bellringer (stun + mend) · Netcaster (root + drag) · Ember Archer (burning rain). Wraiths in bright light take +2 damage and hit at -15%. Deep water deals 6 to anything pushed in.',
    282, 350, 716, 19, { size: 13.5, color: PALETTE.dim });
  button(ctx, state, 'ui:closehelp', W / 2 - 110, 398, 220, 36, 'Back to the fight', { primary: true, size: 15 });
}

export function drawEndOverlay(ctx, state, time) {
  ctx.fillStyle = state.result === 'win' ? 'rgba(20,30,8,0.55)' : 'rgba(30,6,10,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 300, 108, 600, 252, 'rgba(3,22,30,0.97)');
  const win = state.result === 'win';
  text(ctx, win ? 'THE LIGHT HOLDS' : 'THE TIDE TAKES THE SHRINE', W / 2, 152,
    { size: win ? 36 : 30, bold: true, align: 'center', color: win ? PALETTE.gold : '#ff8a8a' });
  wrapText(ctx, state.resultText || '', W / 2 - 250, 192, 500, 20,
    { size: 15, italic: true, align: 'center', color: PALETTE.ink });
  const stats = state.resultStats || [];
  stats.forEach((s, i) => {
    text(ctx, s, W / 2, 244 + i * 21, { size: 14.5, align: 'center', color: PALETTE.dim });
  });
  const by = 244 + stats.length * 21 + 12;
  if (win && state.mode === 'campaign' && state.campaignProgress < MISSIONS.length) {
    button(ctx, state, 'end:continue', W / 2 - 250, by, 240, 42, 'Continue campaign', { primary: true, size: 15.5 });
  } else {
    button(ctx, state, 'end:retry', W / 2 - 250, by, 240, 42, win ? 'Play again' : 'Try again', { primary: true, size: 15.5 });
  }
  button(ctx, state, 'ui:menu', W / 2 + 10, by, 240, 42, 'Main menu', { size: 15.5 });
}

export function drawPause(ctx, state) {
  ctx.fillStyle = 'rgba(2,12,18,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 210, 140, 420, 200, 'rgba(3,22,30,0.97)');
  text(ctx, 'PAUSED', W / 2, 182, { size: 32, bold: true, align: 'center', color: PALETTE.gold });
  text(ctx, 'The tide waits for no one — except now.', W / 2, 212,
    { size: 14, italic: true, align: 'center', color: PALETTE.dim });
  button(ctx, state, 'ui:pause', W / 2 - 130, 236, 260, 40, 'Resume  (P)', { primary: true, size: 15.5 });
  button(ctx, state, 'ui:menu', W / 2 - 130, 286, 260, 36, 'Abandon to menu', { size: 14.5 });
}

export function drawIntro(ctx, state) {
  // Mission briefing card over the fresh battlefield.
  ctx.fillStyle = 'rgba(2,12,18,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 340, 118, 680, 220, 'rgba(3,22,30,0.97)');
  text(ctx, state.missionName, W / 2, 156, { size: 28, bold: true, align: 'center', color: PALETTE.gold });
  wrapText(ctx, state.introText || '', W / 2 - 290, 192, 580, 21, { size: 15, italic: true, color: PALETTE.ink });
  text(ctx, `Objective: ${state.objectiveText}`, W / 2, 262, { size: 15.5, bold: true, align: 'center', color: '#7fdcff' });
  button(ctx, state, 'intro:begin', W / 2 - 130, 282, 260, 42, 'LIGHT THE LANTERNS', { primary: true, size: 15.5 });
}
