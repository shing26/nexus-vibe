import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostCard from './PostCard';
import { useAuthStore } from '../stores/authStore';
import { clearFavorites, getFavorites } from '../lib/favorites';
import type { PostPageVo } from '../types/post';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const NOW = new Date('2026-12-20T12:00:00.000Z').getTime();

const fixture: PostPageVo = {
  id: '2001',
  title: 'Reviewed row',
  content: 'Some `code`\n\n```ts\nconst x = 1;\n```',
  summary: '',
  authorName: 'alice',
  categoryName: 'vibe-coding',
  viewCount: 12,
  likeCount: 3,
  commentCount: 1,
  status: 1,
  createTime: '2026-12-20T11:00:00.000Z',
  aiReviewed: 1,
  aiReviewScore: 85,
  postType: 'post',
};

function renderCard(post: PostPageVo) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PostCard post={post} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PostCard graft: /100 credential and local favorites', () => {
  beforeEach(() => {
    localStorage.clear();
    clearFavorites();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the reviewed credential with a visible /100 suffix while keeping the score node intact', () => {
    renderCard(fixture);
    const credential = screen.getByTestId('ai-credential');
    expect(credential).toHaveTextContent('85/100');
    expect(within(credential).getByText('85')).toBeInTheDocument();
    expect(within(credential).getByText('verified')).toBeInTheDocument();
  });

  it('toggles a favorite in localStorage from the row and reports the saved state', () => {
    renderCard(fixture);
    const toggle = screen.getByTestId('favorite-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(getFavorites()).toEqual([
      expect.objectContaining({ id: '2001', title: 'Reviewed row', score: 85 }),
    ]);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(getFavorites()).toEqual([]);
  });
});
