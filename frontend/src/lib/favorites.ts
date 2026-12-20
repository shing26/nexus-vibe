import { useCallback, useEffect, useState } from 'react';

/**
 * Local, device-only bookmarks. The backend has no favorite table and this
 * ticket is not allowed to add one, so favorites are stored in localStorage
 * and the UI says so plainly — no fake sync, no server copy.
 */
export interface FavoritePost {
  id: string;
  title: string;
  authorName: string;
  categoryName?: string;
  score?: number | null;
  savedAt: string;
}

export const FAVORITES_STORAGE_KEY = 'nexus.favorites.v1';
export const FAVORITES_EVENT = 'nexus:favorites-changed';

let memoryFallback: FavoritePost[] = [];

function sanitize(raw: unknown): FavoritePost[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: FavoritePost[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<FavoritePost>;
    if (typeof candidate.id !== 'string' || !candidate.id.trim()) continue;
    if (seen.has(candidate.id)) continue;
    if (typeof candidate.title !== 'string') continue;
    seen.add(candidate.id);
    result.push({
      id: candidate.id,
      title: candidate.title,
      authorName: typeof candidate.authorName === 'string' ? candidate.authorName : '',
      categoryName: typeof candidate.categoryName === 'string' ? candidate.categoryName : undefined,
      score: typeof candidate.score === 'number' && Number.isFinite(candidate.score) ? candidate.score : null,
      savedAt: typeof candidate.savedAt === 'string' ? candidate.savedAt : new Date(0).toISOString(),
    });
  }
  return result;
}

export function getFavorites(): FavoritePost[] {
  try {
    if (typeof localStorage === 'undefined') return memoryFallback;
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return sanitize(parsed);
  } catch {
    return memoryFallback;
  }
}

function persist(next: FavoritePost[]): void {
  memoryFallback = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Storage can be unavailable (private mode / quota); the in-memory copy
    // still serves this tab for the rest of the session.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(FAVORITES_EVENT));
  }
}

export function isFavorite(id: string): boolean {
  return getFavorites().some((item) => item.id === id);
}

export function addFavorite(post: FavoritePost): void {
  const current = getFavorites();
  if (current.some((item) => item.id === post.id)) return;
  persist([post, ...current]);
}

export function removeFavorite(id: string): void {
  const current = getFavorites();
  const next = current.filter((item) => item.id !== id);
  if (next.length === current.length) return;
  persist(next);
}

/** Returns the new saved state for the given post. */
export function toggleFavorite(post: FavoritePost): boolean {
  if (isFavorite(post.id)) {
    removeFavorite(post.id);
    return false;
  }
  addFavorite(post);
  return true;
}

export function clearFavorites(): void {
  persist([]);
}

export function useFavorites() {
  const [favorites, setFavorites] = useState<FavoritePost[]>(() => getFavorites());

  useEffect(() => {
    const sync = () => setFavorites(getFavorites());
    window.addEventListener(FAVORITES_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FAVORITES_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggle = useCallback((post: FavoritePost) => {
    const saved = toggleFavorite(post);
    setFavorites(getFavorites());
    return saved;
  }, []);

  const remove = useCallback((id: string) => {
    removeFavorite(id);
    setFavorites(getFavorites());
  }, []);

  return { favorites, toggle, remove };
}
