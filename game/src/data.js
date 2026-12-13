// data.js — every static table in LANTERNFALL: terrain, the six hero classes and their
// twelve abilities, the seven wraith kinds and their boss, the five campaign missions,
// level-up upgrades, and the palette. Pure data plus tiny lookup helpers; no game state.

export const W = 1280;
export const H = 480;
export const COLS = 11;
export const ROWS = 8;

// Terrain codes used by the mission map strings below.
//   . stone court      s shrine steps (+1 elevation)   S shrine dais (+2 elevation)
//   r reeds (cover)    L lantern post (light, protect) ~ deep water (impassable)
//   , low court (floods when the tide reaches it)
export const TERRAIN = {
  '.': { name: 'Stone court', elev: 0, passable: true, cover: 0 },
  s: { name: 'Shrine steps', elev: 1, passable: true, cover: 0 },
  S: { name: 'Shrine dais', elev: 2, passable: true, cover: 0 },
  r: { name: 'Reeds', elev: 0, passable: true, cover: 25 },
  L: { name: 'Lantern post', elev: 0, passable: false, cover: 0, lantern: true },
  '~': { name: 'Deep water', elev: -1, passable: false, cover: 0, water: true },
  ',': { name: 'Low court', elev: -1, passable: true, cover: 0, low: true },
};

export const PALETTE = {
  ink: '#eaf6f2',
  dim: '#9fc4bd',
  gold: '#ffc456',
  goldDeep: '#e08a1e',
  teal: '#0e4a5a',
  tealDark: '#062631',
  panel: 'rgba(4, 26, 34, 0.92)',
  panelEdge: 'rgba(255, 196, 86, 0.45)',
  danger: '#ff5d5d',
  good: '#7fe0a8',
  water: '#1b7f9e',
  wraith: '#b7a6ff',
};

