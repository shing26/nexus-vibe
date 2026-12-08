import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import EditPostPage from './EditPostPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

/**
 * B10-B: the edit page used to navigate back to the detail page without
 * touching the query cache. The detail query tolerates one minute of staleness
 * and the app disables refetch-on-focus, so the reader kept seeing the
 * pre-edit copy. These tests pin the two sides of that contract: a successful
 * PUT invalidates the post's derived queries, a failed PUT invalidates nothing.
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), put: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const put = vi.mocked(apiClient.put);

const CHANNELS = [
  { id: 5, name: 'Vibe Coding 经验', description: '', slug: 'vibe-coding', sortOrder: 5 },
];

const POST = {
  id: '2',
  title: 'Original title',
  content: 'Original body',
  categoryId: 5,
  postType: 'post',
  promptMetadata: '',
};

function t(key: string): string {
  return i18next.t(key);
}

/** Fresh (long staleTime) preset caches, so any invalidation can only come from the save. */
function makeClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60 * 60 * 1000 } },
  });
  client.setQueryData(['post', '2'], { id: '2', title: 'Original title' });
  client.setQueryData(['posts'], [{ id: '2', title: 'Original title' }]);
  return client;
}

function renderPage(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/post/2/edit']}>
        <Routes>
          <Route path="/post/:id/edit" element={<EditPostPage />} />
          <Route path="/post/:id" element={<div>detail page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function renderLoadedPage(client: QueryClient) {
  const view = renderPage(client);
  await screen.findByDisplayValue('Original title');
  return view;
}

function save() {
  fireEvent.click(screen.getByRole('button', { name: t('editor:saveChanges') }));
}

describe('EditPostPage cache invalidation', () => {
  beforeEach(() => {
    get.mockReset();
    put.mockReset();
    useAuthStore.setState({
      token: 'token',
      refreshToken: null,
      user: { id: '2', username: 'testuser', role: 'USER' },
      isAuthenticated: true,
    });
    get.mockImplementation(async (url: string) => {
      if (url === '/channels') return { data: { code: 200, data: CHANNELS } } as never;
      if (url === '/posts/2') return { data: { code: 200, data: POST } } as never;
      throw new Error('unexpected request: ' + url);
    });
    put.mockResolvedValue({ data: { code: 200, data: {} } } as never);
  });

  it('marks the cached post and post list invalid after a successful save', async () => {
    const client = makeClient();
    await renderLoadedPage(client);

    expect(client.getQueryState(['post', '2'])?.isInvalidated).toBe(false);
    expect(client.getQueryState(['posts'])?.isInvalidated).toBe(false);

    save();
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));

    await waitFor(() =>
      expect(client.getQueryState(['post', '2'])?.isInvalidated).toBe(true),
    );
    expect(client.getQueryState(['posts'])?.isInvalidated).toBe(true);
  });

  it('invalidates nothing when the save fails, and still shows the error', async () => {
    put.mockRejectedValue({ response: { data: { message: 'Save rejected' } } } as never);
    const client = makeClient();
    await renderLoadedPage(client);

    save();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Save rejected');
    expect(client.getQueryState(['post', '2'])?.isInvalidated).toBe(false);
    expect(client.getQueryState(['posts'])?.isInvalidated).toBe(false);
  });

  it('still sends the same PUT path and body after an edit', async () => {
    const client = makeClient();
    await renderLoadedPage(client);

    fireEvent.change(screen.getByDisplayValue('Original title'), {
      target: { value: 'Edited title' },
    });
    fireEvent.change(screen.getByPlaceholderText(t('editor:contentEditPlaceholder')), {
      target: { value: 'Edited body' },
    });
    save();

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put.mock.calls[0][0]).toBe('/posts/2');
    expect(put.mock.calls[0][1]).toEqual({
      title: 'Edited title',
      categoryId: 5,
      content: 'Edited body',
      changeNote: '',
    });
  });
});
