// shots.js — deterministic screenshot scenes for LANTERNFALL, selected with
// ?shot=cover|ability|tide|campaign&seed=1. Each scene builds a rich, frozen
// mid-battle (or campaign) state synchronously: no animation, no randomness,
// so the four dossier screenshots always show the game's signature systems —
// lantern light, tide telegraphs, intent arrows, AoE targeting and forecasts.

import { UPGRADES } from './data.js';
import { key, tilesFloodingBy, tileToScreen } from './board.js';

function place(state, kind, x, y, hpFrac = 1) {
  const unit = state.units.find((u) => u.kind === kind);
  if (!unit) return null;
  unit.x = x;
  unit.y = y;
  unit.hp = Math.max(1, Math.round(unit.maxHp * hpFrac));
  return unit;
}

function staticFloater(state, x, y, text, color, size = 20) {
  const c = tileToScreen(x, y);
  state.floaters.push({ x: c.x, y: c.y - 78, text, color, size, t: 0.32, life: 10 });
}

function freezeHud(state) {
  state.mouse = { x: -99, y: -99 };
  state.showIntro = false;
  state.phase = 'player';
  state.busy = false;
}

function coverScene(api) {
  const { state, startMission, refreshDerived, log } = api;
  startMission(2); // III. The Bell Under Water
  state.round = 3;
  state.tideLevel = 3;
  // Heroes advanced onto the steps, mid-fight.
  const warden = place(state, 'warden', 4, 3, 0.82);
  place(state, 'lantern', 3, 4, 0.95);
  place(state, 'tidecaller', 2, 2, 0.76);
  place(state, 'bellringer', 3, 3, 1);
  place(state, 'netcaster', 3, 5, 0.88);
  const archer = place(state, 'archer', 5, 2, 0.9);
  archer.status.shield = 6;
  warden.status.shield = 8;
  // Wraiths pressing in, several inside the lantern light.
  const thrall = place(state, 'thrall', 5, 3, 0.57);
  thrall.status.soak = 1;
  place(state, 'bellwraith', 7, 2, 0.8);
  place(state, 'acolyte', 9, 4, 1);
  const revenant = place(state, 'revenant', 7, 4, 0.65);
  revenant.status.burn = 2;
  place(state, 'lurker', 6, 5, 0.75);
  place(state, 'spitter', 9, 6, 1);
  const secondThrall = state.units.filter((u) => u.kind === 'thrall')[1];
  if (secondThrall) { secondThrall.x = 7; secondThrall.y = 6; secondThrall.hp = 9; }
  state.selectedId = warden.id;
  state.hover = { x: 5, y: 3 };
  state.cursor = { x: 5, y: 3 };
  state.flooded = new Set(tilesFloodingBy(state, 3).map((t) => key(t.x, t.y)));
  state.floodNext = new Set(
    tilesFloodingBy(state, 4).map((t) => key(t.x, t.y)).filter((k) => !state.flooded.has(k)),
  );
  log('Warden holds the steps — wraiths in the light take +2 damage.');
  refreshDerived();
  state.forecast = null; // the cover plate carries the title instead
  staticFloater(state, 7, 4, '-9 CRIT!', '#ffd977', 23);
  staticFloater(state, 6, 5, 'ROOTED', '#7fe0a8', 16);
  freezeHud(state);
}

function abilityScene(api) {
  const { state, startMission, refreshDerived, log } = api;
  startMission(4); // V. The Drowned Cantor
  state.round = 4;
  state.tideLevel = 3;
  place(state, 'warden', 4, 3, 0.7);
  const lantern = place(state, 'lantern', 5, 3, 0.86);
  place(state, 'tidecaller', 3, 2, 0.81);
  place(state, 'bellringer', 4, 4, 0.92);
  place(state, 'netcaster', 3, 5, 0.74);
  place(state, 'archer', 5, 2, 1);
  const boss = place(state, 'cantor', 8, 3, 0.62);
  boss.status.burn = 2;
  place(state, 'acolyte', 9, 2, 0.85);
  place(state, 'bellwraith', 9, 5, 0.73);
  const revenant = place(state, 'revenant', 7, 4, 0.8);
  revenant.status.soak = 1;
  place(state, 'eater', 7, 1, 0.9);
  const thrall = place(state, 'thrall', 7, 3, 0.64);
  thrall.status.root = 1;
  lantern.cd[0] = 1;
  state.selectedId = lantern.id;
  state.targeting = 1; // Sun Flare
  state.hover = { x: 7, y: 3 };
  state.cursor = { x: 7, y: 3 };
  state.flooded = new Set(tilesFloodingBy(state, 3).map((t) => key(t.x, t.y)));
  state.floodNext = new Set(
    tilesFloodingBy(state, 4).map((t) => key(t.x, t.y)).filter((k) => !state.flooded.has(k)),
  );
  log('Lanternbearer aims Sun Flare at the Cantor\u2019s choir.');
  refreshDerived();
  const c = tileToScreen(7, 3);
  state.forecast = {
    x: c.x, y: c.y, px: 208, py: 316,
    title: 'Sun Flare → 3 wraiths',
    lines: [
      ['Damage', '6 (+2 in light)'],
      ['Sets', 'Burning 2 rounds'],
      ['Cantor HP after', `${Math.ceil(boss.hp) - 8}/${boss.maxHp}`],
      ['Note', 'Thrall + Revenant also caught'],
    ],
  };
  staticFloater(state, 8, 3, 'BURN -3', '#ff9a5c', 17);
  freezeHud(state);
}

