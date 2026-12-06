import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AuditPage from './AuditPage';
import { apiClient } from '../api/client';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const post = vi.mocked(apiClient.post);

const pendingPost = {
  id: 1,
  title: 'Pending post',
  summary: 'A summary',
  authorName: 'ada',
  categoryName: 'Java',
  createTime: '2026-12-01T00:00:00',
  status: 2,
  safetySeverity: 'low',
  safetyClassification: 'Safe',
  safetyIsApproved: 0,
};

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
      <AuditPage />
    </QueryClientProvider>,
  );
}

function calls(url: string) {
  return get.mock.calls.filter(([requested]) => requested === url).length;
}

describe('AuditPage query failures and Enter guards', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('shows a local failure and retries only the held-comments query', async () => {
    serve({
      '/admin/pending-posts': async () => ({
        code: 200,
        message: 'ok',
        data: [pendingPost],
      }),
      '/admin/audit/comments': async () => {
        if (calls('/admin/audit/comments') === 1) throw new Error('comments down');
        return { code: 200, message: 'ok', data: [] };
      },
    });

    renderPage();

    expect(await screen.findByText('Failed to load held comments')).toBeInTheDocument();
    expect(screen.getByText('comments down')).toBeInTheDocument();
    expect(screen.queryByText('No comments held for audit.')).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByText('No comments held for audit.')).toBeInTheDocument();
    expect(calls('/admin/audit/comments')).toBe(2);
    expect(calls('/admin/pending-posts')).toBe(1);
  });

  it('keeps both original empty states on successful empty reads', async () => {
    serve({
      '/admin/pending-posts': async () => ({ code: 200, message: 'ok', data: [] }),
      '/admin/audit/comments': async () => ({ code: 200, message: 'ok', data: [] }),
    });

    renderPage();

    expect(await screen.findByText('No pending posts to review.')).toBeInTheDocument();
    expect(screen.getByText('No comments held for audit.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not reject while Enter is composing, but keeps plain Enter working', async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({ data: { code: 200 } } as never);
    serve({
      '/admin/pending-posts': async () => ({
        code: 200,
        message: 'ok',
        data: [pendingPost],
      }),
      '/admin/audit/comments': async () => ({
        code: 200,
        message: 'ok',
        data: [],
      }),
    });

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const reason = screen.getByPlaceholderText('Enter reason...');
    await user.type(reason, 'spam');

    fireEvent.keyDown(reason, { key: 'Enter', code: 'Enter', keyCode: 13, isComposing: true });
    expect(post).not.toHaveBeenCalled();

    fireEvent.keyDown(reason, { key: 'Enter', code: 'Enter', keyCode: 229 });
    expect(post).not.toHaveBeenCalled();

    fireEvent.keyDown(reason, { key: 'Enter', code: 'Enter', keyCode: 13 });
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/admin/audit/1', {
        action: 'REJECTED',
        reason: 'spam',
      }),
    );
  });
});

describe('AuditPage pending body', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  const fullBody =
    'The complete pending body, long enough that the queue row has to wrap it instead of letting it push the layout wider.';

  function serveQueue(posts: unknown[]) {
    serve({
      '/admin/pending-posts': async () => ({ code: 200, message: 'ok', data: posts }),
      '/admin/audit/comments': async () => ({ code: 200, message: 'ok', data: [] }),
    });
  }

  it('expands and collapses the full body of a pending post from the queue row', async () => {
    const user = userEvent.setup();
    serveQueue([{ ...pendingPost, content: fullBody }]);

    renderPage();

    expect(await screen.findByText('A summary')).toBeInTheDocument();
    // The queue only carried the summary before expansion.
    expect(screen.queryByText(fullBody)).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'View full text' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);

    const body = await screen.findByText(fullBody);
    expect(body).toHaveClass('whitespace-pre-wrap', 'overflow-y-auto', 'break-words');
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Collapse' }));

    expect(screen.queryByText(fullBody)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View full text' })).toBeInTheDocument();
  });

  it('falls back to the summary and names the absent body when content is missing or blank', async () => {
    serveQueue([
      { ...pendingPost, id: 1, title: 'Missing body', summary: 'Summary of missing body', content: null },
      { ...pendingPost, id: 2, title: 'Blank body', summary: 'Summary of blank body', content: '   ' },
    ]);

    renderPage();

    expect(await screen.findByText('Summary of missing body')).toBeInTheDocument();
    expect(screen.getByText('Summary of blank body')).toBeInTheDocument();
    expect(screen.getAllByText('No full text available for this post.')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'View full text' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

