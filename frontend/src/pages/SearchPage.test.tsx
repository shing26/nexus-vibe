import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
