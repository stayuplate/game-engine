export const ARENA_WIDTH = 1400;
export const ARENA_HEIGHT = 960;
export const VIEW_WIDTH = 720;
export const VIEW_HEIGHT = 460;

export type ArenaEnemyKind = 'swarmer' | 'charger' | 'splitter' | 'turret' | 'boss';

export interface ArenaEnemyDef {
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  xp: number;
  score: number;
  color: string;
}

export const ENEMY_TYPES: Record<ArenaEnemyKind, ArenaEnemyDef> = {
  swarmer: { hp: 24, speed: 108, radius: 11, damage: 10, xp: 10, score: 25, color: '#ff5f5a' },
  charger: { hp: 46, speed: 92, radius: 13, damage: 16, xp: 18, score: 50, color: '#ffb454' },
  splitter: { hp: 58, speed: 78, radius: 15, damage: 14, xp: 20, score: 60, color: '#5fe3a6' },
  turret: { hp: 50, speed: 58, radius: 13, damage: 12, xp: 22, score: 75, color: '#c77dff' },
  boss: { hp: 520, speed: 68, radius: 28, damage: 24, xp: 120, score: 500, color: '#f43f5e' }
};

export type UpgradeId =
  | 'multishot'
  | 'pierce'
  | 'firerate'
  | 'damage'
  | 'orbitals'
  | 'nova'
  | 'nanites'
  | 'thrusters';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  tag: string;
  desc: string;
  color: string;
}

export const UPGRADE_POOL: UpgradeDef[] = [
  { id: 'multishot', name: 'SPLIT ARRAY', tag: 'WEAPON', desc: '+1 parallel round per shot', color: '#ffb454' },
  { id: 'pierce', name: 'RAIL PIERCE', tag: 'WEAPON', desc: '+1 target penetration & faster bolts', color: '#4fc3f7' },
  { id: 'firerate', name: 'OVERCLOCK', tag: 'WEAPON', desc: '+22% weapon fire rate', color: '#fff066' },
  { id: 'damage', name: 'HEAVY ROUNDS', tag: 'WEAPON', desc: '+30% base damage & +8% crit chance', color: '#ff5f5a' },
  { id: 'orbitals', name: 'ORBITAL BLADES', tag: 'DRONE', desc: '+1 rotating plasma blade around hull', color: '#5fe3a6' },
  { id: 'nova', name: 'CRYO NOVA', tag: 'PULSE', desc: 'Periodic shockwave chilling nearby hostiles', color: '#7de8ff' },
  { id: 'nanites', name: 'HULL NANITES', tag: 'SURVIVAL', desc: 'Restore +35 HP & +15 max integrity', color: '#ff5fa8' },
  { id: 'thrusters', name: 'PHASE CAPACITOR', tag: 'MOBILITY', desc: '-25% dash cooldown & +12% move speed', color: '#c77dff' }
];

export const PULSE_STORAGE_KEY = 'engine-pulse-arena-best-v1';
