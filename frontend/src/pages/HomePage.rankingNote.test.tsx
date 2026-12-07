import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import HomePage from './HomePage';
import { apiClient } from '../api/client';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const POST = {
  id: '1',
  title: 'Retried feed post',
  content: '',
  summary: '',
  authorName: 'shing',
  categoryName: 'Agent 实战',
  viewCount: 0,
  likeCount: 0,
  commentCount: 0,
  status: 1,
  createTime: '2026-12-01T10:00:00.000Z',
  aiReviewed: 0,
  aiReviewScore: 0,
  postType: 'post',
};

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

describe('HomePage ranking note', () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: { code: 200, data: { list: [], total: '0', page: 1, size: 10, pages: 0 } } });
  });

  it('explains the hot order without a hover, and follows tab changes', async () => {
    const user = userEvent.setup();
    renderHome();

    const note = await screen.findByTestId('ranking-note');
    expect(note).toHaveTextContent(/heat/i);

    await user.click(screen.getByRole('button', { name: /Latest/i }));
    expect(screen.getByTestId('ranking-note')).toHaveTextContent(/newest first/i);
  });
});

/** B8-B: the feed's failure must not wear the empty-feed copy. */
describe('HomePage failure state', () => {
  beforeEach(() => {
    get.mockReset();
  });

  // The featured strip above the feed also reads the API; only the /posts
  // request carries the failure under test.
  function mockHome(fetchPosts: () => Promise<unknown>) {
    get.mockImplementation(async (url: string) => {
      if (url === '/showcase') return { data: { code: 200, data: null } } as never;
      if (url === '/posts') return (await fetchPosts()) as never;
      throw new Error('unexpected request: ' + url);
    });
  }

  it('announces the failure and hides the empty-feed CTA', async () => {
    mockHome(async () => {
      throw new Error('feed down');
    });
    renderHome();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(i18next.t('common:listLoadFailed'));
    expect(screen.queryByText(i18next.t('home:empty.hot.title'))).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: i18next.t('home:empty.hot.actionLabel') }),
    ).not.toBeInTheDocument();
  });

  it('keeps the empty-feed copy when the feed succeeds with no posts', async () => {
    mockHome(async () => ({
      data: { code: 200, data: { list: [], total: '0', page: 1, size: 10, pages: 0 } },
    }));
    renderHome();

    expect(await screen.findByText(i18next.t('home:empty.hot.title'))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('retries the feed and renders the posts', async () => {
    const user = userEvent.setup();
    let attempts = 0;
    mockHome(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('feed down');
      return {
        data: {
          code: 200,
          data: { list: [POST], total: '1', page: 1, size: 10, pages: 1 },
        },
      };
    });
    renderHome();

    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: i18next.t('common:retry') }));

    expect(await screen.findByText('Retried feed post')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
