import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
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

/**
 * B8-B: a failed directory read must not look like "the community has no tags".
 * The alert replaces the empty-state CTA, and retry refetches the same query.
 */
describe('TagsPage failure state', () => {
  it('announces the failure and hides the empty-state CTA', async () => {
    get.mockRejectedValue(new Error('network down'));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(i18next.t('common:listLoadFailed'));
    expect(screen.queryByText(i18next.t('home:tags.emptyTitle'))).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: i18next.t('home:tags.emptyAction') }),
    ).not.toBeInTheDocument();
  });

  it('keeps the empty state when the directory succeeds with no tags', async () => {
    get.mockResolvedValue({ data: { code: 200, data: [] } } as never);
    renderPage();

    expect(await screen.findByText(i18next.t('home:tags.emptyTitle'))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('retries the failed request and renders the tags', async () => {
    const user = userEvent.setup();
    get.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce({
      data: { code: 200, data: [{ tagId: 7, name: 'RAG', postCount: 3 }] },
    } as never);
    renderPage();

    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: i18next.t('common:retry') }));

    expect(await screen.findByRole('link', { name: /RAG/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
