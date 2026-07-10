export type DifficultyType = 'easy' | 'normal' | 'hard';

export interface DifficultyConfig {
  label: string;
  startGold: number;
  startLives: number;
  hpScaleRate: number;
  rewardScaleRate: number;
  spawnIntervalMult: number;
}

export type TowerType = 'blaster' | 'pulse' | 'sniper' | 'frost' | 'chain' | 'poison' | 'beacon';

export interface TowerDef {
  name: string;
  cost: number;
  range: number;
  damage: number;
  cooldown: number;
  splash: number;
  antiAir: boolean;
  color: string;
  desc: string;
  slowFactor?: number;
  slowDuration?: number;
  chainCount?: number;
  chainFalloff?: number;
  chainRange?: number;
  poisonDamage?: number;
  poisonTicks?: number;
  poisonTickInterval?: number;
  maxStacks?: number;
  buffDamageBase?: number;
  buffCooldownBase?: number;
}

export interface Tower {
  id: string;
  col: number;
  row: number;
  type: TowerType;
  level: number;
  cooldownTimer: number;
  totalInvested: number;
  antiAir: boolean;
  color: string;

  // Base & upgraded stats (before aura buffs)
  damage: number;
  range: number;
  cooldown: number;
  splash: number;

  // Specific upgrades
  slowFactor?: number;
  slowDuration?: number;
  chainCount?: number;
  chainFalloff?: number;
  chainRange?: number;
  poisonDamage?: number;
  poisonTicks?: number;
  poisonTickInterval?: number;
  maxStacks?: number;
  buffAuraDamageMult?: number;
  buffAuraCooldownMult?: number;

  // Active modifiers from nearby beacons
  buffDamageMult: number;
  buffCooldownMult: number;
}

export type EnemyType = 'basic' | 'fast' | 'tank' | 'flying' | 'shielded' | 'splitter' | 'splitling' | 'boss';

export interface EnemyDef {
  name: string;
  hp: number;
  shield?: number;
  shieldRegenDelay?: number;
  shieldRegenRate?: number;
  speed: number;
  reward: number;
  leak: number;
  color: string;
  flies?: boolean;
  splitsInto?: EnemyType;
  splitCount?: number;
  enrageThreshold?: number;
  enrageSpeedMult?: number;
  isBoss?: boolean;
}

export interface PoisonEffect {
  damagePerTick: number;
  ticksRemaining: number;
  tickInterval: number;
  timer: number;
}

export type GroundLane = 'A' | 'B';
/** 'F' is the central flying lane. */
export type SpawnLane = GroundLane | 'F';

export interface SpawnOrder {
  type: EnemyType;
  delay: number;
  lane: SpawnLane;
}

export interface Enemy {
  id: string;
  type: EnemyType;
  lane: GroundLane;
  flies: boolean;

  // Current stats
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  speed: number;
  reward: number;
  leak: number;
  color: string;

  // Tracking
  progress: number; // 0 to path length - 1
  x: number;
  y: number;

  // Modifiers / status effects
  slowTimer: number;
  slowFactor: number;
  poisonEffects: PoisonEffect[];
  shieldRegenTimer: number;
  enraged: boolean;
  splitsInto?: EnemyType;
  splitCount?: number;
}

export type ProjectileKind = 'bullet' | 'missile' | 'laser_beam' | 'poison_dart';

export interface Projectile {
  id: string;
  type: ProjectileKind;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  speed: number;
  color: string;
  damage: number;
  splash: number;
  targetEnemyId?: string;

  // Optional payloads
  slowFactor?: number;
  slowDuration?: number;
  poisonDamage?: number;
  poisonTicks?: number;
  poisonTickInterval?: number;
}

export interface EffectVisual {
  id: string;
  type: 'impact' | 'explosion' | 'lightning' | 'airstrike_marker' | 'airstrike_bomb';
  x: number;
  y: number;
  color: string;
  size: number;
  maxSize: number;
  duration: number;
  age: number;
  // Polyline points for lightning arcs
  points?: { x: number; y: number }[];
}

export type AbilityType = 'airstrike' | 'overclock';
