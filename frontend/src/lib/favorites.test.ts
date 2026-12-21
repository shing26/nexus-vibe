import { beforeEach, describe, expect, it } from 'vitest';
import {
  FAVORITES_STORAGE_KEY,
  addFavorite,
  clearFavorites,
  getFavorites,
  isFavorite,
  removeFavorite,
  toggleFavorite,
} from './favorites';

describe('device-local favorites', () => {
  beforeEach(() => {
    clearFavorites();
    localStorage.removeItem(FAVORITES_STORAGE_KEY);
  });

  it('adds, reports, and removes a favorite while persisting to localStorage', () => {
    const post = {
      id: '42',
      title: 'A saved post',
      authorName: 'alice',
      categoryName: 'Agent 实战',
      score: 80,
      savedAt: '2026-12-21T00:00:00.000Z',
    };

    expect(isFavorite('42')).toBe(false);
    expect(toggleFavorite(post)).toBe(true);
    expect(isFavorite('42')).toBe(true);
    expect(getFavorites()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) ?? '[]')[0].id).toBe('42');

    expect(toggleFavorite(post)).toBe(false);
    expect(isFavorite('42')).toBe(false);
    expect(getFavorites()).toEqual([]);
  });

  it('deduplicates rows and ignores malformed stored entries', () => {
    addFavorite({ id: '1', title: 'One', authorName: 'a', savedAt: '2026-12-21T00:00:00.000Z' });
    addFavorite({ id: '1', title: 'One again', authorName: 'a', savedAt: '2026-12-21T00:00:00.000Z' });
    expect(getFavorites()).toHaveLength(1);

    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([{ id: 'x' }, null, 'bad']));
    expect(getFavorites()).toEqual([]);

    removeFavorite('1');
    expect(getFavorites()).toEqual([]);
  });
});
