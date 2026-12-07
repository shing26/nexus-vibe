import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TagsPage from './TagsPage';
import { apiClient } from '../api/client';

/**
 * Item 133: a tag chip used to link to free-text search (`/search?q=name`),
 * which answered a different question than "posts carrying this tag". The chip
 * must now carry the tag id into the filtered listing.
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TagsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TagsPage directory links', () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({
      data: {
        code: 200,
        data: [
          { tagId: 7, name: 'RAG', postCount: 3 },
          { tagId: 2, name: 'Claude', postCount: 1 },
        ],
      },
    } as never);
  });

  it('points each chip at the tag-filtered listing by id', async () => {
    renderPage();

    const rag = await screen.findByRole('link', { name: /RAG/ });
    expect(rag).toHaveAttribute('href', '/search?tagId=7');

    const claude = screen.getByRole('link', { name: /Claude/ });
    expect(claude).toHaveAttribute('href', '/search?tagId=2');
  });

  it('no longer sends chips to free-text search', async () => {
    renderPage();

    const rag = await screen.findByRole('link', { name: /RAG/ });
    expect(rag.getAttribute('href')).not.toContain('q=');
  });
});
