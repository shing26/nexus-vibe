import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import CreatePostPage from './CreatePostPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const CHANNELS = [
  { id: 5, name: 'Vibe Coding 经验', description: '', slug: 'vibe-coding', sortOrder: 5 },
  { id: 6, name: 'Agent 实战', description: '', slug: 'agents', sortOrder: 6 },
];
const TAGS = [{ id: 1, name: 'agent' }];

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

function signIn() {
  useAuthStore.setState({
    token: 'token',
    refreshToken: null,
    user: { id: '2', username: 'testuser', role: 'USER' },
    isAuthenticated: true,
  });
}

describe('CreatePostPage visual alignment', () => {
  beforeEach(() => {
    localStorage.clear();
    get.mockReset();
    get.mockImplementation(async (url: string) => {
      if (url === '/channels') return { data: { code: 200, data: CHANNELS } } as never;
      if (url === '/tags') return { data: { code: 200, data: TAGS } } as never;
      throw new Error('unexpected request: ' + url);
    });
  });

  it('renders the composer shell with templates in the sample order and the pre-check strip', async () => {
    signIn();
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: t('editor:studioTitle') })).toBeInTheDocument();
    const templates = screen
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('aria-pressed'))
      .slice(0, 4)
      .map((button) => button.textContent);
    expect(templates).toEqual([
      t('editor:templates.agents.label'),
      t('editor:templates.debug.label'),
      t('editor:templates.prompt.label'),
      t('editor:templates.showcase.label'),
    ]);
    expect(screen.getByTestId('precheck-bar')).toBeInTheDocument();
    expect(screen.getByText(t('editor:precheck.queueNote'))).toBeInTheDocument();
  });

  it('renders the guest notice with sign-in/register links only when signed out', async () => {
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
    renderPage();
    const banner = await screen.findByTestId('guest-publish-banner');
    expect(banner).toHaveTextContent(t('editor:guestBanner'));
    expect(within(banner).getByRole('link', { name: t('editor:guestLogin') })).toHaveAttribute('href', '/login');
    expect(within(banner).getByRole('link', { name: t('editor:guestRegister') })).toHaveAttribute('href', '/register');
  });

  it('hides the guest notice for a signed-in author', async () => {
    signIn();
    renderPage();
    await screen.findByTestId('precheck-bar');
    expect(screen.queryByTestId('guest-publish-banner')).not.toBeInTheDocument();
  });

  it('presents pre-check as a warning banner with evidence hints, funds line and a local run action', async () => {
    signIn();
    renderPage();
    const bar = await screen.findByTestId('precheck-bar');
    expect(bar.className).toContain('bg-vibe-warning/15');

    fireEvent.change(screen.getByTestId('publish-title'), {
      target: { value: '给 Agent 工具调用加审计日志' },
    });
    fireEvent.change(screen.getByTestId('publish-content'), {
      target: { value: '调用退款接口前需要人工门禁。\n\n```python\nrefund(order_id)\n```' },
    });

    const funds = within(bar).getByTestId('funds-gate-warning');
    expect(funds).toHaveTextContent('退款');
    expect(funds).toHaveTextContent(t('editor:precheck.fundsTitle').split('{{')[0].trim());
    expect(within(bar).getByTestId('precheck-score').textContent).toMatch(/\/100/);

    const run = within(bar).getByRole('button', { name: t('editor:precheck.runButton') });
    fireEvent.click(run);
    expect(within(bar).getByText(new RegExp(t('editor:precheck.ranAt').split('{{')[0].trim()))).toBeInTheDocument();
  });

  it('keeps rendered tags as removable chips and the prompt fields below the first screen', async () => {
    signIn();
    renderPage();
    await screen.findByTestId('precheck-bar');
    const tagInput = screen.getByTestId('publish-tags');
    fireEvent.change(tagInput, { target: { value: 'agent, 审计' } });
    expect(screen.getByText('#agent')).toBeInTheDocument();
    expect(screen.getByText('#审计')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: i18next.t('editor:removeTagAria', { name: '审计' }) }));
    expect(screen.getByText('#agent')).toBeInTheDocument();
    expect(screen.queryByText('#审计')).not.toBeInTheDocument();

    const promptFields = screen.getByTestId('prompt-config-fields');
    expect(within(promptFields).getByRole('button', { name: t('editor:postType.prompt') })).toBeInTheDocument();
    expect(within(promptFields).getByPlaceholderText(t('editor:promptConfig.exampleInputPlaceholder'))).toBeInTheDocument();
  });

  it('shows the device-local draft rail card with truthful counts', async () => {
    signIn();
    localStorage.setItem(
      'nexus_vibe_drafts',
      JSON.stringify([{ id: 1, title: 'A', content: 'x' }, { id: 2, title: 'B', content: 'y' }]),
    );
    renderPage();
    await screen.findByTestId('precheck-bar');
    const rail = screen.getByRole('complementary');
    expect(within(rail).getByText(t('editor:rail.my'))).toBeInTheDocument();
    expect(within(rail).getByText(t('editor:rail.localDraftTitle'))).toBeInTheDocument();
    expect(within(rail).getByText('2')).toBeInTheDocument();
  });
});
