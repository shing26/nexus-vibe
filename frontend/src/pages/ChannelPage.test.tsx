import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import ChannelPage from './ChannelPage';
import { apiClient } from '../api/client';
import channelPageSource from './ChannelPage.tsx?raw';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const POST = {
  id: '1',
  title: 'A prompt worth forking',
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
  postType: 'prompt',
};

function renderChannel(url = '/channel/prompts') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/channel/:slug" element={<ChannelPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function postParams() {
  return get.mock.calls
    .filter(([url]) => url === '/posts')
    .map(([, config]) => config?.params as Record<string, unknown>);
}

function mockChannel(fetchPosts: () => Promise<unknown>) {
  get.mockImplementation(async (url: string) => {
    if (url === '/channels') {
      return { data: { code: 200, data: [{ slug: 'prompts', name: 'Prompts' }] } } as never;
    }
    if (url === '/posts') return (await fetchPosts()) as never;
    throw new Error('unexpected request: ' + url);
  });
}

/**
 * A6-4 and B7, in their amended checkable form.
 *
 * <p>Mounting `ChannelPage` would need the router and query providers, so these
 * are source-level pins on the wiring: they fail if the URL-backed sort or the
 * toggle is removed. The A4-4 unanswered-panel pins are replaced by the reverse
 * assertion — B7 deleted the panel and its query, and the page must not grow
 * them back silently.</p>
 *
 * <p>Each assertion looks for the smallest string that would have to change
 * for the behaviour to disappear, rather than matching whole blocks of JSX,
 * so ordinary formatting does not make the test brittle.</p>
 */

const source = channelPageSource;

describe('ChannelPage wiring (B7, source-level)', () => {
  it('B7: the 等待回答 panel and its unanswered query are gone', () => {
    expect(source).not.toContain('waiting.ariaLabel');
    expect(source).not.toContain('/posts/unanswered');
    expect(source).not.toContain('useIsDesktop');
  });

  it('B7: the feed keeps its empty state as the only aside-shaped branch', () => {
    expect(source).toContain('<EmptyState preset="noPosts" {...emptyGuide} />');
  });
});

describe('ChannelPage ordering wiring (A6-4, source-level)', () => {
  it('A6-4: sort is read from useSearchParams and written through its setter', () => {
    expect(source).toContain('const [searchParams, setSearchParams] = useSearchParams();');
    expect(source).toMatch(
      /const sort = searchParams\.get\('sort'\) === 'liked' \? 'liked' : 'latest';/,
    );
    expect(source).toMatch(/nextParams\.set\('sort', 'liked'\)/);
    expect(source).toMatch(/nextParams\.delete\('sort'\)/);
    expect(source).toMatch(/setSearchParams\(nextParams/);
  });

  it('A6-4: sort is part of the posts query key', () => {
    expect(source).toMatch(/queryKey: \['posts', 'channel', slug, page, sort,/);
  });

  it('A6-4: the toggle renders both ordering options', () => {
    expect(source).toContain("(['latest', 'liked'] as const).map((option) => (");
    expect(source).toContain("option === 'latest' ? t('sortLatest') : t('sortLiked')");
    expect(source).toContain('aria-pressed={sort === option}');
  });
});

/**
 * B8-B: the feed's failure is not an invitation to post the first item. The
 * channel survives the error and the retry because it lives in the route.
 */
describe('ChannelPage failure state', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('announces the failure and hides the empty-state CTA', async () => {
    mockChannel(async () => {
      throw new Error('feed down');
    });
    renderChannel();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(i18next.t('common:listLoadFailed'));
    expect(
      screen.queryByText(i18next.t('channel:emptyGuides.prompts.title')),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', {
        name: i18next.t('channel:emptyGuides.prompts.actionLabel'),
      }),
    ).not.toBeInTheDocument();
  });

  it('keeps the empty state when the feed succeeds with no posts', async () => {
    mockChannel(async () => ({
      data: { code: 200, data: { list: [], page: 1, size: 10, total: 0, pages: 0 } },
    }));
    renderChannel();

    expect(
      await screen.findByText(i18next.t('channel:emptyGuides.prompts.title')),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('retries the feed and renders posts, keeping the channel in the request', async () => {
    const user = userEvent.setup();
    let attempts = 0;
    mockChannel(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('feed down');
      return {
        data: { code: 200, data: { list: [POST], page: 1, size: 10, total: 1, pages: 1 } },
      };
    });
    renderChannel();

    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: i18next.t('common:retry') }));

    expect(await screen.findByText('A prompt worth forking')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const params = postParams();
    expect(params).toHaveLength(2);
    expect(params[params.length - 1].channelSlug).toBe('prompts');
  });
});
