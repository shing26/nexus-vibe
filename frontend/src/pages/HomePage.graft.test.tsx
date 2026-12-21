import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HomePage from './HomePage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import { addFavorite, clearFavorites, FAVORITES_STORAGE_KEY } from '../lib/favorites';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

function renderHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HomePage graft: hero, rules, favorites', () => {
  beforeEach(() => {
    localStorage.clear();
    clearFavorites();
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
    get.mockImplementation(async (url: string) => {
      if (url === '/showcase') return { data: { code: 200, data: null } } as never;
      if (url === '/posts') {
        return { data: { code: 200, data: { list: [], total: '0', page: 1, size: 10, pages: 0 } } } as never;
      }
      throw new Error('unexpected request: ' + url);
    });
  });

  it('shows the full start-here guide on the first visit and links to discover', async () => {
    renderHome();
    await screen.findByTestId('ranking-note');

    const hero = screen.getByTestId('start-here');
    expect(hero).toHaveAttribute('data-collapsed', 'false');
    expect(within(hero).getByRole('link', { name: /Discover/i })).toHaveAttribute('href', '/discover');
    expect(screen.queryByTestId('hero-expand')).not.toBeInTheDocument();
    expect(localStorage.getItem('nexus.home.hero.visitedAt')).toBeTruthy();
  });

  it('collapses the hero on a return visit and lets the visitor expand or collapse it', async () => {
    localStorage.setItem('nexus.home.hero.visitedAt', '2026-12-20T00:00:00.000Z');
    renderHome();
    await screen.findByTestId('ranking-note');

    expect(screen.getByTestId('start-here')).toHaveAttribute('data-collapsed', 'true');
    const expand = screen.getByTestId('hero-expand');
    expect(expand).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(expand);
    expect(screen.getByTestId('start-here')).toHaveAttribute('data-collapsed', 'false');
    expect(screen.getByTestId('hero-collapse')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('hero-collapse'));
    expect(screen.getByTestId('start-here')).toHaveAttribute('data-collapsed', 'true');
  });

  it('renders the community rules card with the real eligibility and audit rules', async () => {
    renderHome();
    const rules = await screen.findByTestId('community-rules-card');
    expect(within(rules).getByText('Community rules')).toBeInTheDocument();
    expect(within(rules).getByText(/fenced code block/i)).toBeInTheDocument();
    expect(within(rules).getByText(/human review/i)).toBeInTheDocument();
  });

  it('shows the local-only favorites card with empty copy, then saved items and removal', async () => {
    const { unmount } = renderHome();
    const emptyCard = await screen.findByTestId('favorites-card');
    expect(within(emptyCard).getByTestId('favorites-empty')).toBeInTheDocument();
    expect(within(emptyCard).getByText(/localStorage/i)).toBeInTheDocument();
    unmount();

    addFavorite({
      id: '123',
      title: 'Saved code review',
      authorName: 'shing',
      score: 85,
      savedAt: '2026-12-20T10:00:00.000Z',
    });
    localStorage.setItem('nexus.home.hero.visitedAt', '2026-12-20T00:00:00.000Z');
    renderHome();
    const card = await screen.findByTestId('favorites-card');
    const item = within(card).getByTestId('favorite-item');
    expect(item).toHaveAttribute('href', '/post/123');
    expect(within(card).getByText('Saved code review')).toBeInTheDocument();
    expect(within(card).getByText('85/100')).toBeInTheDocument();

    fireEvent.click(within(card).getByTestId('favorite-remove'));
    expect(within(card).getByTestId('favorites-empty')).toBeInTheDocument();
    expect(localStorage.getItem(FAVORITES_STORAGE_KEY)).toBe('[]');
  });
});
