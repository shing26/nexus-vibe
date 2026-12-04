import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardPage from './DashboardPage';
import { apiClient } from '../api/client';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const post = vi.mocked(apiClient.post);

const dashboard = {
  code: 200,
  data: { totalPosts: 12, pendingAudits: 1, todayPosts: 3 },
};

const pendingPost = {
  id: 1,
  title: 'Pending post',
  authorName: 'ada',
  categoryName: 'Java',
};

const channelStats = [{ id: 1, slug: 'prompts', postCount: 4 }];

function serve(routes: Record<string, () => Promise<unknown>>) {
  get.mockImplementation(async (url: string) => {
    const route = routes[url];
    if (!route) throw new Error('unexpected request: ' + url);
    return { data: await route() } as never;
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function calls(url: string) {
  return get.mock.calls.filter(([requested]) => requested === url).length;
}

describe('DashboardPage query failures', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('keeps an empty audit queue distinct from a failed audit queue', async () => {
    serve({
      '/admin/dashboard': async () => dashboard,
      '/channels/stats': async () => ({ code: 200, data: channelStats }),
      '/admin/audit/posts': async () => {
        if (calls('/admin/audit/posts') === 1) throw new Error('queue down');
        return { code: 200, data: [pendingPost] };
      },
    });

    renderPage();

    expect(await screen.findByText('Failed to load the pending audit queue')).toBeInTheDocument();
    expect(screen.getByText('queue down')).toBeInTheDocument();
    expect(screen.queryByText('Queue empty — all clear.')).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByText('Pending post')).toBeInTheDocument();
    expect(calls('/admin/audit/posts')).toBe(2);
    expect(calls('/admin/dashboard')).toBe(1);
    expect(calls('/channels/stats')).toBe(1);
  });

  it('retries only channel stats and never reports zero channels on failure', async () => {
    serve({
      '/admin/dashboard': async () => dashboard,
      '/admin/audit/posts': async () => ({ code: 200, data: [] }),
      '/channels/stats': async () => {
        if (calls('/channels/stats') === 1) throw new Error('stats down');
        return { code: 200, data: channelStats };
      },
    });

    renderPage();

    expect(await screen.findByText('Failed to load channel statistics')).toBeInTheDocument();
    expect(screen.queryByText('0 channels')).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByText('Prompt Workshop')).toBeInTheDocument();
    expect(calls('/channels/stats')).toBe(2);
    expect(calls('/admin/dashboard')).toBe(1);
    expect(calls('/admin/audit/posts')).toBe(1);
  });

  it('still shows the original empty copy when both secondary queries succeed empty', async () => {
    serve({
      '/admin/dashboard': async () => dashboard,
      '/admin/audit/posts': async () => ({ code: 200, data: [] }),
      '/channels/stats': async () => ({ code: 200, data: [] }),
    });

    renderPage();

    expect(await screen.findByText('Queue empty — all clear.')).toBeInTheDocument();
    expect(screen.getByText('0 channels')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not reset a password while Enter is composing, but keeps plain Enter working', async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({
      data: { data: { username: 'ada', tempPassword: 'Temp-1234' } },
    } as never);
    serve({
      '/admin/dashboard': async () => dashboard,
      '/admin/audit/posts': async () => ({ code: 200, data: [] }),
      '/channels/stats': async () => ({ code: 200, data: [] }),
    });

    renderPage();

    const input = await screen.findByPlaceholderText('username');
    await user.type(input, 'ada');

    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13, isComposing: true });
    expect(post).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 229 });
    expect(post).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/admin/users/reset-password', { username: 'ada' }),
    );
    expect(await screen.findByText('Temp-1234')).toBeInTheDocument();
  });
});
