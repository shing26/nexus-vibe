import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Sidebar from './Sidebar';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

/**
 * The sidebar's Messages row carries the unread count: the link's accessible
 * name includes it, the visible badge is decorative, and a signed-out visitor
 * never asks the server for a mailbox they do not have.
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

function renderSidebar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <Sidebar />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockApi(unreadCount: number) {
  get.mockImplementation(async (url: string) => {
    if (url === '/messages/unread/count') {
      return { data: { code: 200, data: { count: unreadCount } } } as never;
    }
    if (url === '/status/capabilities') {
      return { data: { code: 200, data: [] } } as never;
    }
    if (url === '/agent-logs/ticker') {
      return { data: { code: 200, data: [] } } as never;
    }
    throw new Error('unexpected request: ' + url);
  });
}

describe('Sidebar unread badge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
  });

  it('names the Messages row with its unread count and marks the badge decorative', async () => {
    mockApi(3);
    useAuthStore.setState({
      token: 't',
      refreshToken: null,
      isAuthenticated: true,
      user: { id: '7', username: 'shing' },
    });

    renderSidebar();

    const link = await screen.findByRole(
      'link',
      { name: 'Messages (3 unread)' },
      { timeout: 3000 },
    );
    expect(link).toHaveAttribute('href', '/user/messages');

    const badge = await screen.findByTestId('unread-badge', {}, { timeout: 3000 });
    expect(badge).toHaveTextContent('3');
    expect(badge).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows no badge when the mailbox is empty', async () => {
    mockApi(0);
    useAuthStore.setState({
      token: 't',
      refreshToken: null,
      isAuthenticated: true,
      user: { id: '7', username: 'shing' },
    });

    renderSidebar();

    await waitFor(() => expect(get).toHaveBeenCalledWith('/messages/unread/count'));
    expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Messages' })).toBeInTheDocument();
  });

  it('keeps the community group to the nine sample entries and leaves Discover off the rail', () => {
    mockApi(0);
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });

    renderSidebar();

    const community = screen.getByTestId('community-nav');
    const entries = Array.from(community.children).filter(
      (el) => el.tagName === 'A' || el.tagName === 'DETAILS',
    );
    // Seven channels + the tag directory + service status / recent reviews = nine.
    expect(entries).toHaveLength(9);
    expect(entries.slice(0, 8).map((el) => el.getAttribute('href'))).toEqual([
      '/channel/announcements',
      '/channel/prompts',
      '/channel/showcase',
      '/channel/agents',
      '/channel/vibe-coding',
      '/channel/debug',
      '/channel/resources',
      '/tags',
    ]);
    expect(entries[8].querySelector('summary')).toHaveTextContent(
      'Service status & recent reviews',
    );
    expect(screen.queryByRole('link', { name: /discover/i })).not.toBeInTheDocument();
  });

  it('does not request an unread count for a signed-out visitor', async () => {
    mockApi(3);
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });

    renderSidebar();

    // The sidebar's other queries still run; the mailbox one must not.
    await waitFor(() => expect(get).toHaveBeenCalledWith('/agent-logs/ticker'));
    expect(
      get.mock.calls.some(([url]) => url === '/messages/unread/count'),
    ).toBe(false);
    expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
  });
});
