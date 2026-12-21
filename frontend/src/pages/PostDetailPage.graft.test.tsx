import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostDetailPage from './PostDetailPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import { clearFavorites, getFavorites } from '../lib/favorites';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const BASE_POST = {
  id: '42',
  title: 'Anchored code review',
  content: 'Intro text.\n\n```ts\nconst a = 1;\nconst b = 2;\nconst c = a + b;\n```\n',
  summary: '',
  authorName: 'shing',
  categoryName: 'Agent 实战',
  userId: '7',
  viewCount: 12,
  likeCount: 1,
  commentCount: 0,
  status: 1,
  createTime: '2026-12-20T10:00:00.000Z',
  aiReviewed: 1,
  aiReviewScore: 70,
  postType: 'post',
};

const REVIEW = {
  postId: '42',
  reviewer: 'code-review-agent',
  model: 'test-model',
  promptVersion: 'v1',
  attempts: 2,
  score: 70,
  severity: 'medium',
  isApproved: false,
  codeQuality: 'Sum could overflow.',
  securityConcerns: 'None.',
  optimizationSuggestions: 'Use a checked add.',
  reviewedAt: '2026-12-20T10:05:00.000Z',
  evidence: [{ quote: 'const c = a + b;', startLine: 3, endLine: 3 }],
  evidenceRejected: 0,
};

const CHANNELS = [
  { id: 5, name: 'Agent 实战', description: '', slug: 'agents', sortOrder: 1 },
];

const RELATED = {
  id: '99',
  title: 'Related post in same channel',
  content: '',
  summary: '',
  authorName: 'bob',
  categoryName: 'Agent 实战',
  viewCount: 2,
  likeCount: 0,
  commentCount: 0,
  status: 1,
  createTime: '2026-12-20T09:00:00.000Z',
  aiReviewed: 1,
  aiReviewScore: 80,
  postType: 'post',
};

