import { useCallback, useEffect, useState } from 'react';

/**
 * Device-local bookmarks ("收藏").
 *
 * <p>The backend has no favorite table and this round is not allowed to change
 * the API, so the saved state lives in this browser's localStorage only. The UI
 * never claims it syncs: the toast says "saved on this device", and nothing goes
 * to the server. A second tab learns about a change through the `storage` event;
 * the same tab through the custom {@link FAVORITES_EVENT}.</p>
 */
export interface FavoritePost {
  id: string;
  title: string;
  authorName: string;
  categoryName?: string;
  score?: number | null;
  savedAt: string;
}

export const FAVORITES_STORAGE_KEY = 'nexus-vibe-favorites';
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
    return sanitize(JSON.parse(raw));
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
    // Private mode or a full quota: the in-memory copy still serves this tab.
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

/** Toggles the row's saved state and returns the state after the click. */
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
