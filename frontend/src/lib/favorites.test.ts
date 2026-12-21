import { beforeEach, describe, expect, it } from 'vitest';
import {
  FAVORITES_STORAGE_KEY,
  addFavorite,
  clearFavorites,
  getFavorites,
  isFavorite,
  removeFavorite,
  toggleFavorite,
  type FavoritePost,
} from './favorites';

const post: FavoritePost = {
  id: '42',
  title: 'A saved post',
  authorName: 'shing',
  categoryName: 'Agent 实战',
  score: 85,
  savedAt: '2026-12-20T10:00:00.000Z',
};

describe('favorites (localStorage only)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearFavorites();
  });

  it('starts empty and persists a favorite under the local key', () => {
    expect(getFavorites()).toEqual([]);
    addFavorite(post);
    expect(isFavorite('42')).toBe(true);
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    expect(raw).toContain('A saved post');
    expect(getFavorites()).toEqual([post]);
  });

  it('does not duplicate the same post id', () => {
    addFavorite(post);
    addFavorite({ ...post, title: 'A newer title' });
    expect(getFavorites()).toHaveLength(1);
    expect(getFavorites()[0].title).toBe('A saved post');
  });

  it('toggles saved state and removes on the second toggle', () => {
    expect(toggleFavorite(post)).toBe(true);
    expect(isFavorite('42')).toBe(true);
    expect(toggleFavorite(post)).toBe(false);
    expect(isFavorite('42')).toBe(false);
    expect(getFavorites()).toEqual([]);
  });

  it('removeFavorite leaves other entries untouched', () => {
    addFavorite(post);
    addFavorite({ ...post, id: '43', title: 'Another' });
    removeFavorite('42');
    expect(getFavorites().map((item) => item.id)).toEqual(['43']);
  });

  it('drops malformed entries instead of crashing the page', () => {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([{ id: 1, title: 'bad' }, post, { id: '42', title: 'dup' }]));
    expect(getFavorites()).toEqual([post]);
  });
});
