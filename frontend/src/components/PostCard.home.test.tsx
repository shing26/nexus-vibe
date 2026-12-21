import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostCard from './PostCard';
import type { PostPageVo } from '../types/post';
import { clearFavorites, FAVORITES_STORAGE_KEY } from '../lib/favorites';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const NOW = new Date('2026-12-21T12:00:00.000Z').getTime();

const post: PostPageVo = {
  id: '2001',
  title: 'Home row with a score',
  content: 'Intro\n```ts\nconst x = 1;\n```',
  summary: '',
  authorName: 'alice',
  categoryName: 'Agent 实战',
  viewCount: 4321,
  likeCount: 17,
  commentCount: 9,
  status: 1,
  createTime: '2026-12-20T12:00:00.000Z',
  aiReviewed: 1,
  aiReviewScore: 85,
  reviewSeverity: 'medium',
  postType: 'post',
  isPinned: 0,
};

function withProviders(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('PostCard home variant', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    clearFavorites();
    localStorage.removeItem(FAVORITES_STORAGE_KEY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearFavorites();
  });

  it('renders the avatar block, /100 score chip, severity chip, author/channel/time and counts', () => {
    render(withProviders(<PostCard post={post} variant="home" />));

    expect(screen.getByTestId('post-avatar')).toHaveTextContent('A');
    expect(screen.getByRole('link', { name: 'Home row with a score' })).toHaveAttribute('href', '/post/2001');

    const credential = screen.getByTestId('ai-credential');
    expect(credential).toHaveTextContent('85/100');
    expect(credential).toHaveTextContent('AI review');

    const severity = screen.getByTestId('severity-chip');
    expect(severity).toHaveTextContent('Severity');
    expect(severity).toHaveTextContent('medium');

    const row = screen.getByTestId('post-row');
    expect(within(row).getByText('alice')).toBeInTheDocument();
    expect(within(row).getByText('Agent 实战')).toBeInTheDocument();
    expect(within(row).getByText('1d ago')).toBeInTheDocument();
    expect(screen.getByLabelText('17 likes')).toBeInTheDocument();
    expect(screen.getByLabelText('9 comments')).toBeInTheDocument();
    expect(screen.getByLabelText('4321 views')).toBeInTheDocument();
  });

  it('toggles the favourite button in place and persists the device-local state', () => {
    render(withProviders(<PostCard post={post} variant="home" />));

    const button = screen.getByTestId('favorite-toggle');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveTextContent('Favorite');

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveTextContent('Favorited');
    const saved = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) ?? '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe('2001');

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveTextContent('Favorite');
    expect(JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) ?? '[]')).toEqual([]);
  });

  it('keeps the preview toggle and copy action reachable on the home row', () => {
    render(withProviders(<PostCard post={post} variant="home" />));

    const toggle = screen.getByRole('button', { name: 'Toggle ts preview' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/const x = 1;/)).toBeInTheDocument();
    expect(screen.getByTitle('Copy prompt')).toBeInTheDocument();
  });

  it('renders the neutral severity chip when a reviewed row has no recorded severity', () => {
    render(withProviders(<PostCard post={{ ...post, reviewSeverity: null }} variant="home" />));

    const severity = screen.getByTestId('severity-chip');
    expect(severity).toHaveTextContent('Severity');
    expect(severity).toHaveTextContent('pending');
    expect(severity).toHaveClass('border-vibe-border');
    expect(severity).toHaveClass('bg-vibe-surface');
    expect(severity).toHaveClass('text-vibe-muted');
  });

  it('keeps the neutral severity chip and not-reviewed credential on an unreviewed row', () => {
    render(
      withProviders(
        <PostCard
          post={{ ...post, aiReviewed: 0, aiReviewScore: 0, reviewSeverity: null }}
          variant="home"
        />,
      ),
    );

    const credential = screen.getByTestId('ai-credential');
    expect(credential).toHaveTextContent('not reviewed');
    expect(credential).not.toHaveTextContent('/100');
    const severity = screen.getByTestId('severity-chip');
    expect(severity).toHaveTextContent('Severity');
    expect(severity).toHaveTextContent('pending');
    expect(severity).toHaveClass('border-vibe-border');
    expect(severity).toHaveClass('text-vibe-muted');
  });

  it('renders a score/100 chip in the danger tone for a low score and a pending label for unknown severity', () => {
    render(
      withProviders(
        <PostCard post={{ ...post, aiReviewScore: 30, reviewSeverity: 'unknown' }} variant="home" />,
      ),
    );

    const credential = screen.getByTestId('ai-credential');
    expect(credential).toHaveTextContent('30/100');
    expect(credential).toHaveClass('text-vibe-danger');
    expect(screen.getByTestId('severity-chip')).toHaveTextContent('pending');
  });
});
