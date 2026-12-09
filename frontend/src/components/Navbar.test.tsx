import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Navbar from './Navbar';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

/**
 * The signed-out top bar is the widest it gets: evidence, theme, language, login
 * and register. At 390px the register label pushed the row to 410px, so the
 * button now collapses to its icon below `sm`. It must keep its accessible name
 * while doing so — an icon-only control with no name is worse than the overflow.
 */

function renderNavbar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Navbar onOpenDrawer={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Navbar signed-out cluster', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
  });

  it('keeps the register control named when its label collapses on narrow bars', () => {
    renderNavbar();

    const register = screen.getByRole('link', { name: 'Register' });
    expect(register).toHaveAttribute('href', '/register');
    expect(screen.getByText('Register')).toHaveClass('sr-only', 'sm:not-sr-only');
  });

  it('keeps the login control named', () => {
    renderNavbar();

    expect(screen.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
  });

  it('keeps the logo named once its wordmark collapses below sm', () => {
    renderNavbar();

    // Slice C3: the wordmark is hidden under `sm` so the 375px row fits; the
    // link must still have a name, and the wordmark must still exist above sm.
    const logo = screen.getByRole('link', { name: 'Nexus-Vibe' });
    expect(logo).toHaveAttribute('href', '/');
    expect(screen.getByText('Nexus-Vibe')).toHaveClass('hidden', 'sm:inline');
  });
});

describe('Navbar user-menu unread badge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    get.mockReset();
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
  });

  function signIn() {
    useAuthStore.setState({
      token: 't',
      refreshToken: null,
      isAuthenticated: true,
      user: { id: '7', username: 'shing' },
    });
  }

  it('names the messages item with the unread count and hides the visible badge from screen readers', async () => {
    const user = userEvent.setup();
    signIn();
    get.mockResolvedValue({ data: { code: 200, data: { count: 3 } } });

    renderNavbar();
    await user.click(screen.getByRole('button', { name: 'User menu' }));

    const item = await screen.findByRole('menuitem', { name: 'Messages (3 unread)' });
    expect(item).toHaveAttribute('href', '/user/messages');
    const badge = screen.getByTestId('unread-badge');
    expect(badge).toHaveTextContent('3');
    expect(badge).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the plain Messages name when nothing is unread', async () => {
    const user = userEvent.setup();
    signIn();
    get.mockResolvedValue({ data: { code: 200, data: { count: 0 } } });

    renderNavbar();
    await user.click(screen.getByRole('button', { name: 'User menu' }));

    expect(await screen.findByRole('menuitem', { name: 'Messages' })).toBeInTheDocument();
    expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
  });

  it('does not request an unread count while signed out', async () => {
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });

    renderNavbar();

    await waitFor(() => expect(get).not.toHaveBeenCalled());
    expect(get.mock.calls.some(([url]) => url === '/messages/unread/count')).toBe(false);
  });
});
