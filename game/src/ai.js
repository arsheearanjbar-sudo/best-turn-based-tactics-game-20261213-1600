// ai.js — wraith brains. Two jobs: (1) forecast intents during the player phase so
// red arrows can warn where each wraith will strike, and (2) plan each wraith's
// actual turn (move path + action) during the enemy phase. Planning only — main.js
// executes plans with animation, so the forecast and the deed share one logic.

import { manhattan, movementRange, inAttackRange, effectiveRange, lightAt, terrainAt } from './board.js';

export const livingHeroes = (state) => state.units.filter((u) => u.side === 'hero' && u.hp > 0);
export const livingEnemies = (state) => state.units.filter((u) => u.side === 'enemy' && u.hp > 0);

/** Score a hero as a target: weak, close, and standing in the dark are tempting. */
function heroScore(state, enemy, hero) {
  let score = 100 - manhattan(enemy.x, enemy.y, hero.x, hero.y) * 7;
  score += (1 - hero.hp / hero.maxHp) * 34;          // finish the wounded
  if (lightAt(state, hero.x, hero.y) === 0) score += 10; // prefer the dark
  if (terrainAt(state, hero.x, hero.y).cover) score -= 8;
  return score;
}

export function pickHeroTarget(state, enemy) {
  const heroes = livingHeroes(state);
  if (!heroes.length) return null;
  return heroes.reduce((a, b) => (heroScore(state, enemy, b) > heroScore(state, enemy, a) ? b : a));
}

export function pickLanternTarget(state, enemy) {
  const lit = state.lanterns.filter((l) => l.hp > 0);
  if (!lit.length) return null;
  return lit.reduce((a, b) =>
    manhattan(enemy.x, enemy.y, b.x, b.y) < manhattan(enemy.x, enemy.y, a.x, a.y) ? b : a);
}

/**
 * The intent forecast shown to the player: where this wraith means to go and what
 * it means to hit. kind: 'attack' | 'lantern' | 'summon' | 'blast' | 'move' | 'stunned'.
 */
export function computeIntent(state, enemy) {
  if (enemy.hp <= 0) return null;
  if (enemy.status.stun > 0) {
    return { enemyId: enemy.id, kind: 'stunned', tx: enemy.x, ty: enemy.y, dmg: 0, label: 'Stunned' };
  }
  if (enemy.kind === 'eater') {
    const lantern = pickLanternTarget(state, enemy);
    if (lantern) {
      return { enemyId: enemy.id, kind: 'lantern', tx: lantern.x, ty: lantern.y,
        dmg: enemy.atk, label: `Eats lantern ${enemy.atk}` };
    }
  }
  if (enemy.kind === 'cantor' && state.round % 3 === 0) {
    const hero = pickHeroTarget(state, enemy);
    if (hero) {
      return { enemyId: enemy.id, kind: 'blast', tx: hero.x, ty: hero.y,
        dmg: 7, label: 'Flood Hymn 7 AoE' };
    }
  }
  if (enemy.kind === 'acolyte' && enemy.cd[0] <= 0 && livingEnemies(state).length < 9) {
    return { enemyId: enemy.id, kind: 'summon', tx: enemy.x, ty: enemy.y, dmg: 0, label: 'Raises a Thrall' };
  }
  const hero = pickHeroTarget(state, enemy);
  if (!hero) return null;
  const canReach = canAttackAfterMove(state, enemy, hero.x, hero.y);
  return {
    enemyId: enemy.id,
    kind: canReach ? 'attack' : 'move',
    tx: hero.x, ty: hero.y,
    dmg: enemy.atk + (enemy.kind === 'lurker' ? 3 : 0),
    label: canReach ? `${enemy.atk}${enemy.kind === 'lurker' ? '+3' : ''} dmg` : 'Advancing',
    targetId: hero.id,
  };
}

export function computeAllIntents(state) {
  return livingEnemies(state).map((e) => computeIntent(state, e)).filter(Boolean);
}

/** Could this unit move (within budget) to a tile from which it can attack tx,ty? */
export function canAttackAfterMove(state, unit, tx, ty) {
  if (inAttackRange(state, unit, tx, ty)) return true;
  const range = movementRange(state, unit);
  const ghost = { ...unit };
  for (const node of range.values()) {
    ghost.x = node.x; ghost.y = node.y;
    if (inAttackRange(state, ghost, tx, ty)) return true;
  }
  return false;
}

