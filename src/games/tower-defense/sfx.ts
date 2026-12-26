import { Synth } from '../../engine';
import { TowerType } from './types';

export const synth = new Synth();

const FIRE_FREQ: Record<TowerType, number> = {
  blaster: 440,
  pulse: 300,
  sniper: 220,
  frost: 560,
  chain: 720,
  poison: 380,
  beacon: 120
};

export const sfx = {
  towerFire: (type: TowerType) => {
    if (type === 'sniper') {
      synth.sweep(980, 180, 0.12, 0.03, 'sawtooth');
    } else if (type === 'pulse') {
      synth.sweep(260, 90, 0.14, 0.03, 'triangle');
    } else if (type === 'chain') {
      synth.sweep(1100, 420, 0.08, 0.02, 'square');
    } else {
      synth.tone(FIRE_FREQ[type] ?? 440, 0.06, 0.015, 'square');
    }
  },
  enemyHit: () => synth.tone(700, 0.04, 0.01, 'sine'),
  enemyDeath: () =>
    synth.play([
      { freq: 340, endFreq: 110, dur: 0.12, vol: 0.025, type: 'triangle' },
      { freq: 0, dur: 0.09, vol: 0.02, type: 'noise', filterFreq: 900 }
    ]),
  shieldBreak: () =>
    synth.play([
      { freq: 1100, endFreq: 420, dur: 0.14, vol: 0.035, type: 'triangle' },
      { freq: 0, dur: 0.1, vol: 0.025, type: 'noise', filterFreq: 2200 }
    ]),
  splitterSplit: () =>
    synth.play([
      { freq: 480, endFreq: 660, dur: 0.08, vol: 0.022, type: 'square' },
      { freq: 560, endFreq: 760, dur: 0.08, vol: 0.022, type: 'square', delayMs: 60 }
    ]),
  leak: () => synth.sweep(180, 70, 0.28, 0.045, 'sawtooth'),
  place: () => synth.sweep(240, 420, 0.08, 0.03, 'square'),
  upgrade: () =>
    synth.play([
      { freq: 420, dur: 0.07, vol: 0.03, type: 'triangle' },
      { freq: 640, dur: 0.12, vol: 0.03, type: 'triangle', delayMs: 65 }
    ]),
  sell: () => synth.sweep(360, 200, 0.1, 0.025, 'triangle'),
  waveStart: () => synth.sweep(340, 560, 0.16, 0.035, 'triangle'),
  waveClear: () =>
    synth.play([
      { freq: 500, dur: 0.1, vol: 0.03, type: 'triangle' },
      { freq: 700, dur: 0.15, vol: 0.03, type: 'triangle', delayMs: 90 },
      { freq: 880, dur: 0.18, vol: 0.03, type: 'triangle', delayMs: 180 }
    ]),
  ability: () =>
    synth.play([
      { freq: 180, endFreq: 440, dur: 0.22, vol: 0.05, type: 'sawtooth' },
      { freq: 0, dur: 0.3, vol: 0.055, type: 'noise', filterFreq: 750, delayMs: 60 }
    ]),
  gameOver: () =>
    synth.play([
      { freq: 220, endFreq: 70, dur: 0.55, vol: 0.06, type: 'sawtooth' },
      { freq: 0, dur: 0.4, vol: 0.04, type: 'noise', filterFreq: 450 }
    ]),
  victory: () =>
    synth.play([
      { freq: 523, dur: 0.12, vol: 0.045, type: 'triangle' },
      { freq: 659, dur: 0.12, vol: 0.045, type: 'triangle', delayMs: 110 },
      { freq: 784, dur: 0.14, vol: 0.045, type: 'triangle', delayMs: 220 },
      { freq: 1046, dur: 0.3, vol: 0.05, type: 'triangle', delayMs: 340 }
    ]),
  insufficientFunds: () => synth.sweep(200, 140, 0.12, 0.03, 'square')
};

/** Names of the argument-less one-shot sounds, used as sim event payloads. */
export type TdSoundName = Exclude<keyof typeof sfx, 'towerFire'>;
