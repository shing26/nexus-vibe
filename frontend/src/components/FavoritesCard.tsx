import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bookmark, X } from 'lucide-react';
import { useFavorites } from '../lib/favorites';

/**
 * The home page's saved-post card. Favorites live in localStorage only — the
 * subtitle says so, because a reader who switches devices must not wonder where
 * their list went.
 */
export default function FavoritesCard() {
  const { t } = useTranslation('home');
  const { favorites, remove } = useFavorites();

  return (
    <section
      data-testid="favorites-card"
      className="rounded-lg border border-vibe-border bg-vibe-surface"
    >
      <div className="flex items-start gap-3 border-b border-vibe-border px-4 py-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-vibe-border bg-vibe-card">
          <Bookmark className="h-4 w-4 text-vibe-accent" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-vibe-text">{t('favorites.title')}</h2>
            <span className="rounded border border-vibe-border bg-vibe-card px-1.5 py-0.5 text-[11px] font-mono text-vibe-muted">
              {t('favorites.localBadge')}
            </span>
            {favorites.length > 0 && (
              <span className="font-mono text-xs tabular-nums text-vibe-faint">
                {t('favorites.count', { count: favorites.length })}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-vibe-muted">{t('favorites.subtitle')}</p>
        </div>
      </div>
      {favorites.length === 0 ? (
        <p data-testid="favorites-empty" className="px-4 py-3 text-xs leading-relaxed text-vibe-muted">
          {t('favorites.empty')}
        </p>
      ) : (
        <ul data-testid="favorites-list" className="divide-y divide-vibe-border">
          {favorites.slice(0, 8).map((item) => (
            <li key={item.id} className="flex items-center gap-2 px-4 py-2">
              <Link
                to={'/post/' + item.id}
                data-testid="favorite-item"
                aria-label={t('favorites.openAria', { title: item.title })}
                className="min-w-0 flex-1 truncate text-sm text-vibe-text transition-colors hover:text-vibe-accent"
              >
                {item.title}
              </Link>
              {item.score != null && (
                <span className="shrink-0 font-mono text-xs tabular-nums text-vibe-success">
                  {item.score}/100
                </span>
              )}
              <button
                type="button"
                data-testid="favorite-remove"
                onClick={() => remove(item.id)}
                aria-label={t('favorites.remove')}
                title={t('favorites.remove')}
                className="shrink-0 rounded p-1 text-vibe-faint transition-colors hover:text-vibe-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
