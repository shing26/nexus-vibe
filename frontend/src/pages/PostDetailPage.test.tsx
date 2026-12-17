import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostDetailPage from './PostDetailPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import { useToastStore } from '../stores/toastStore';
import { AI_REVIEW } from '../lib/postStatus';

/**
 * Slice C2: the detail page's information architecture.
 *
 * <p>Three properties are load-bearing and each broke once already elsewhere:
 * the primary actions must use the paired `vibe-on-accent` token (white on the
 * audit green is 2.1:1), the header must not render empty state pills, and the
 * engagement counts must appear once on the page — the header used to repeat
 * what the action row already showed.</p>
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const postApi = vi.mocked(apiClient.post);

const POST = {
  id: '42',
  title: 'Building a RAG pipeline',
  content: 'A plain body without code.',
  summary: '',
  authorName: 'shing',
  categoryName: 'Agent 实战',
  viewCount: 328,
  likeCount: 1,
  commentCount: 3,
  status: 1,
  createTime: '2026-11-20T10:00:00.000Z',
  aiReviewed: 1,
  aiReviewScore: 3,
  postType: 'text',
};

function renderDetail(id = '42') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/post/' + id]}>
        <Routes>
          <Route path="/post/:id" element={<PostDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PostDetailPage information architecture', () => {
  beforeEach(() => {
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/42') return { data: { code: 200, data: POST } };
      if (url === '/comments/post/42') return { data: { code: 200, data: [] } };
      return { data: { code: 200, data: null } };
    });
  });

  it('renders the identity line as mono text without the retired category pill', async () => {
    renderDetail();

    const title = await screen.findByRole('heading', { level: 1, name: 'Building a RAG pipeline' });
    expect(title).toHaveClass('text-2xl');
    expect(screen.getByText('shing')).toBeInTheDocument();
    expect(screen.getByText('Agent 实战')).toBeInTheDocument();
  });

  it('shows the engagement counts exactly once on the page', async () => {
    renderDetail();

    await screen.findByRole('heading', { level: 1, name: 'Building a RAG pipeline' });

    // The action row owns the counts; a second copy in the header is the bug.
    await waitFor(() => expect(screen.getAllByText('328')).toHaveLength(1));
    expect(screen.getAllByText('3')).toHaveLength(1);
  });

  it('gives the engagement counts accessible names', async () => {
    renderDetail();

    expect(await screen.findByLabelText('328 views')).toBeInTheDocument();
    expect(screen.getByLabelText('3 comments')).toBeInTheDocument();
    expect(screen.getByLabelText('1 likes')).toBeInTheDocument();
  });

  it('does not render an empty pending stamp on an active post', async () => {
    renderDetail();

    await screen.findByRole('heading', { level: 1, name: 'Building a RAG pipeline' });
    expect(screen.queryByText('Pending review')).not.toBeInTheDocument();
  });
});

/**
 * Regression: the detail read counts a view, so polling an ordinary post every
 * 5s inflated `view_count` without bound. Only a review that is actually in
 * progress has something to wait for.
 *
 * <p>The contract prose guessed the wire codes as 1=reviewing / 2=complete; the
 * server enum (`AiReviewStatus`) is NOT_REVIEWED 0, REVIEWED 1, REVIEWING 2,
 * FAILED 3, and these tests assert against the real constants rather than the
 * guessed numbers.</p>
 */
