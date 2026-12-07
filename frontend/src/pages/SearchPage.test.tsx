import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import SearchPage from './SearchPage';
import { apiClient } from '../api/client';

/**
 * Item 133: `/search` ignored `tagId`, so a tag chip's link landed on a page
 * that ran (or refused to run) a free-text query. The tag filter must reach the
 * API on its own, and compose with a keyword when both are present.
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const POST = {
  id: '1',
  title: 'Building a RAG pipeline',
  content: 'A plain body.',
  summary: '',
  authorName: 'shing',
  categoryName: 'Agent 实战',
  viewCount: 10,
  likeCount: 2,
  commentCount: 0,
  status: 1,
  createTime: '2026-12-01T10:00:00.000Z',
  aiReviewed: 0,
  aiReviewScore: 0,
  postType: 'post',
};

function renderPage(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function postCalls() {
  return get.mock.calls.filter(([url]) => url === '/posts');
}

describe('SearchPage tag filter', () => {
  beforeEach(() => {
    get.mockReset();
    get.mockImplementation(async (url: string) => {
      if (url === '/channels') return { data: { code: 200, data: [] } } as never;
      if (url === '/posts') {
        return {
          data: {
            code: 200,
            data: { page: 1, size: 10, total: 1, pages: 1, list: [POST] },
          },
        } as never;
      }
      throw new Error('unexpected request: ' + url);
    });
  });

  it('queries the listing with only a tagId, no keyword', async () => {
    renderPage('/search?tagId=7');

    expect(await screen.findByText('Building a RAG pipeline')).toBeInTheDocument();

    const calls = postCalls();
    expect(calls).toHaveLength(1);
    const params = calls[0][1]?.params as Record<string, unknown>;
    expect(params.tagId).toBe(7);
    expect(params.keyword).toBeUndefined();
  });

  it('sends tagId alongside a keyword when both are present', async () => {
    renderPage('/search?q=rag&tagId=7');

    await screen.findByText('Building a RAG pipeline');

    const params = postCalls()[0][1]?.params as Record<string, unknown>;
    expect(params.tagId).toBe(7);
    expect(params.keyword).toBe('rag');
  });

  it('ignores a malformed tagId instead of sending NaN', async () => {
    renderPage('/search?tagId=not-a-number');

    await Promise.resolve();
    expect(postCalls()).toHaveLength(0);
  });
});

/** A search that failed is not a search with no matches. */
describe('SearchPage failure state', () => {
  function mockSearch(fetchPosts: () => Promise<unknown>) {
    get.mockImplementation(async (url: string) => {
      if (url === '/channels') return { data: { code: 200, data: [] } } as never;
      if (url === '/posts') return (await fetchPosts()) as never;
      throw new Error('unexpected request: ' + url);
    });
  }

  it('announces the failure instead of the no-results empty state', async () => {
    mockSearch(async () => {
      throw new Error('search down');
    });
    renderPage('/search?q=rag');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(i18next.t('common:listLoadFailed'));
    expect(
      screen.queryByText(i18next.t('common:search.page.empty.title')),
    ).not.toBeInTheDocument();
  });

  it('keeps the empty state when the search succeeds with no results', async () => {
    mockSearch(async () => ({
      data: { code: 200, data: { page: 1, size: 10, total: 0, pages: 0, list: [] } },
    }));
    renderPage('/search?q=zzz&channel=debug');

    expect(
      await screen.findByText(i18next.t('common:search.page.empty.title')),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('retries with the keyword and filters kept, then renders the results', async () => {
    const user = userEvent.setup();
    let attempts = 0;
    mockSearch(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('search down');
      return {
        data: {
          code: 200,
          data: { page: 1, size: 10, total: 1, pages: 1, list: [POST] },
        },
      };
    });
    renderPage('/search?q=rag&channel=debug');

    await screen.findByRole('alert');
    const input = screen.getByPlaceholderText(
      i18next.t('common:search.page.placeholder'),
    ) as HTMLInputElement;
    expect(input.value).toBe('rag');

    await user.click(screen.getByRole('button', { name: i18next.t('common:retry') }));

    expect(await screen.findByText('Building a RAG pipeline')).toBeInTheDocument();
    expect(
      (screen.getByPlaceholderText(i18next.t('common:search.page.placeholder')) as HTMLInputElement)
        .value,
    ).toBe('rag');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const calls = postCalls();
    const params = calls[calls.length - 1][1]?.params as Record<string, unknown>;
    expect(params.keyword).toBe('rag');
    expect(params.channelSlug).toBe('debug');
  });
});
