import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DiscoverPage from './DiscoverPage';
import { apiClient } from '../api/client';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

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
  { tagId: 1, name: 'React', postCount: 3 },
  { tagId: 2, name: 'Java', postCount: 2 },
];
const HELP = [
  { id: '55', title: 'Help me fix this crash', authorName: 'alice', categoryName: 'Debug', createTime: '2026-12-20T09:00:00.000Z' },
];
const LEADERS = [
  { id: '66', title: 'Hot post', userId: '3', authorName: 'bob', likeCount: 9, aiReviewed: 1, aiReviewScore: 88, createTime: '2026-12-20T08:00:00.000Z' },
];
const RECENT = [
  {
    id: '71',
    title: 'Fresh post one',
    userId: '7',
    authorName: 'Carol',
    createTime: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  },
  {
    id: '72',
    title: 'Fresh post two',
    userId: '7',
    authorName: 'Carol',
    createTime: new Date(Date.now() - 3600 * 1000).toISOString(),
  },
  {
    id: '73',
    title: 'Old post',
    userId: '8',
    authorName: 'Old Timer',
    createTime: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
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
    if (url === '/posts') return { data: { code: 200, data: { list: RECENT } } } as never;
    if (url === '/showcase') return { data: { code: 200, data: SHOWCASE } } as never;
    throw new Error('unexpected request: ' + url);
  });
}

describe('DiscoverPage', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('renders topics, help requests, leaderboard, weekly active users and public demos', async () => {
    mockDiscover();
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Discover the community' })).toBeInTheDocument();

    const topics = await screen.findByTestId('discover-topics');
    const [topic] = await within(topics).findAllByTestId('discover-topic');
    expect(topic).toHaveAttribute('href', '/search?tagId=1');
    expect(topic).toHaveTextContent('#React');
    expect(topic).toHaveTextContent('3 posts');

    const help = screen.getByTestId('discover-help');
    const helpItem = await within(help).findByTestId('discover-help-item');
    expect(helpItem).toHaveAttribute('href', '/post/55');
    expect(within(help).getByText('Help me fix this crash')).toBeInTheDocument();

    const board = screen.getByTestId('discover-leaderboard');
    const leaderItem = await within(board).findByTestId('discover-leaderboard-item');
    expect(leaderItem).toHaveAttribute('href', '/post/66');
    expect(within(board).getByText('88/100')).toBeInTheDocument();
    expect(within(board).getByText('9 likes')).toBeInTheDocument();

    const active = screen.getByTestId('discover-active');
    const users = await within(active).findAllByTestId('discover-active-user');
    expect(users).toHaveLength(1);
    expect(users[0]).toHaveAttribute('href', '/user/7');
    expect(within(active).getByText('Carol')).toBeInTheDocument();
    expect(within(active).getByText('2 posts')).toBeInTheDocument();
    expect(within(active).queryByText('Old Timer')).not.toBeInTheDocument();

    const demo = screen.getByTestId('discover-demo');
    const showcaseLink = await within(demo).findByRole('link', { name: /Recorded showcase/i });
    expect(showcaseLink).toHaveAttribute('href', '/post/900');
    expect(within(demo).getByText('30/100')).toBeInTheDocument();
    expect(within(demo).getByTestId('discover-demo-theatre')).toHaveAttribute('href', '/theatre');
  });

  it('shows per-section empty copy instead of fake rows when endpoints return nothing', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/showcase') return { data: { code: 200, data: null } } as never;
      return { data: { code: 200, data: [] } } as never;
    });
    renderPage();

    expect(await screen.findByText('No topic tags yet')).toBeInTheDocument();
    expect(screen.getByText('No unanswered help requests right now')).toBeInTheDocument();
    expect(screen.getByText('No ranking data yet')).toBeInTheDocument();
    expect(screen.getByText('No authors posted in the last 7 days')).toBeInTheDocument();
    expect(screen.getByText(/No showcase post is configured/i)).toBeInTheDocument();
    expect(screen.getByTestId('discover-demo-theatre')).toHaveAttribute('href', '/theatre');
  });

  it('shows a retryable error state per section instead of pretending the list is empty', async () => {
    get.mockRejectedValue(new Error('network down'));
    renderPage();

    expect((await screen.findAllByText('Failed to load')).length).toBe(4);
    expect(screen.queryByText('No topic tags yet')).not.toBeInTheDocument();
    expect(screen.queryByText('No ranking data yet')).not.toBeInTheDocument();
  });
});
