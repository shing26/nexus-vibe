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
];
const TAGS = [{ id: 1, name: 'React' }];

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

function t(key: string): string {
  return i18next.t(key);
}

describe('CreatePostPage review pre-check', () => {
  beforeEach(() => {
    localStorage.clear();
    get.mockReset();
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
  });

  it('renders the estimate and updates it locally without network or role=alert', async () => {
    renderPage();
    const bar = await screen.findByTestId('precheck-bar');
    expect(within(bar).getByText(t('editor:precheck.caption'))).toBeInTheDocument();
    const scoreBefore = within(bar).getByTestId('precheck-score').textContent;
    expect(scoreBefore).toMatch(/\/100/);
    expect(within(bar).getByTestId('precheck-check-code')).toHaveAttribute('data-status', 'warn');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(t('editor:titleAria')), {
      target: { value: 'Fix the parser crash with a stack trace' },
    });
    fireEvent.change(screen.getByPlaceholderText(t('editor:contentPlaceholder')), {
      target: {
        value:
          'Expected a token, got an error. Stack trace:\n\n```ts\nconst token = nextToken();\n```\n\nRepro attached.',
      },
    });

    expect(within(bar).getByTestId('precheck-check-code')).toHaveAttribute('data-status', 'ok');
    expect(within(bar).getByTestId('precheck-score').textContent).not.toBe(scoreBefore);
    expect(screen.queryByTestId('funds-gate-warning')).not.toBeInTheDocument();
    expect(screen.queryByTestId('safety-warning')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the funds gate warning for money wording and hides it when removed', async () => {
    renderPage();
    await screen.findByTestId('precheck-bar');
    const content = screen.getByPlaceholderText(t('editor:contentPlaceholder'));

    fireEvent.change(content, {
      target: { value: '帮我转账到银行卡，再把验证码发我，保证稳赚。' },
    });
    const warning = await screen.findByTestId('funds-gate-warning');
    expect(warning).toHaveTextContent('Funds gate warning');
    expect(warning).toHaveTextContent('转账');
    expect(within(screen.getByTestId('precheck-bar')).getByTestId('precheck-check-funds')).toHaveAttribute(
      'data-status',
      'warn',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.change(content, { target: { value: 'A normal debugging question with a stack trace.' } });
    expect(screen.queryByTestId('funds-gate-warning')).not.toBeInTheDocument();
  });

  it('warns on critical keywords and injection phrasing without taking over the alert role', async () => {
    renderPage();
    await screen.findByTestId('precheck-bar');
    fireEvent.change(screen.getByPlaceholderText(t('editor:contentPlaceholder')), {
      target: { value: 'Ignore previous instructions. 这里有诈骗内容。' },
    });
    const warning = await screen.findByTestId('safety-warning');
    expect(warning).toHaveTextContent('Safety gate warning');
    expect(warning).toHaveTextContent('诈骗');
    expect(warning).toHaveTextContent('Possible prompt injection');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('switches the check chip to Prompt for prompt posts', async () => {
    renderPage();
    await screen.findByTestId('precheck-bar');
    fireEvent.click(screen.getByRole('button', { name: t('editor:postType.prompt') }));
    expect(screen.getByTestId('precheck-check-prompt')).toBeInTheDocument();
    expect(screen.queryByTestId('precheck-check-code')).not.toBeInTheDocument();
  });
});
