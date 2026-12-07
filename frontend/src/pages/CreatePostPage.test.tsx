import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import CreatePostPage from './CreatePostPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

/**
 * Item 133: the tag field used to be a draft-only string that never reached the
 * POST body. These tests pin the two load-bearing behaviours: typed names are
 * resolved to existing tag ids and submitted, and a name that matches no tag is
 * reported instead of silently dropped.
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const post = vi.mocked(apiClient.post);

const CHANNELS = [
  { id: 5, name: 'Vibe Coding 经验', description: '', slug: 'vibe-coding', sortOrder: 5 },
];

const TAGS = [
  { id: 1, name: 'React' },
  { id: 2, name: 'Tailwind CSS' },
];

function t(key: string): string {
  return i18next.t(key);
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CreatePostPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function fillRequiredFields(tags: string) {
  fireEvent.change(await screen.findByLabelText(t('editor:titleAria')), {
    target: { value: 'A post about tags' },
  });
  fireEvent.change(screen.getByPlaceholderText(t('editor:contentPlaceholder')), {
    target: { value: 'This body is long enough to publish.' },
  });
  if (tags) {
    fireEvent.change(screen.getByPlaceholderText(t('editor:tagsPlaceholder')), {
      target: { value: tags },
    });
  }
  fireEvent.click(screen.getByRole('button', { name: t('editor:publish') }));
}

describe('CreatePostPage tag submission', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    useAuthStore.setState({
      token: 'token',
      refreshToken: null,
      user: { id: '2', username: 'testuser', role: 'USER' },
      isAuthenticated: true,
    });
    get.mockImplementation(async (url: string) => {
      if (url === '/channels') return { data: { code: 200, data: CHANNELS } } as never;
      if (url === '/tags') return { data: { code: 200, data: TAGS } } as never;
      throw new Error('unexpected request: ' + url);
    });
    post.mockResolvedValue({ data: { code: 200, data: { postId: '123', status: 1 } } } as never);
  });

  it('resolves typed names (case-insensitive) to ids and submits them', async () => {
    renderPage();
    await fillRequiredFields('  react , TAILWIND CSS ,, ');

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));

    const body = post.mock.calls[0][1] as Record<string, unknown>;
    expect(body.tags).toEqual([1, 2]);
  });

  it('reports every unmatched name and does not publish', async () => {
    renderPage();
    await fillRequiredFields('react, Svelte, svelte');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Svelte');
    expect(alert).toHaveTextContent('svelte');
    expect(post).not.toHaveBeenCalled();
  });

  it('omits the tags field entirely when the input is empty', async () => {
    renderPage();
    await fillRequiredFields('');

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));

    const body = post.mock.calls[0][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty('tags');
  });
});