/**
 * Plan one wraith's turn. Returns { path, action } where action is one of
 * {type:'attack', target} {type:'lantern', lantern} {type:'summon'}
 * {type:'shieldAlly', target} {type:'blast', tx, ty} {type:'wait'}.
 * Movement prefers tiles that enable the attack, avoid lantern light, and keep
 * ranged wraiths at their preferred distance.
 */
export function planEnemyTurn(state, enemy) {
  if (enemy.status.stun > 0) return { path: null, action: { type: 'wait', reason: 'stunned' } };

  // The Cantor's hymn every third round; he summons when the choir thins.
  if (enemy.kind === 'cantor') {
    if (state.round % 3 === 0) {
      const hero = pickHeroTarget(state, enemy);
      if (hero) return { path: null, action: { type: 'blast', tx: hero.x, ty: hero.y, power: 7 } };
    }
    if (enemy.cd[0] <= 0 && livingEnemies(state).length <= 3) {
      return { path: null, action: { type: 'summon', kind: 'thrall', count: 2 } };
    }
  }
  if (enemy.kind === 'acolyte') {
    if (enemy.cd[0] <= 0 && livingEnemies(state).length < 9 && state.round > 1) {
      return { path: null, action: { type: 'summon', kind: 'thrall', count: 1 } };
    }
    const hurt = livingEnemies(state)
      .filter((e) => e !== enemy && e.status.shield <= 0 && manhattan(enemy.x, enemy.y, e.x, e.y) <= 3)
      .sort((a, b) => a.hp - b.hp)[0];
    if (hurt && enemy.cd[1] <= 0 && state.round % 2 === 0) {
      return { path: null, action: { type: 'shieldAlly', target: hurt, power: 6 } };
    }
  }

  // Lantern Eaters go for the posts.
  let goal = null;
  let lanternGoal = null;
  if (enemy.kind === 'eater') {
    lanternGoal = pickLanternTarget(state, enemy);
    if (!lanternGoal) goal = pickHeroTarget(state, enemy);
  } else {
    goal = pickHeroTarget(state, enemy);
  }
  if (!goal && !lanternGoal) return { path: null, action: { type: 'wait' } };
  const gx = lanternGoal ? lanternGoal.x : goal.x;
  const gy = lanternGoal ? lanternGoal.y : goal.y;

  // Choose the destination tile.
  const range = movementRange(state, enemy);
  const ghost = { ...enemy };
  let bestNode = range.get(`${enemy.x},${enemy.y}`) || { x: enemy.x, y: enemy.y, cost: 0, path: [{ x: enemy.x, y: enemy.y }] };
  let bestScore = -Infinity;
  for (const node of range.values()) {
    ghost.x = node.x; ghost.y = node.y;
    const dist = manhattan(node.x, node.y, gx, gy);
    const canHit = lanternGoal
      ? dist === 1
      : inAttackRange(state, ghost, gx, gy);
    let score = -dist * 10 - node.cost * 0.4;
    if (canHit) score += 120;
    // Wraiths shun the light unless they must cross it to strike.
    score -= lightAt(state, node.x, node.y) * (canHit ? 3 : 14);
    if (terrainAt(state, node.x, node.y).cover) score += 6;
    if (terrainAt(state, node.x, node.y).low) score -= 18; // the tide is coming
    // Ranged wraiths keep their distance once in range.
    if (enemy.range > 1 && canHit) score += Math.min(dist, effectiveRange(state, ghost)) * 2;
    // Lurkers love striking out of the reeds.
    if (enemy.kind === 'lurker' && terrainAt(state, node.x, node.y).cover && canHit) score += 16;
    if (score > bestScore) { bestScore = score; bestNode = node; }
  }

  const path = bestNode.path.length > 1 ? bestNode.path : null;
  ghost.x = bestNode.x; ghost.y = bestNode.y;
  if (lanternGoal && manhattan(bestNode.x, bestNode.y, gx, gy) === 1) {
    return { path, action: { type: 'lantern', lantern: lanternGoal } };
  }
  if (goal && inAttackRange(state, ghost, goal.x, goal.y)) {
    return { path, action: { type: 'attack', target: goal } };
  }
  return { path, action: { type: 'wait', reason: 'advance' } };
}
