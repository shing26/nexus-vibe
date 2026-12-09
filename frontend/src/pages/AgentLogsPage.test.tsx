import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AgentLogsPage from './AgentLogsPage';
import { apiClient } from '../api/client';

/**
 * The reviewer select is a server filter, not a viewport filter. These tests
 * pin the request it issues (the comma list the endpoint accepts, page reset to
 * 1), that `all` omits the parameter, and that the rows rendered are exactly the
 * server's rows — including a reviewer the old client-side matcher would have
 * discarded.
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const STATS = {
  totalReviews: '4',
  approved: '3',
  flagged: '1',
  critical: '0',
  high: '0',
  medium: '0',
  low: '4',
  unknown: '0',
};

function logRow(id: string, reviewer: string) {
  return {
    id,
    postId: id,
    postTitle: 'Post ' + id,
    reviewer,
    severity: 'low',
    isApproved: 1,
    status: 'completed' as const,
    createdAt: '2026-12-01T10:00:00.000Z',
  };
}

const ALL_ROWS = [logRow('11', 'code-review-agent'), logRow('12', 'code-review-agent')];
// `ai-service` does not match the old client-side safety matcher, so rendering
// both rows proves the page renders the response rather than filtering it.
const SAFETY_ROWS = [logRow('21', 'safety-check-agent'), logRow('22', 'ai-service')];

type ListCall = { params: Record<string, unknown> };
const listCalls: ListCall[] = [];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/agent-logs']}>
        <AgentLogsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AgentLogsPage reviewer filter', () => {
  beforeEach(() => {
    listCalls.length = 0;
    get.mockReset();
    get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === '/agent-logs/stats') {
        return { data: { code: 200, data: STATS } } as never;
      }
      if (url === '/agent-logs') {
        const params = config?.params ?? {};
        listCalls.push({ params });
        const rows = params.reviewer ? SAFETY_ROWS : ALL_ROWS;
        return {
          data: {
            code: 200,
            data: { list: rows, total: String(rows.length), page: params.page, size: 20, pages: 3 },
          },
        } as never;
      }
      throw new Error('unexpected request: ' + url);
    });
  });

  it('asks the server for the reviewer group and resets to page 1', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Review entry #11');
    expect(listCalls[0].params).not.toHaveProperty('reviewer');
    expect(listCalls[0].params.page).toBe(1);

    // Move off page 1 so the filter switch has something to reset.
    await user.click(screen.getByRole('button', { name: 'next' }));
    await waitFor(() => expect(listCalls).toHaveLength(2));
    expect(listCalls[1].params.page).toBe(2);

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Recorded reviews' }),
      'safety-check',
    );

    await waitFor(() => expect(listCalls).toHaveLength(3));
    expect(listCalls[2].params.reviewer).toBe(
      'safety-check-agent,comment-safety-agent',
    );
    expect(listCalls[2].params.page).toBe(1);
  });

  it('renders exactly the rows the server returned, without local filtering', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Review entry #11');

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Recorded reviews' }),
      'safety-check',
    );

    await waitFor(() => expect(screen.getByText('Review entry #21')).toBeInTheDocument());
    expect(screen.getByText('Review entry #22')).toBeInTheDocument();
    expect(screen.getByText('ai-service')).toBeInTheDocument();
    expect(screen.getByText('safety-check-agent')).toBeInTheDocument();
    expect(screen.queryByText('Review entry #11')).not.toBeInTheDocument();

    // Back to "all": the cached all-rows response is rendered again and no
    // request carrying a reviewer is made for it.
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Recorded reviews' }),
      'all',
    );

    await waitFor(() => expect(screen.getByText('Review entry #11')).toBeInTheDocument());
    expect(screen.getByText('Review entry #12')).toBeInTheDocument();
    expect(screen.queryByText('ai-service')).not.toBeInTheDocument();
    const allCalls = listCalls.filter((call) => !('reviewer' in call.params));
    expect(allCalls.length).toBeGreaterThan(0);
  });
});
