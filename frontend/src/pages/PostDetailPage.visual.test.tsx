import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostDetailPage from './PostDetailPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import { clearFavorites } from '../lib/favorites';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const CODE_POST = {
  id: '42',
  title: '用 Redis 分布式锁防重复下单',
  content: '开头一段说明。\n\n```ts\nconst a = 1;\nconst b = 2;\nconst c = a + b;\n```\n',
  summary: '',
  authorName: 'shing',
  categoryName: '代码急诊室',
  userId: '7',
  viewCount: 328,
  likeCount: 4,
  commentCount: 1,
  status: 1,
  createTime: '2026-12-20T10:00:00.000Z',
  aiReviewed: 1,
  aiReviewScore: 70,
  reviewSeverity: null as string | null,
  postType: 'post',
  versionCount: 3,
  tags: ['redis', '分布式锁'],
};

const REVIEW = {
  postId: '42',
  reviewer: 'code-review-agent',
  model: 'code-review-model',
  promptVersion: 'review-v7',
  attempts: 1,
  score: 82,
  severity: 'medium',
  isApproved: false,
  codeQuality: 'Sum could overflow.',
  securityConcerns: 'None.',
  optimizationSuggestions: 'Use a checked add.',
  reviewedAt: '2026-12-20T10:05:00.000Z',
  evidence: [{ quote: 'const c = a + b;', startLine: 3, endLine: 3 }],
  evidenceRejected: 0,
};

const OLDER_REVIEW = {
  ...REVIEW,
  score: 70,
  reviewedAt: '2026-12-20T09:05:00.000Z',
};

