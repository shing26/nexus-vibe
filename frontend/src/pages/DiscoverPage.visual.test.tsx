import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import DiscoverPage from './DiscoverPage';
import { apiClient } from '../api/client';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

function t(key: string): string {
  return i18next.t(key);
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DiscoverPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const TOPICS = [
  { tagId: 1, name: 'agent', postCount: 518, weeklyGain: 42 },
  { tagId: 2, name: 'rag', postCount: 128 },
];

const LEADERS = [
  {
    id: '66',
    title: 'Reviewed hot post',
    userId: '3',
    authorName: 'bob',
    categoryName: 'Agent 实战',
    likeCount: 58,
    commentCount: 23,
    aiReviewed: 1,
    aiReviewScore: 91,
    reviewSeverity: 'low',
    createTime: '2026-12-20T08:00:00.000Z',
  },
  {
    id: '67',
    title: 'Unreviewed hot post',
    userId: '4',
    authorName: 'alice',
    categoryName: 'Prompt 工坊',
    likeCount: 0,
    commentCount: 0,
    aiReviewed: 0,
    aiReviewScore: 0,
    reviewSeverity: null,
    createTime: '2026-12-20T07:00:00.000Z',
  },
];

const HELP = [
  {
    id: '55',
    title: 'Help me fix this crash',
    authorName: 'alice',
    categoryName: 'Debug',
    createTime: '2026-12-20T09:00:00.000Z',
  },
];

const SHOWCASE = { postId: '900', title: 'Recorded showcase', aiReviewScore: 30 };

function mockDiscover() {
  get.mockImplementation(async (url: string, config?: any) => {
    if (url === '/tags/usage') return { data: { code: 200, data: TOPICS } } as never;
    if (url === '/posts/unanswered') return { data: { code: 200, data: HELP } } as never;
    if (url === '/posts' && config?.params?.hot) {
      return { data: { code: 200, data: { list: LEADERS } } } as never;
    }
    if (url === '/posts') return { data: { code: 200, data: { list: [] } } } as never;
    if (url === '/showcase') return { data: { code: 200, data: SHOWCASE } } as never;
    throw new Error('unexpected request: ' + url);
  });
}

describe('DiscoverPage visual alignment', () => {
  beforeEach(() => {
    localStorage.clear();
    get.mockReset();
  });

  it('labels the hot ranking with the gravity-decay copy and requests the hot endpoint', async () => {
    mockDiscover();
    renderPage();
    const board = await screen.findByTestId('discover-leaderboard');
    expect(within(board).getByText(t('discover:leaderboard.title'))).toBeInTheDocument();
    expect(within(board).getByText(t('discover:leaderboard.desc'))).toBeInTheDocument();
    const hotCall = get.mock.calls.find(([, config]) => config?.params?.hot === true);
    expect(hotCall).toBeTruthy();
  });

  it('keeps the shared chip vocabulary: /100 when reviewed, neutral when not, severity always present', async () => {
    mockDiscover();
    renderPage();
    const board = await screen.findByTestId('discover-leaderboard');
    const rows = await within(board).findAllByTestId('discover-leaderboard-item');
    expect(rows).toHaveLength(2);

    const chips = within(board).getAllByTestId('discover-score-chip');
    expect(chips[0]).toHaveTextContent('91/100');
    expect(chips[0]).toHaveTextContent(t('discover:aiChipLabel'));
    expect(chips[1]).toHaveTextContent(t('discover:aiChipNotReviewed'));
    expect(chips[1]).not.toHaveTextContent('/100');

    const severities = within(board).getAllByTestId('discover-severity-chip');
    expect(severities).toHaveLength(2);
    expect(severities[0]).toHaveAttribute('data-severity', 'low');
    expect(severities[0]).toHaveTextContent(t('post:severityPrefix'));
    expect(severities[0]).toHaveTextContent(t('post:reviewSeverity.low'));
    expect(severities[1]).toHaveAttribute('data-severity', 'unknown');
    expect(severities[1]).toHaveTextContent(t('post:severityUnknown'));
  });

  it('shows weekly topic gains only when supplied and never invents one otherwise', async () => {
    mockDiscover();
    renderPage();
    const topics = await screen.findByTestId('discover-topics');
    const topicLinks = await within(topics).findAllByTestId('discover-topic');
    expect(topicLinks).toHaveLength(2);
    expect(topicLinks[0]).toHaveTextContent('518');
    expect(topicLinks[0]).toHaveTextContent('42');
    // Tag 2 has no weeklyGain field: only the post count is shown.
    expect(topicLinks[1]).toHaveTextContent('128');
    expect(topicLinks[1].textContent).not.toMatch(/\+/);
  });

  it('favorites a leaderboard row locally and flips aria-pressed', async () => {
    mockDiscover();
    renderPage();
    const board = await screen.findByTestId('discover-leaderboard');
    const toggles = await within(board).findAllByTestId('discover-favorite-toggle');
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggles[0]);
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'true');
    expect(toggles[0]).toHaveTextContent(t('discover:favorite.saved'));
    expect(localStorage.getItem('nexus-vibe-favorites')).toContain('66');
  });

  it('renders the help ask link, read-only demo pill and community rules card', async () => {
    mockDiscover();
    renderPage();
    expect(await screen.findByTestId('discover-help-ask')).toHaveAttribute('href', '/post/new');
    const demo = screen.getByTestId('discover-demo');
    expect(within(demo).getByText(t('discover:demo.pill'))).toBeInTheDocument();
    expect(within(demo).getByText(t('discover:demo.title'))).toBeInTheDocument();
    expect(within(demo).getByTestId('discover-demo-theatre')).toHaveAttribute('href', '/theatre');
    const rules = screen.getByTestId('discover-rules');
    expect(within(rules).getByText(t('discover:rules.title'))).toBeInTheDocument();
    expect(within(rules).getByText(t('discover:rules.rule1'))).toBeInTheDocument();
    expect(within(rules).getByText(t('discover:rules.rule4'))).toBeInTheDocument();
  });

  it('derives help status labels honestly from returned fields', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/tags/usage') return { data: { code: 200, data: [] } } as never;
      if (url === '/posts/unanswered') return { data: { code: 200, data: HELP } } as never;
      if (url === '/posts') return { data: { code: 200, data: { list: [] } } } as never;
      if (url === '/showcase') return { data: { code: 200, data: null } } as never;
      throw new Error('unexpected request: ' + url);
    });
    renderPage();
    const status = await screen.findByTestId('discover-help-status');
    expect(status).toHaveAttribute('data-status', 'pending');
    expect(status).toHaveTextContent(t('discover:help.status.pending'));
  });
});
