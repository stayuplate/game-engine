import { Synth } from '../../engine';
import { TowerType } from './types';

export const synth = new Synth();

const FIRE_FREQ: Record<TowerType, number> = {
  blaster: 440,
  pulse: 320,
  sniper: 210,
  frost: 520,
  chain: 660,
  poison: 380,
  beacon: 120
};

export const sfx = {
  towerFire: (type: TowerType) => synth.tone(FIRE_FREQ[type] ?? 440, 0.06, 0.015, 'square'),
  enemyHit: () => synth.tone(700, 0.05, 0.01, 'sine'),
  enemyDeath: () => synth.tone(300, 0.12, 0.02, 'sine'),
  shieldBreak: () => synth.tone(900, 0.15, 0.03, 'triangle'),
  splitterSplit: () =>
    synth.play([
      { freq: 500, dur: 0.1, vol: 0.02, type: 'square' },
      { freq: 560, dur: 0.1, vol: 0.02, type: 'square', delayMs: 60 }
    ]),
  leak: () => synth.tone(140, 0.25, 0.04, 'sawtooth'),
  place: () => synth.tone(300, 0.08, 0.03, 'square'),
  upgrade: () => synth.tone(520, 0.12, 0.03, 'triangle'),
  sell: () => synth.tone(260, 0.1, 0.02, 'triangle'),
  waveStart: () => synth.tone(440, 0.15, 0.03, 'triangle'),
  waveClear: () =>
    synth.play([
      { freq: 500, dur: 0.1, vol: 0.03, type: 'triangle' },
      { freq: 700, dur: 0.15, vol: 0.03, type: 'triangle', delayMs: 100 }
    ]),
  ability: () =>
    synth.play([
      { freq: 200, dur: 0.3, vol: 0.05, type: 'sawtooth' },
      { freq: 320, dur: 0.2, vol: 0.04, type: 'sawtooth', delayMs: 80 }
    ]),
  gameOver: () => synth.tone(160, 0.6, 0.06, 'sawtooth'),
  victory: () =>
    synth.play([
      { freq: 660, dur: 0.15, vol: 0.05, type: 'triangle' },
      { freq: 880, dur: 0.25, vol: 0.05, type: 'triangle', delayMs: 150 }
    ]),
  insufficientFunds: () => synth.tone(180, 0.12, 0.03, 'square')
};

/** Names of the argument-less one-shot sounds, used as sim event payloads. */
export type TdSoundName = Exclude<keyof typeof sfx, 'towerFire'>;
