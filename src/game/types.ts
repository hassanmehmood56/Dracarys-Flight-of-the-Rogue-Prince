export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type BattlePhase = 'stepstones' | 'transition' | 'vhagar' | 'endless';

export type VhagarAttackKind = 'idle' | 'inferno' | 'lunge' | 'tempest';

export type AttackSubPhase = 'windup' | 'active' | 'recover';

export type EnemyKind = 'ship' | 'ballista';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  bank: number;
  hp: number;
  maxHp: number;
  rallyHp: number;
  stamina: number;
  maxStamina: number;
  rallyStamina: number;
  overheated: boolean;
  firing: boolean;
  jawOpen: number;
  neckCurve: number;
  wingPhase: number;
  tailPhase: number;
  invulnTimer: number;
  hitFlash: number;
  screechCooldown: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  baseY: number;
  vx: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  burnLevel: number;
  hitFlash: number;
  attackTimer: number;
  aimAngle: number;
  telegraphTimer: number;
  hasFiredInTelegraph: boolean;
  bobPhase: number;
  dying: boolean;
  dyingTimer: number;
  scored: boolean;
  sailTint: string;
}

export type ProjectileKind = 'arrow' | 'bolt' | 'ember' | 'shockwave';

export interface Projectile {
  id: number;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  angle: number;
  life: number;
  maxLife: number;
  hitPlayer: boolean;
}

export interface Pickup {
  id: number;
  x: number;
  y: number;
  vy: number;
  healAmount: number;
  bobPhase: number;
  life: number;
}

export interface VhagarState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  hp: number;
  maxHp: number;
  rallyHp: number;
  wingPhase: number;
  tailPhase: number;
  jawOpen: number;
  throatGlow: number;
  hitFlash: number;
  attack: VhagarAttackKind;
  subPhase: AttackSubPhase;
  phaseTimer: number;
  attackCooldown: number;
  lastAttack: VhagarAttackKind;
  fireAngle: number;
  breathActive: boolean;
  lungeDir: number;
  dying: boolean;
  dyingTimer: number;
  splashed: boolean;
  roarCount: number;
  scale: number;
  waveIndex: number;
}

export interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export interface Particle {
  active: boolean;
  kind: 'fire' | 'smoke' | 'spark' | 'splinter' | 'ash' | 'splash' | 'ring' | 'rain' | 'heal' | 'vhagarFire';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
  rotation: number;
  vRot: number;
}

export interface RunSummary {
  mode: 'victory' | 'defeat';
  score: number;
  highScore: number;
  isNewBest: boolean;
  phase: BattlePhase;
  shipsBurned: number;
  ballistasBurned: number;
  clearTimeSec: number;
  bossHpPercentLeft: number;
  damageTaken: number;
  vhagarDefeatedCount: number;
}

export interface HudSnapshot {
  mode: GameMode;
  phase: BattlePhase;
  score: number;
  highScore: number;
  bossActive: boolean;
  bossWave: number;
  bossBannerText: string;
  bossBannerVisible: boolean;
  phaseBannerText: string;
  phaseBannerVisible: boolean;
  muted: boolean;
  summary: RunSummary | null;
  endlessActive: boolean;
  isTouchDevice: boolean;
}

export interface GameRulesConfig {
  bossTriggerScore: number;
  playerMaxHp: number;
  playerMaxStamina: number;
  staminaDrainPerSec: number;
  staminaRegenPerSec: number;
  overheatRegenMultiplier: number;
  overheatClearRatio: number;
  shipScore: number;
  ballistaScore: number;
  vhagarDefeatBonus: number;
  pickupDropChance: number;
  pickupHealAmount: number;
  vhagarBaseHp: number;
  vhagarSizeRatio: number;
}

export const GAME_CONFIG: GameRulesConfig = {
  bossTriggerScore: 500,
  playerMaxHp: 100,
  playerMaxStamina: 100,
  staminaDrainPerSec: 34,
  staminaRegenPerSec: 28,
  overheatRegenMultiplier: 0.72,
  overheatClearRatio: 0.25,
  shipScore: 50,
  ballistaScore: 75,
  vhagarDefeatBonus: 1000,
  pickupDropChance: 0.28,
  pickupHealAmount: 22,
  vhagarBaseHp: 1000,
  vhagarSizeRatio: 2.5,
};

export const HIGH_SCORE_STORAGE_KEY = 'caraxes_high_score_v1';
export const MUTE_STORAGE_KEY = 'caraxes_muted_v1';
