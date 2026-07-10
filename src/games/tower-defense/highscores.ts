import { JsonStore } from '../../engine';
import { STORAGE_KEY } from './config';
import { DifficultyType } from './types';

const store = new JsonStore<Partial<Record<DifficultyType, number>>>(STORAGE_KEY);

export const highscores = {
  best(difficulty: DifficultyType): number {
    return store.read({})[difficulty] ?? 0;
  },

  /** Record a reached wave; returns true if it is a new best. */
  report(difficulty: DifficultyType, wave: number): boolean {
    const scores = store.read({});
    if (wave > (scores[difficulty] ?? 0)) {
      scores[difficulty] = wave;
      store.write(scores);
      return true;
    }
    return false;
  }
};