// ---------------------------------------------------------------- heroes
// ability.effect drives the resolver in main.js; ability.target is 'enemy' | 'ally' |
// 'self' | 'tile' | 'none'. aoe is a radius in tiles around the target tile.
export const HEROES = [
  {
    id: 'warden', name: 'Warden', title: 'Shield of the Steps',
    hp: 30, move: 3, range: 1, atk: 7, speed: 5,
    color: '#e8b64c', cloak: '#8a5a1d', accent: '#fff0c4', weapon: 'shield',
    blurb: 'Holds the stair. Pushes wraiths into the flood.',
    abilities: [
      { id: 'shieldwall', name: 'Shield Wall', cd: 3, range: 0, aoe: 1, target: 'self',
        effect: 'shieldall', power: 8, icon: 'shield',
        desc: 'You and adjacent allies gain 8 Shield.' },
      { id: 'tidebreak', name: 'Tidebreak Slam', cd: 2, range: 1, aoe: 0, target: 'enemy',
        effect: 'push', power: 5, push: 2, icon: 'wave',
        desc: '5 dmg and push 2 tiles. Into water: +6 and Soaked.' },
    ],
  },
  {
    id: 'lantern', name: 'Lanternbearer', title: 'Keeper of the Light',
    hp: 22, move: 3, range: 2, atk: 5, speed: 7,
    color: '#ffd977', cloak: '#b97a1e', accent: '#fff7d6', weapon: 'lantern',
    blurb: 'Her light radius 3 makes wraiths vulnerable (+2 dmg taken).',
    abilities: [
      { id: 'rekindle', name: 'Rekindle', cd: 3, range: 3, aoe: 0, target: 'ally',
        effect: 'heal', power: 10, icon: 'flame',
        desc: 'Heal an ally 10 and cleanse Burn / Root.' },
      { id: 'flare', name: 'Sun Flare', cd: 3, range: 3, aoe: 1, target: 'tile',
        effect: 'aoe', power: 6, status: 'burn', icon: 'sun',
        desc: '6 dmg in radius 1, sets Burning. Wraiths in light take +2.' },
    ],
  },
  {
    id: 'tidecaller', name: 'Tidecaller', title: 'Voice of the Flood',
    hp: 21, move: 3, range: 3, atk: 6, speed: 6,
    color: '#4fd8e8', cloak: '#146b7d', accent: '#d8fbff', weapon: 'staff',
    blurb: 'Moves the water, and everything standing in it.',
    abilities: [
      { id: 'surge', name: 'Surge', cd: 3, range: 3, aoe: 1, target: 'tile',
        effect: 'aoepush', power: 4, push: 1, icon: 'wave',
        desc: '4 dmg in radius 1 and push all enemies 1 tile outward.' },
      { id: 'undertow', name: 'Undertow', cd: 2, range: 4, aoe: 0, target: 'enemy',
        effect: 'pull', power: 4, push: 2, icon: 'hook',
        desc: 'Pull an enemy 2 tiles toward you, 4 dmg, Soaked.' },
    ],
  },
  {
    id: 'bellringer', name: 'Bellringer', title: 'Toll of the Drowned',
    hp: 24, move: 3, range: 2, atk: 5, speed: 4,
    color: '#c9a6ff', cloak: '#5b3d8f', accent: '#efe4ff', weapon: 'bell',
    blurb: 'One toll stills the whole court.',
    abilities: [
      { id: 'toll', name: 'Great Toll', cd: 4, range: 0, aoe: 2, target: 'self',
        effect: 'aoestun', power: 3, icon: 'bell',
        desc: 'Enemies within 2: 3 dmg and Stunned (lose next turn).' },
      { id: 'chime', name: 'Chime of Mending', cd: 3, range: 0, aoe: 2, target: 'self',
        effect: 'healall', power: 5, icon: 'note',
        desc: 'Allies within 2 heal 5 and gain 4 Shield.' },
    ],
  },
  {
    id: 'netcaster', name: 'Netcaster', title: 'Fisher of Wraiths',
    hp: 23, move: 4, range: 3, atk: 5, speed: 8,
    color: '#7fe0a8', cloak: '#1e6b4a', accent: '#e2ffef', weapon: 'net',
    blurb: 'Roots the fast ones. Drags the rest to the water.',
    abilities: [
      { id: 'castnet', name: 'Cast Net', cd: 2, range: 3, aoe: 0, target: 'enemy',
        effect: 'root', power: 3, icon: 'net',
        desc: '3 dmg and Rooted: cannot move next turn.' },
      { id: 'dragline', name: 'Dragline', cd: 3, range: 4, aoe: 0, target: 'enemy',
        effect: 'pull', power: 5, push: 3, icon: 'hook',
        desc: 'Pull an enemy 3 tiles toward you, 5 dmg.' },
    ],
  },
  {
    id: 'archer', name: 'Ember Archer', title: 'Last Light of the Roof',
    hp: 20, move: 3, range: 4, atk: 6, speed: 9,
    color: '#ff9a5c', cloak: '#8f3d1e', accent: '#ffe9d6', weapon: 'bow',
    blurb: 'High ground: +1 range and +15% hit. Arrows burn.',
    abilities: [
      { id: 'emberrain', name: 'Ember Rain', cd: 3, range: 4, aoe: 1, target: 'tile',
        effect: 'aoe', power: 5, status: 'burn', icon: 'rain',
        desc: '5 dmg in radius 1 and Burning for 2 rounds.' },
      { id: 'piercing', name: 'Piercing Flare', cd: 2, range: 5, aoe: 0, target: 'enemy',
        effect: 'snipe', power: 9, status: 'burn', icon: 'arrow',
        desc: '9 dmg, always hits, sets Burning. Needs line of sight.' },
    ],
  },
];

export const heroById = (id) => HEROES.find((h) => h.id === id);