function renderDetail() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/post/42']}>
        <Routes>
          <Route path="/post/:id" element={<PostDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockApi(overrides: {
  post?: Record<string, unknown>;
  latest?: Record<string, unknown> | null;
  history?: Array<Record<string, unknown>>;
  comments?: Array<Record<string, unknown>>;
} = {}) {
  const post = { ...CODE_POST, ...(overrides.post ?? {}) };
  const latest = overrides.latest === undefined ? REVIEW : overrides.latest;
  const history = overrides.history ?? [REVIEW];
  get.mockImplementation(async (url: string) => {
    if (url === '/posts/42') return { data: { code: 200, data: post } } as never;
    if (url === '/posts/42/fork') return { data: { code: 200, data: null } } as never;
    if (url === '/comments/post/42') {
      return { data: { code: 200, data: overrides.comments ?? [] } } as never;
    }
    if (url === '/agent-logs/post/42/latest') return { data: { code: 200, data: latest } } as never;
    if (url === '/agent-logs/post/42') return { data: { code: 200, data: history } } as never;
    return { data: { code: 200, data: null } } as never;
  });
}

describe('PostDetailPage visual alignment regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    clearFavorites();
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
  });

  it('shows the header review chip and a truthful severity chip from the review detail', async () => {
    mockApi();
    renderDetail();

    await screen.findByTestId('review-voucher');
    const credential = screen.getByTestId('ai-credential');
    expect(credential).toHaveTextContent('AI review');
    expect(credential).toHaveTextContent('70/100');
    const severity = screen.getByTestId('severity-chip');
    // The post list VO has no reviewSeverity on the detail payload; the chip
    // takes the recorded review severity rather than inventing or hiding it.
    expect(severity).toHaveTextContent(/Severity\s*medium/);
    expect(screen.getByText('#redis')).toBeInTheDocument();
    expect(screen.getByText('#分布式锁')).toBeInTheDocument();
    expect(screen.getByTestId('post-review-rail')).toBeInTheDocument();
  });

  it('keeps the neutral unreviewed credential and neutral severity chip for an unreviewed post', async () => {
    mockApi({
      post: { aiReviewed: 0, aiReviewScore: 0, reviewSeverity: undefined },
      latest: null,
      history: [],
    });
    renderDetail();

    const credential = await screen.findByTestId('ai-credential');
    expect(credential).toHaveTextContent('AI review · not reviewed');
    expect(credential).not.toHaveTextContent('/100');
    const severity = screen.getByTestId('severity-chip');
    expect(severity).toHaveTextContent(/Severity\s*pending/);
    expect(screen.getByTestId('review-static')).toHaveAttribute('data-state', 'not-reviewed');
    expect(get).not.toHaveBeenCalledWith('/agent-logs/post/42/latest');
  });

  it('renders a code block header with line numbers, copy button and clickable anchor badge', async () => {
    mockApi();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderDetail();

    await screen.findByTestId('review-voucher');
    expect(screen.getByTestId('code-anchor-badge')).toHaveTextContent('Review anchor · L3');
    const copyButton = screen.getByRole('button', { name: /^Copy$/ });
    fireEvent.click(copyButton);
    expect(writeText).toHaveBeenCalledWith('const a = 1;\nconst b = 2;\nconst c = a + b;');
    expect(await screen.findByRole('button', { name: /Copied/ })).toBeInTheDocument();

    const anchorLine = document.getElementById('code-anchor-0-3');
    expect(anchorLine).toHaveAttribute('data-testid', 'code-anchor-line');
    expect(anchorLine).toHaveAttribute('role', 'button');
    expect(anchorLine).toHaveTextContent('3');

    // Clicking the anchored code line selects its evidence and marks the line active.
    fireEvent.click(anchorLine as HTMLElement);
    await waitFor(() =>
      expect(document.getElementById('code-anchor-0-3')).toHaveAttribute('data-anchor-active', 'true'),
    );
    const evidence = screen.getByTestId('evidence-item');
    expect(evidence).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the findings summary and chronological review history trail', async () => {
    mockApi({ history: [REVIEW, OLDER_REVIEW] });
    renderDetail();

    await screen.findByTestId('review-voucher');
    expect(screen.getByTestId('review-history-summary')).toHaveTextContent('v1 70/100 → v2 82/100');
    fireEvent.click(screen.getByRole('button', { name: 'Review History' }));
    expect(screen.getByText('past review rounds (newest first)')).toBeInTheDocument();
    expect(screen.getByText('Round 2')).toBeInTheDocument();
    expect(screen.getByText('Round 1')).toBeInTheDocument();
  });

  it('renders the review loop with truthful states and the submitted version', async () => {
    mockApi();
    renderDetail();

    const loop = await screen.findByTestId('review-loop');
    expect(within(loop).getByText('Needs changes')).toBeInTheDocument();
    expect(within(loop).getByText('Author submitted fix (v3)')).toBeInTheDocument();
    expect(within(loop).getByText('Submitted for review, completed')).toBeInTheDocument();
    expect(within(loop).getByText('needs changes')).toBeInTheDocument();
  });

  it('shows in-review and failed states without inventing a queue position', async () => {
    mockApi({
      post: { aiReviewed: 2, aiReviewScore: 0 },
      latest: null,
      history: [],
    });
    const { unmount } = renderDetail();
    const loop = await screen.findByTestId('review-loop');
    expect(within(loop).getByText('In review')).toBeInTheDocument();
    expect(within(loop).getByText('Submitted for review, in progress')).toBeInTheDocument();
    expect(within(loop).queryByText(/queue|队列/i)).not.toBeInTheDocument();
    unmount();
    get.mockReset();

    mockApi({
      post: { aiReviewed: 3, aiReviewScore: 0 },
      latest: null,
      history: [],
    });
    renderDetail();
    const failedLoop = await screen.findByTestId('review-loop');
    expect(within(failedLoop).getByText('Review failed')).toBeInTheDocument();
    expect(within(failedLoop).getByText('Submitted for review, failed')).toBeInTheDocument();
  });

  it('toggles the in-row favorite button with a distinguishable favorited state', async () => {
    mockApi();
    renderDetail();

    await screen.findByTestId('review-voucher');
    const toggle = screen.getByTestId('post-favorite-toggle');
    expect(toggle).toHaveTextContent('Favorite');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent('Favorited');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(toggle).toHaveTextContent('Favorite');
  });

  it('renders the comments heading inline with the sentiment filter and the composer hint', async () => {
    mockApi({
      comments: [
        {
          id: '1',
          postId: '42',
          authorName: 'Alice',
          content: 'How does the lock renew?',
          userId: '9',
          createTime: '2026-12-20T10:10:00.000Z',
          sentiment: 1,
        },
      ],
    });
    renderDetail();

    await screen.findByText('Comments (1)');
    expect(screen.getByText('How does the lock renew?')).toBeInTheDocument();
    expect(screen.getByText('Questions')).toBeInTheDocument();
    expect(screen.getByText('Markdown supported · code blocks trigger review')).toBeInTheDocument();
  });
});