function renderDetail(id = '42') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/post/' + id]}>
        <Routes>
          <Route path="/post/:id" element={<PostDetailPage />} />
          <Route path="/post/:id/edit" element={<div>EDIT ROUTE</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockReviewed(options: { withChannels?: boolean } = {}) {
  get.mockImplementation(async (url: string, config?: any) => {
    if (url === '/posts/42') return { data: { code: 200, data: BASE_POST } } as never;
    if (url === '/posts/77') {
      return {
        data: {
          code: 200,
          data: { ...BASE_POST, id: '77', content: 'Write about {{topic}}.', postType: 'prompt', aiReviewed: 0, aiReviewScore: 0 },
        },
      } as never;
    }
    if (url === '/comments/post/42' || url === '/comments/post/77') {
      return { data: { code: 200, data: [] } } as never;
    }
    if (url === '/agent-logs/post/42/latest') return { data: { code: 200, data: REVIEW } } as never;
    if (url === '/agent-logs/post/42') return { data: { code: 200, data: [REVIEW] } } as never;
    if (url === '/channels') {
      return { data: { code: 200, data: options.withChannels ? CHANNELS : null } } as never;
    }
    if (url === '/posts' && config?.params?.categoryId === 5) {
      return { data: { code: 200, data: { list: [BASE_POST, RELATED], total: '2', page: 1, size: 6, pages: 1 } } } as never;
    }
    return { data: { code: 200, data: null } } as never;
  });
}

describe('PostDetailPage graft: permanent review card, anchors, loop, related, favorites', () => {
  beforeEach(() => {
    localStorage.clear();
    clearFavorites();
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
  });

  it('renders an honest not-applicable review card for a plain text post without requesting agent-logs', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/42') {
        return {
          data: {
            code: 200,
            data: { ...BASE_POST, content: 'Plain text without code.', aiReviewed: 1, postType: 'text' },
          },
        } as never;
      }
      if (url === '/comments/post/42') return { data: { code: 200, data: [] } } as never;
      return { data: { code: 200, data: null } } as never;
    });
    renderDetail();

    const card = await screen.findByTestId('review-static');
    expect(card).toHaveAttribute('data-state', 'not-applicable');
    expect(within(card).getByText('AI review not applicable')).toBeInTheDocument();
    expect(screen.queryByTestId('review-voucher')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith('/agent-logs/post/42/latest');
    expect(screen.queryByTestId('review-loop')).not.toBeInTheDocument();
  });

  it('shows the not-reviewed card and the review loop for an eligible post with no review yet', async () => {
    mockReviewed();
    renderDetail('77');

    const card = await screen.findByTestId('review-static');
    expect(card).toHaveAttribute('data-state', 'not-reviewed');
    expect(within(card).getByText('No review yet')).toBeInTheDocument();
    expect(screen.getByTestId('review-loop')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith('/agent-logs/post/77/latest');
  });

  it('anchors evidence to code lines, highlights the selected line, and jumps on click', async () => {
    mockReviewed();
    renderDetail();

    await screen.findByTestId('review-voucher');
    expect(screen.getByTestId('evidence-anchor-count')).toHaveTextContent('Evidence anchored to code lines: 1');
    const anchorLine = document.getElementById('code-anchor-0-3');
    expect(anchorLine).not.toBeNull();
    expect(anchorLine).toHaveAttribute('data-testid', 'code-anchor-line');

    fireEvent.click(screen.getByRole('button', { name: 'Toggle review details' }));
    const evidence = screen.getByTestId('evidence-item');
    expect(evidence).toHaveAttribute('data-anchored', 'true');
    expect(evidence).toHaveAttribute('aria-pressed', 'false');
    expect(within(evidence).getByText(/const c = a \+ b;/)).toBeInTheDocument();
    expect(within(evidence).getByText('L3')).toBeInTheDocument();

    fireEvent.click(evidence);
    await waitFor(() => expect(screen.getByTestId('evidence-item')).toHaveAttribute('aria-pressed', 'true'));
    expect(document.getElementById('code-anchor-0-3')).toHaveAttribute('data-anchor-active', 'true');
  });

  it('shows the review loop with refresh for guests and an edit link for the author', async () => {
    mockReviewed();
    useAuthStore.setState({
      token: 'token',
      refreshToken: null,
      user: { id: '7', username: 'shing', role: 'USER' } as never,
      isAuthenticated: true,
    });
    renderDetail();

    await screen.findByTestId('review-voucher');
    const loop = screen.getByTestId('review-loop');
    expect(within(loop).getByText('Re-review loop')).toBeInTheDocument();
    const edit = within(loop).getByTestId('review-edit-link');
    expect(edit).toHaveAttribute('href', '/post/42/edit');

    const postsCallsBefore = get.mock.calls.filter(([url]) => url === '/posts/42').length;
    fireEvent.click(within(loop).getByTestId('review-refresh'));
    await waitFor(() =>
      expect(get.mock.calls.filter(([url]) => url === '/posts/42').length).toBeGreaterThan(postsCallsBefore),
    );
  });

  it('renders same-channel related posts when the channel resolves', async () => {
    mockReviewed({ withChannels: true });
    renderDetail();

    const related = await screen.findByTestId('related-posts');
    expect(within(related).getByText('Related posts')).toBeInTheDocument();
    const item = within(related).getByTestId('related-post');
    expect(item).toHaveAttribute('href', '/post/99');
    expect(within(related).getByText('Related post in same channel')).toBeInTheDocument();
    expect(within(related).getByText('80/100')).toBeInTheDocument();
    // The current post is filtered out of the list.
    expect(within(related).queryByText('Anchored code review')).not.toBeInTheDocument();
  });

  it('toggles a local favorite from the detail dock', async () => {
    mockReviewed();
    renderDetail();
    await screen.findByTestId('review-voucher');

    const toggle = screen.getByTestId('post-favorite-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(getFavorites()).toEqual([
      expect.objectContaining({ id: '42', title: 'Anchored code review', score: 70 }),
    ]);
  });
});