// ---------------------------------------------------------------- enemies
export const ENEMIES = [
  { id: 'thrall', name: 'Drowned Thrall', hp: 14, move: 3, range: 1, atk: 5, speed: 4,
    color: '#7fb8c9', cloak: '#274b5c', shape: 'thrall',
    blurb: 'Shambles straight at the nearest hero.' },
  { id: 'lurker', name: 'Reed Lurker', hp: 12, move: 4, range: 1, atk: 7, speed: 8,
    color: '#5fd68a', cloak: '#14532d', shape: 'lurker',
    blurb: 'Fast. Strikes harder from the reeds (+3).' },
  { id: 'spitter', name: 'Silt Spitter', hp: 11, move: 2, range: 3, atk: 4, speed: 5,
    color: '#a8e063', cloak: '#3d5c1e', shape: 'spitter',
    blurb: 'Spits silt from range: Soaked (-20% hit).' },
  { id: 'eater', name: 'Lantern Eater', hp: 16, move: 3, range: 1, atk: 6, speed: 6,
    color: '#ffb84c', cloak: '#6b4210', shape: 'eater',
    blurb: 'Ignores heroes. Eats lantern posts to darken the court.' },
  { id: 'bellwraith', name: 'Bell Wraith', hp: 15, move: 3, range: 2, atk: 4, speed: 6,
    color: '#c9a6ff', cloak: '#3d2a6b', shape: 'wraith',
    blurb: 'Its toll can Stun a hero for a turn.' },
  { id: 'acolyte', name: 'Cantor Acolyte', hp: 13, move: 2, range: 3, atk: 4, speed: 5,
    color: '#e8e3ff', cloak: '#4a4470', shape: 'acolyte',
    blurb: 'Shields other wraiths and raises Thralls.' },
  { id: 'revenant', name: 'Tide Revenant', hp: 20, move: 4, range: 1, atk: 6, speed: 7,
    color: '#4fd8e8', cloak: '#0e4a5a', shape: 'revenant',
    blurb: 'Charges in a line and shoves heroes toward the water.' },
  { id: 'cantor', name: 'THE DROWNED CANTOR', hp: 64, move: 2, range: 3, atk: 8, speed: 6,
    color: '#ffd977', cloak: '#241a4d', shape: 'boss', boss: true,
    blurb: 'Boss. Flood hymn: area blast, summons, and the tide obeys him.' },
];

export const enemyById = (id) => ENEMIES.find((e) => e.id === id);

// ---------------------------------------------------------------- missions
// Map strings are ROWS lines of COLS terrain codes. spawns: [kindId, x, y].
export const MISSIONS = [
  {
    id: 1, name: 'I. First Water', objective: 'defeat', objectiveText: 'Defeat every wraith',
    intro: 'The river took the lower court at dusk. Light the posts, hold the steps, and do not let the dark learn your names.',
    map: [
      '~~,,....rr~',
      '~,,,..L..r~',
      ',,...ss...~',
      ',..L.sS..L,',
      ',,...ss...,',
      '~r,..L....~',
      '~rr,,,....~',
      '~~,,,,..rr~',
    ],
    heroes: [[1, 3], [2, 4], [1, 2], [2, 3], [1, 5], [3, 3]],
    enemies: [['thrall', 8, 2], ['thrall', 9, 4], ['lurker', 8, 5], ['spitter', 9, 2], ['thrall', 7, 6]],
    tideStart: 2,
  },
  {
    id: 2, name: 'II. The Eaters', objective: 'protect', objectiveText: 'Protect the lanterns — at least 2 must survive',
    intro: 'Something out in the reeds is hungry for light itself. If the posts go dark, the court is theirs.',
    map: [
      '~rr,,,..rr~',
      'r,..L..,..r',
      ',...ss...,~',
      ',.L.sS..L.,',
      ',...ss...,~',
      'r,..L..,..r',
      '~rr,,,..rr~',
      '~~,,,,,,,~~',
    ],
    heroes: [[2, 3], [3, 4], [2, 2], [3, 3], [2, 5], [4, 3]],
    enemies: [['eater', 9, 1], ['eater', 9, 5], ['thrall', 8, 3], ['lurker', 7, 0], ['spitter', 10, 3], ['thrall', 8, 6]],
    tideStart: 2,
  },
  {
    id: 3, name: 'III. The Bell Under Water', objective: 'defeat', objectiveText: 'Defeat every wraith',
    intro: 'A bell tolls beneath the flood, and every toll calls more of them up the steps. Answer it with your own.',
    map: [
      '~~rr,,..rr~',
      '~r,..L...r~',
      ',,..sss..,~',
      ',.L.sSs.L.,',
      ',,..sss..,~',
      '~r,..L...r~',
      '~rr,,,...r~',
      '~~,,,,.rr~~'.slice(0, 11),
    ],
    heroes: [[1, 3], [2, 4], [2, 2], [3, 3], [1, 5], [4, 2]],
    enemies: [['bellwraith', 8, 2], ['acolyte', 9, 4], ['thrall', 7, 3], ['revenant', 8, 5], ['lurker', 6, 1], ['spitter', 9, 6], ['thrall', 7, 6]],
    tideStart: 1,
  },
  {
    id: 4, name: 'IV. Hold the Dais', objective: 'survive', objectiveText: 'Survive 6 rounds', surviveRounds: 6,
    intro: 'Dawn is six tolls away. The tide will take the low court first — be standing somewhere higher when it does.',
    map: [
      '~~~,,,,,~~~'.slice(0, 11),
      '~rr,,L,,rr~',
      'r,,.sss.,,r',
      ',.L.sSs.L.,',
      'r,,.sss.,,r',
      '~rr,,L,,rr~',
      '~~,,,,,,,~~'.slice(0, 11),
      '~~~,,,,,~~~'.slice(0, 11),
    ],
    heroes: [[3, 3], [4, 4], [3, 2], [5, 3], [3, 5], [6, 2]],
    enemies: [['thrall', 9, 2], ['revenant', 9, 5], ['eater', 8, 3], ['bellwraith', 10, 4], ['lurker', 1, 1], ['spitter', 9, 1]],
    tideStart: 1, reinforcements: true,
  },
  {
    id: 5, name: 'V. The Drowned Cantor', objective: 'boss', objectiveText: 'Silence the Drowned Cantor',
    intro: 'He sang the river into the shrine. Tonight the choir answers — with lanterns lit and the tide turned against him.',
    map: [
      '~~rr,,,rr~~'.slice(0, 11),
      '~r,,.L.,,r~',
      ',,..sss..,~',
      ',.L.sSs.L.,',
      ',,..sss..,~',
      '~r,,.L.,,r~',
      '~rr,,,,rr~~'.slice(0, 11),
      '~~~,,,,,~~~'.slice(0, 11),
    ],
    heroes: [[1, 3], [2, 4], [2, 2], [3, 3], [1, 5], [4, 3]],
    enemies: [['cantor', 8, 3], ['acolyte', 9, 2], ['bellwraith', 9, 5], ['revenant', 7, 5], ['eater', 7, 1], ['thrall', 6, 3]],
    tideStart: 1,
  },
];

