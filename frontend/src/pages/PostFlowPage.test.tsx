import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostFlowPage from './PostFlowPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const post = (id: string, overrides: Partial<Record<string, unknown>> = {}) => ({
  id,
  title: 'Post ' + id,
  content: 'body',
  summary: 'a short preview',
  authorName: 'shing',
  categoryName: 'Debug',
  viewCount: 0,
  likeCount: 0,
  commentCount: 0,
  status: 1,
  createTime: '2026-12-01T00:00:00Z',
  aiReviewed: 0,
  aiReviewScore: 0,
  postType: 'post',
  ...overrides,
});

const evidence = {
  logId: 'log-2',
  postId: '2',
  postTitle: 'Post 2',
  score: 8.2,
  severity: 'high',
  isApproved: false,
  reviewedAt: '2026-12-01T01:00:00Z',
};

function mockBackend(posts: ReturnType<typeof post>[], options: { adminQueue?: unknown[] } = {}) {
  get.mockImplementation(async (url: string) => {
    if (url === '/posts') {
      return { data: { code: 200, data: { list: posts } } } as never;
    }
    if (url === '/agent-logs/user/42') {
      return { data: { code: 200, data: [evidence] } } as never;
    }
    if (url === '/admin/pending-posts') {
      return { data: { code: 200, data: options.adminQueue ?? [] } } as never;
    }
    return { data: { code: 200, data: null } } as never;
  });
}

function renderPage(entry = '/flow') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <PostFlowPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function rowFor(title: string): Promise<HTMLElement> {
  const row = (await screen.findByText(title)).closest('[data-testid="flow-post-row"]');
  if (!row) throw new Error('no flow row for ' + title);
  return row as HTMLElement;
}

describe('PostFlowPage: review is not a publishing gate', () => {
  beforeEach(() => {
    get.mockReset();
    useAuthStore.getState().setAuth('token', { id: '42', username: 'shing' }, 'refresh');
  });

  afterEach(() => {
    useAuthStore.getState().logout();
  });

  it('renders an ACTIVE post with a failed review as published, never pending or unpublished', async () => {
    mockBackend([
      post('1', { title: 'Published despite failed review', status: 1, aiReviewed: 3 }),
      post('2', { title: 'Published and reviewed', status: 1, aiReviewed: 1, aiReviewScore: 0.82 }),
      post('3', { title: 'Held at the gate', status: 2, aiReviewed: 0 }),
      post('4', { title: 'Rejected by a human', status: 3, aiReviewed: 0, rejectionReason: 'Spam' }),
    ]);

    renderPage();

    const failedRow = await rowFor('Published despite failed review');
    expect(failedRow).toHaveAttribute('data-publish-state', 'published');
    expect(failedRow).toHaveAttribute('data-stage', 'publishedReviewFailed');
    expect(within(failedRow).getByTestId('post-status-badge')).toHaveTextContent('Active');
    expect(within(failedRow).getByTestId('ai-review-badge')).toHaveTextContent('AI review: Failed');
    expect(within(failedRow).getByTestId('flow-stage')).toHaveTextContent(
      'Published · AI review failed',
    );
    expect(within(failedRow).getByText(/post stays published/i)).toBeInTheDocument();
    // The A3 assertion: nothing in this row may call the post pending or unpublished.
    expect(
      within(failedRow).queryByText(/pending review|not published|unpublished|awaiting publication/i),
    ).toBeNull();

    const heldRow = await rowFor('Held at the gate');
    expect(heldRow).toHaveAttribute('data-publish-state', 'held');
    expect(heldRow).toHaveAttribute('data-stage', 'held');
    expect(within(heldRow).getByTestId('post-status-badge')).toHaveTextContent('Pending review');
    expect(within(heldRow).queryByTestId('flow-evidence')).toBeNull();

    const rejectedRow = await rowFor('Rejected by a human');
    expect(rejectedRow).toHaveAttribute('data-publish-state', 'rejected');
    expect(within(rejectedRow).getByTestId('post-status-badge')).toHaveTextContent('Rejected');
    expect(within(rejectedRow).getByTestId('rejection-reason')).toHaveTextContent('Spam');
  });

  it('states on the flow diagram that review runs after publish and cannot gate it', async () => {
    mockBackend([post('1')]);

    renderPage();

    expect(await screen.findByTestId('flow-review-not-a-gate')).toHaveTextContent(
      /runs after a post is already published/i,
    );
    expect(screen.getByTestId('flow-review-lane-note')).toHaveTextContent(
      /never gates publishing/i,
    );
    expect(screen.getByText('AI review · after publish')).toBeInTheDocument();
  });

  it('shows the stored review evidence for a completed review', async () => {
    mockBackend([post('2', { title: 'Published and reviewed', status: 1, aiReviewed: 1 })]);

    renderPage();

    const row = await rowFor('Published and reviewed');
    expect(await within(row).findByTestId('flow-evidence')).toHaveTextContent('82/100');
  });

  it('highlights the post named in the ?post= parameter after a held submission', async () => {
    mockBackend([post('7', { title: 'Held just now', status: 2 })]);

    renderPage('/flow?post=7');

    expect(await screen.findByTestId('flow-just-submitted')).toBeInTheDocument();
    expect(await rowFor('Held just now')).toHaveClass('border-vibe-accent');
  });

  it('reads the human review queue for an admin and links to it', async () => {
    useAuthStore
      .getState()
      .setAuth('token', { id: '42', username: 'shing', role: 'ADMIN' }, 'refresh');
    mockBackend([post('1')], {
      adminQueue: [
        { id: 11, title: 'One', status: 2 },
        { id: 12, title: 'Two', status: 2 },
      ],
    });

    renderPage();

    expect(
      await screen.findByText('2 posts are waiting for a human decision.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the review queue/ })).toHaveAttribute(
      'href',
      '/admin/audit',
    );
  });
});