describe('PostDetailPage review polling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const postFetches = () => get.mock.calls.filter(([url]) => url === '/posts/42').length;

  function mockPostWith(status: number) {
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/42') return { data: { code: 200, data: { ...POST, aiReviewed: status } } };
      if (url === '/comments/post/42') return { data: { code: 200, data: [] } };
      return { data: { code: 200, data: null } };
    });
  }

  // Resolve the initial query and let react-query settle its timer setup.
  async function settleInitialFetch() {
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  }

  async function advance(ms: number) {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  }

  it('fetches a never-reviewed text post once and never polls (NOT_REVIEWED=0)', async () => {
    mockPostWith(AI_REVIEW.NOT_REVIEWED);
    renderDetail();
    await settleInitialFetch();

    expect(screen.getByRole('heading', { level: 1, name: 'Building a RAG pipeline' })).toBeInTheDocument();
    expect(postFetches()).toBe(1);

    // Two 5s ticks. The old predicate (not 1 and not 3) polled here forever.
    await advance(10_000);
    expect(postFetches()).toBe(1);
  });

  it('does not poll a failed review (FAILED=3, the backend retries it)', async () => {
    mockPostWith(AI_REVIEW.FAILED);
    renderDetail();
    await settleInitialFetch();

    expect(postFetches()).toBe(1);
    await advance(10_000);
    expect(postFetches()).toBe(1);
  });

  it('polls while the review is in progress and stops once it completes (REVIEWING=2 → REVIEWED=1)', async () => {
    mockPostWith(AI_REVIEW.REVIEWING);
    renderDetail();
    await settleInitialFetch();

    expect(postFetches()).toBe(1);

    // The reviewer finishes before the next tick: the poll must pick it up...
    mockPostWith(AI_REVIEW.REVIEWED);
    await advance(5000);
    expect(postFetches()).toBe(2);

    // ...and then stop, because a completed post has nothing left to wait for.
    await advance(10_000);
    expect(postFetches()).toBe(2);
  });
});

/**
 * Regression: a prompt post is reviewed by prompt-review-agent whether or not
 * the prompt embeds a code fence. The old render gate was `hasCodeBlock`, so a
 * plain prompt's finished review was fetched only when a fenced block happened
 * to exist. The first test here is red on that implementation.
 */
describe('PostDetailPage prompt review rendering', () => {
  const PROMPT_POST = {
    ...POST,
    id: '77',
    title: 'Prompt without a code fence',
    content: 'Write a haiku about {{topic}}.',
    postType: 'prompt',
    aiReviewed: AI_REVIEW.REVIEWED,
    aiReviewScore: 80,
  };

  const PROMPT_REVIEW = {
    postId: '77',
    reviewer: 'prompt-review-agent',
    score: 80,
    severity: 'low',
    isApproved: true,
    codeQuality: 'The structure is clear.',
    securityConcerns: 'No misuse risk found.',
    optimizationSuggestions: 'Name the expected output format.',
    reviewedAt: '2026-12-01T10:00:00',
  };

  function mockPromptPost() {
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/77') return { data: { code: 200, data: PROMPT_POST } };
      if (url === '/comments/post/77') return { data: { code: 200, data: [] } };
      if (url === '/agent-logs/post/77/latest') return { data: { code: 200, data: PROMPT_REVIEW } };
      if (url === '/agent-logs/post/77') return { data: { code: 200, data: [PROMPT_REVIEW] } };
      return { data: { code: 200, data: null } };
    });
  }

  beforeEach(() => {
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
  });

  it('renders the finished prompt review on a prompt post with no code fence', async () => {
    mockPromptPost();
    renderDetail('77');

    expect(await screen.findByTestId('review-voucher')).toBeInTheDocument();
    expect(screen.getByText('prompt-review-agent')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/agent-logs/post/77/latest');
    // The history toggle is part of the same card and must be offered too.
    expect(screen.getByRole('button', { name: /Review History/i })).toBeInTheDocument();
  });

  it('opens the prompt post review history', async () => {
    mockPromptPost();
    renderDetail('77');

    fireEvent.click(await screen.findByRole('button', { name: /Review History/i }));
    expect(await screen.findByText('past review rounds (newest first)')).toBeInTheDocument();
  });

  it('keeps the text-post gate: no code fence means no review request', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/42') return { data: { code: 200, data: { ...POST, aiReviewed: AI_REVIEW.REVIEWED } } };
      if (url === '/comments/post/42') return { data: { code: 200, data: [] } };
      return { data: { code: 200, data: null } };
    });
    renderDetail();

    await screen.findByRole('heading', { level: 1, name: 'Building a RAG pipeline' });
    expect(screen.queryByTestId('review-voucher')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith('/agent-logs/post/42/latest');
  });

  it('still renders a completed review for a text post that contains a code fence', async () => {
    const codePost = { ...POST, aiReviewed: AI_REVIEW.REVIEWED, content: '```js\nconst x = 1;\n```' };
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/42') return { data: { code: 200, data: codePost } };
      if (url === '/comments/post/42') return { data: { code: 200, data: [] } };
      if (url === '/agent-logs/post/42/latest') {
        return { data: { code: 200, data: { ...PROMPT_REVIEW, postId: '42', reviewer: 'code-review-agent' } } };
      }
      if (url === '/agent-logs/post/42') return { data: { code: 200, data: [] } };
      return { data: { code: 200, data: null } };
    });
    renderDetail();

    expect(await screen.findByTestId('review-voucher')).toBeInTheDocument();
    expect(screen.getByText('code-review-agent')).toBeInTheDocument();
  });
});

