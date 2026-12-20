import {
  GAME_CONFIG,
  type BattlePhase,
  type GameRulesConfig,
  type VhagarAttackKind,
  type VhagarState,
} from './types';

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

export function stepStamina(
  stamina: number,
  maxStamina: number,
  overheated: boolean,
  wantsFire: boolean,
  dt: number,
  config: GameRulesConfig = GAME_CONFIG,
): { stamina: number; overheated: boolean; firing: boolean } {
  const canFire = wantsFire && !overheated && stamina > 0.5;
  if (canFire) {
    const next = Math.max(0, stamina - config.staminaDrainPerSec * dt);
    const nextOverheated = next <= 0.01;
    return {
      stamina: next,
      overheated: nextOverheated,
      firing: true,
    };
  }

  const regenRate = overheated
    ? config.staminaRegenPerSec * config.overheatRegenMultiplier
    : config.staminaRegenPerSec;
  const next = Math.min(maxStamina, stamina + regenRate * dt);
  const nextOverheated = overheated && next < maxStamina * config.overheatClearRatio;
  return {
    stamina: next,
    overheated: nextOverheated,
    firing: false,
  };
}

export function shouldTriggerBossPhase(
  score: number,
  phase: BattlePhase,
  endlessActive: boolean,
  config: GameRulesConfig = GAME_CONFIG,
): boolean {
  if (phase !== 'stepstones' || endlessActive) return false;
  return score >= config.bossTriggerScore;
}

export function computeFireConeHit(
  originX: number,
  originY: number,
  aimAngle: number,
  range: number,
  halfSpreadRad: number,
  targetX: number,
  targetY: number,
  targetRadius: number,
): boolean {
  const dx = targetX - originX;
  const dy = targetY - originY;
  const distSq = dx * dx + dy * dy;
  const maxDist = range + targetRadius;
  if (distSq > maxDist * maxDist) return false;
  const dist = Math.sqrt(distSq);
  if (dist < targetRadius * 0.9) return true;

  const dirX = Math.cos(aimAngle);
  const dirY = Math.sin(aimAngle);
  const proj = dx * dirX + dy * dirY;
  if (proj < -targetRadius * 0.4 || proj > range + targetRadius) return false;

  const coneHalfWidth = Math.max(14, Math.tan(halfSpreadRad) * Math.max(0, proj)) + targetRadius;
  const perp = Math.abs(-dx * dirY + dy * dirX);
  return perp <= coneHalfWidth;
}

export function circleIntersects(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
}

export function pickNextVhagarAttack(
  lastAttack: VhagarAttackKind,
  hpRatio: number,
  rng: () => number = Math.random,
): Exclude<VhagarAttackKind, 'idle'> {
  const candidates: Array<{ kind: Exclude<VhagarAttackKind, 'idle'>; weight: number }> = [
    { kind: 'inferno', weight: lastAttack === 'inferno' ? 0.25 : hpRatio < 0.45 ? 1.5 : 1.2 },
    { kind: 'lunge', weight: lastAttack === 'lunge' ? 0.2 : 1.0 },
    { kind: 'tempest', weight: lastAttack === 'tempest' ? 0.2 : hpRatio < 0.6 ? 1.15 : 0.9 },
  ];

  const total = candidates.reduce((sum, c) => sum + c.weight, 0);
  let pick = clamp(rng(), 0, 0.9999) * total;
  for (const c of candidates) {
    pick -= c.weight;
    if (pick <= 0) return c.kind;
  }
  return 'inferno';
}

export function computeStepstonesDifficulty(score: number, elapsedSec: number, endlessWave: number) {
  const progress = clamp(score / GAME_CONFIG.bossTriggerScore, 0, 1);
  const timeFactor = clamp(elapsedSec / 60, 0, 1);
  const endlessBoost = Math.max(0, endlessWave - 1);
  return {
    shipSpawnInterval: Math.max(1.5, 3.6 - progress * 1.1 - timeFactor * 0.4 - endlessBoost * 0.25),
    ballistaSpawnInterval: Math.max(2.9, 5.8 - progress * 1.4 - timeFactor * 0.5 - endlessBoost * 0.35),
    arrowVolleyCount: progress > 0.55 || endlessBoost > 0 ? 3 : 2,
    projectileSpeedScale: 1 + progress * 0.22 + endlessBoost * 0.12,
    maxConcurrentEnemies: Math.min(7, 4 + Math.floor(progress * 2) + endlessBoost),
  };
}

export function updateHighScore(currentScore: number, storedHighScore: number): {
  highScore: number;
  isNewBest: boolean;
} {
  const rounded = Math.max(0, Math.round(currentScore));
  const best = Math.max(0, Math.round(storedHighScore));
  if (rounded > best) {
    return { highScore: rounded, isNewBest: true };
  }
  return { highScore: best, isNewBest: false };
}

export function computeVhagarHp(waveIndex: number, config: GameRulesConfig = GAME_CONFIG): number {
  const extraWaves = Math.max(0, waveIndex - 1);
  return Math.round(config.vhagarBaseHp * (1 + extraWaves * 0.35));
}

export function createInitialVhagar(worldW: number, worldH: number, waveIndex = 1): VhagarState {
  const maxHp = computeVhagarHp(waveIndex);
  return {
    active: false,
    x: worldW + 260,
    y: worldH * 0.36,
    vx: 0,
    vy: 0,
    targetX: worldW * 0.77,
    targetY: worldH * 0.38,
    hp: maxHp,
    maxHp,
    rallyHp: maxHp,
    wingPhase: 0,
    tailPhase: 0,
    jawOpen: 0,
    throatGlow: 0,
    hitFlash: 0,
    attack: 'idle',
    subPhase: 'windup',
    phaseTimer: 0,
    attackCooldown: 1.9,
    lastAttack: 'idle',
    fireAngle: Math.PI,
    breathActive: false,
    lungeDir: -1,
    dying: false,
    dyingTimer: 0,
    splashed: false,
    roarCount: 0,
    scale: GAME_CONFIG.vhagarSizeRatio,
    waveIndex,
  };
}

export function formatBossHpLabel(hp: number, maxHp: number): string {
  const safeMax = Math.max(1, maxHp);
  const pct = Math.max(0, Math.min(100, Math.round((hp / safeMax) * 100)));
  return `${Math.max(0, Math.round(hp))} / ${Math.round(safeMax)} (${pct}%)`;
}

export function shouldDropPickup(rng: () => number = Math.random, playerHpRatio = 1): boolean {
  const desperateBonus = playerHpRatio < 0.45 ? 0.16 : 0;
  return rng() < GAME_CONFIG.pickupDropChance + desperateBonus;
}