// Level-up choices offered between campaign missions (pick 1 of 3).
export const UPGRADES = [
  { id: 'vigor', name: 'Vigor of the Court', desc: 'Every hero +4 max HP and heal 4.' },
  { id: 'swift', name: 'Reed-Swift Boots', desc: 'Every hero +1 Move.' },
  { id: 'bright', name: 'Brighter Oil', desc: 'Lantern light radius +1 for posts and the Lanternbearer.' },
  { id: 'keen', name: 'Keen Eyes', desc: 'Every hero +10% hit chance.' },
  { id: 'heavy', name: 'Heavy Hands', desc: 'Every hero +1 Attack.' },
  { id: 'ward', name: 'Warding Salt', desc: 'Heroes start each battle with 6 Shield.' },
];

export const STATUS_INFO = {
  burn: { label: 'Burning', short: 'BRN', color: '#ff9a5c', desc: 'Takes 3 damage at round start.' },
  soak: { label: 'Soaked', short: 'SOK', color: '#4fd8e8', desc: '-20% hit chance.' },
  stun: { label: 'Stunned', short: 'STN', color: '#ffd977', desc: 'Loses the next turn.' },
  root: { label: 'Rooted', short: 'ROT', color: '#7fe0a8', desc: 'Cannot move next turn.' },
  shield: { label: 'Shielded', short: 'SHD', color: '#eaf6f2', desc: 'Shield absorbs damage first.' },
};

export const HOW_TO = [
  'Click a hero, then a glowing tile to move. Click a wraith in red range to attack.',
  'Keys 1-4: Attack / Ability / Ability / Wait.  Tab cycles heroes.  Space ends turn.',
  'LANTERN LIGHT weakens wraiths: they take +2 damage and hit worse inside the gold pools.',
  'THE TIDE rises each round. Tiles marked with a wave flood next round — get off them!',
  'Push and pull wraiths into deep water for bonus damage. Reeds give cover; steps give range.',
  'Red arrows forecast each wraith\u2019s next target. Plan around them.',
];