/**
 * Regression: a create that the audit filter holds is still answered 200 with a
 * CommentVo, so the page used to toast "Comment posted" and add one to the local
 * count — a comment nobody can see, reported as published. A failed create had
 * no handler at all, and a failed comments read fell through to the empty state.
 */
describe('PostDetailPage comment state', () => {
  const toastMessages = () => useToastStore.getState().toasts.map((toast) => toast.message);
  const textarea = () => screen.getByPlaceholderText(/Write your comment/) as HTMLTextAreaElement;

  beforeEach(() => {
    get.mockReset();
    postApi.mockReset();
    useToastStore.setState({ toasts: [] });
    useAuthStore.setState({
      token: 'token',
      refreshToken: null,
      user: { id: '7', username: 'shing' },
      isAuthenticated: true,
    });
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/42') return { data: { code: 200, data: POST } };
      if (url === '/comments/post/42') return { data: { code: 200, data: [] } };
      return { data: { code: 200, data: null } };
    });
  });

  async function submitComment(content = 'A comment worth keeping') {
    renderDetail();
    await screen.findByRole('heading', { level: 1, name: 'Building a RAG pipeline' });
    fireEvent.change(textarea(), { target: { value: content } });
    fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
  }

  it('says a held comment will appear after review and does not increment the count (status 2)', async () => {
    postApi.mockResolvedValueOnce({ data: { code: 200, data: { id: '99', status: 2 } } });

    await submitComment();

    await waitFor(() =>
      expect(toastMessages()).toContain('Submitted — it will appear after review.'),
    );
    expect(toastMessages()).not.toContain('Comment posted');
    // The server's count already excludes held comments, so the title stays at 3.
    expect(screen.getByLabelText('3 comments')).toBeInTheDocument();
    expect(screen.queryByLabelText('4 comments')).not.toBeInTheDocument();
    expect(textarea().value).toBe('');
  });

  it('keeps a published comment on the original success path (status 1)', async () => {
    postApi.mockResolvedValueOnce({ data: { code: 200, data: { id: '99', status: 1 } } });

    await submitComment();

    await waitFor(() => expect(toastMessages()).toContain('Comment posted'));
    expect(toastMessages()).not.toContain('Submitted — it will appear after review.');
    expect(screen.getByLabelText('4 comments')).toBeInTheDocument();
    expect(textarea().value).toBe('');
  });

  it('reports a rejected create with the server sentence and keeps the typed text', async () => {
    postApi.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 400'), {
        isAxiosError: true,
        response: { data: { message: 'Comment rejected by the moderation filter' } },
      }),
    );

    await submitComment('These words must survive the failure');

    await waitFor(() =>
      expect(toastMessages()).toContain('Comment rejected by the moderation filter'),
    );
    expect(toastMessages()).not.toContain('Comment posted');
    expect(textarea().value).toBe('These words must survive the failure');
    expect(screen.getByLabelText('3 comments')).toBeInTheDocument();
  });

  it('renders a retryable error, not the no-comments empty state, when the list fails', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/posts/42') return { data: { code: 200, data: POST } };
      if (url === '/comments/post/42') throw new Error('Network Error');
      return { data: { code: 200, data: null } };
    });

    renderDetail();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Failed to load comments');
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
    expect(screen.queryByText('No comments')).not.toBeInTheDocument();
  });
});