function tideScene(api) {
  const { state, startMission, refreshDerived, log } = api;
  startMission(4); // V. The Drowned Cantor, late rounds
  state.round = 6;
  state.tideLevel = 5;
  place(state, 'warden', 5, 4, 0.55);
  place(state, 'lantern', 4, 3, 0.68);
  const tidecaller = place(state, 'tidecaller', 3, 3, 0.9);
  place(state, 'bellringer', 5, 3, 0.79);
  place(state, 'netcaster', 2, 5, 0.61);
  const archer = place(state, 'archer', 6, 2, 0.85);
  archer.status.shield = 5;
  const boss = place(state, 'cantor', 8, 3, 0.44);
  boss.status.burn = 1;
  place(state, 'acolyte', 9, 4, 0.54);
  const bellwraith = place(state, 'bellwraith', 7, 5, 0.67);
  bellwraith.status.stun = 1;
  place(state, 'revenant', 7, 2, 0.5);
  place(state, 'eater', 6, 5, 0.72);
  const thrall = place(state, 'thrall', 6, 3, 0.43);
  thrall.status.soak = 2;
  // One lantern already eaten: the court is darker on the east side.
  const east = state.lanterns.find((l) => l.x === 8 && l.y === 3)
    || state.lanterns[state.lanterns.length - 1];
  if (east) east.hp = 0;
  state.flooded = new Set(tilesFloodingBy(state, 5).map((t) => key(t.x, t.y)));
  state.floodNext = new Set(
    tilesFloodingBy(state, 6).map((t) => key(t.x, t.y)).filter((k) => !state.flooded.has(k)),
  );
  state.selectedId = tidecaller.id;
  state.targeting = 0; // Surge
  state.hover = { x: 6, y: 3 };
  state.cursor = { x: 6, y: 3 };
  state.banner = { text: 'ROUND 6 — THE TIDE RISES', sub: 'Marked tiles flood next round. Get to high ground!', t: 2, life: 10 };
  log('The tide floods the low court — the Cantor is cornered in the light.');
  refreshDerived();
  const c = tileToScreen(6, 3);
  state.forecast = {
    x: c.x, y: c.y, px: 208, py: 316,
    title: 'Surge → Drowned Thrall',
    lines: [
      ['Damage', '4 + push 1'],
      ['Into deep water', '+6 and Soaked'],
      ['Thrall HP', `${Math.ceil(thrall.hp)}/${thrall.maxHp}`],
    ],
  };
  staticFloater(state, 6, 3, 'FLOODED -4', '#7fdcff', 18);
  staticFloater(state, 8, 3, '-11 CRIT!', '#ffd977', 23);
  staticFloater(state, 7, 5, 'STUNNED', '#ffd977', 16);
  freezeHud(state);
}

function campaignScene(api) {
  const { state } = api;
  state.screen = 'campaign';
  state.mode = 'campaign';
  state.campaignProgress = 2;
  state.level = 3;
  state.xp = 200;
  state.upgradesOwned = ['Brighter Oil'];
  state.mods.light = 1;
  state.pendingUpgrade = [
    UPGRADES.find((u) => u.id === 'vigor'),
    UPGRADES.find((u) => u.id === 'swift'),
    UPGRADES.find((u) => u.id === 'heavy'),
  ];
  state.mouse = { x: -99, y: -99 };
}

export function applyShot(name, api) {
  if (name === 'cover') coverScene(api);
  else if (name === 'ability') abilityScene(api);
  else if (name === 'tide') tideScene(api);
  else if (name === 'campaign') campaignScene(api);
  else coverScene(api);
}
