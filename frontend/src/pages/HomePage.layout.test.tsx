import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HomePage from './HomePage';
import { apiClient } from '../api/client';
import { clearFavorites } from '../lib/favorites';
import { COMMUNITY_RULES_URL } from '../links';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

function ok(data: unknown) {
  return { data: { code: 200, message: 'ok', data } } as never;
}

const reviewed = [
  {
    id: '11',
    title: 'Alpha reviewed',
    content: '```ts\nconst a = 1;\n```',
    summary: '',
    authorName: 'alice',
    categoryName: 'Agent 实战',
    viewCount: 120,
    likeCount: 5,
    commentCount: 3,
    status: 1,
    createTime: '2026-12-20T12:00:00.000Z',
    aiReviewed: 1,
    aiReviewScore: 91,
    reviewSeverity: 'low',
    postType: 'post',
  },
  {
    id: '12',
    title: 'Beta reviewed',
    content: 'text',
    summary: '',
    authorName: 'bob',
    categoryName: '代码急诊室',
    viewCount: 30,
    likeCount: 2,
    commentCount: 1,
    status: 1,
    createTime: '2026-12-20T11:00:00.000Z',
    aiReviewed: 1,
    aiReviewScore: 75,
    reviewSeverity: 'medium',
    postType: 'post',
  },
  {
    id: '13',
    title: 'Gamma reviewed',
    content: 'text',
    summary: '',
    authorName: 'carol',
    categoryName: 'Vibe Coding',
    viewCount: 8,
    likeCount: 0,
    commentCount: 0,
    status: 1,
    createTime: '2026-12-20T10:00:00.000Z',
    aiReviewed: 1,
    aiReviewScore: 60,
    reviewSeverity: 'high',
    postType: 'post',
  },
  {
    id: '14',
    title: 'Delta reviewed',
    content: 'text',
    summary: '',
    authorName: 'dave',
    categoryName: '作品展示',
    viewCount: 3,
    likeCount: 0,
    commentCount: 0,
    status: 1,
    createTime: '2026-12-20T09:00:00.000Z',
    aiReviewed: 1,
    aiReviewScore: 40,
    reviewSeverity: 'critical',
    postType: 'post',
  },
];

const pending = {
  ...reviewed[0],
  id: '99',
  title: 'Queued for review',
  status: 2,
  aiReviewed: 2,
  aiReviewScore: 0,
};

const tags = [
  { tagId: 2, name: 'Claude', postCount: '7' },
  { tagId: 7, name: 'Open Source', postCount: '6' },
  { tagId: 6, name: 'Agents', postCount: '2' },
];

function mockApi(capabilities: Array<{ key: string; impact: string }>) {
  get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
    if (url === '/showcase') {
      return ok({ postId: '900', title: 'Showcase: unbounded cache', aiReviewScore: 30 });
    }
    if (url === '/status/capabilities') return ok(capabilities);
    if (url === '/tags/usage') return ok(tags);
    if (url === '/posts') {
      const params = config?.params ?? {};
      if (params.size === 100) {
        return ok({ list: [...reviewed, pending], total: '5', page: 1, size: 100, pages: 1 });
      }
      if (params.aiScoreMin) {
        return ok({ list: reviewed, total: '4', page: 1, size: 20, pages: 1 });
      }
      return ok({ list: reviewed, total: '4', page: 1, size: 10, pages: 1 });
    }
    throw new Error('unexpected request: ' + url);
  });
}

function renderHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HomePage layout', () => {
  beforeEach(() => {
    get.mockReset();
    localStorage.clear();
    clearFavorites();
  });

  afterEach(() => {
    clearFavorites();
  });

  it('lays out the degraded banner, compact entry zone, tabs, feed rows and right rail', async () => {
    mockApi([
      {
        key: 'ai-review',
        impact: 'New posts may take longer to appear while automated review is unavailable.',
      },
    ]);

    renderHome();

    await waitFor(() => expect(screen.getAllByTestId('post-row')).toHaveLength(4));

    // Degradation banner: queued count from the feed scan + unaffected reassurance.
    const banner = await screen.findByTestId('degradation-banner');
    expect(banner).toHaveTextContent(/never pass silently/i);
    expect(await within(banner).findByTestId('degradation-queue')).toHaveTextContent('1 queued');
    expect(banner).toHaveTextContent(/published posts are unaffected/i);

    // First visit opens the full guide with the four entries and the agent stream.
    const startHere = screen.getByTestId('start-here');
    expect(startHere).toHaveAttribute('data-collapsed', 'false');
    expect(within(startHere).getByRole('link', { name: /Read the community feed/i })).toBeInTheDocument();
    expect(within(startHere).getByRole('link', { name: /Discover/i })).toHaveAttribute('href', '/discover');
    expect(within(startHere).getByRole('link', { name: /See what happens when AI fails/i })).toBeInTheDocument();
    expect(within(startHere).getByRole('link', { name: /Write a post with code/i })).toBeInTheDocument();
    expect(within(startHere).getByTestId('agent-observation-entry')).toHaveAttribute('href', '/channel/agents');

    // Collapsing gives the compact strip with the three quick entries.
    fireEvent.click(within(startHere).getByRole('button', { name: 'Collapse' }));
    expect(startHere).toHaveAttribute('data-collapsed', 'true');
    expect(within(startHere).getByRole('link', { name: /Read the feed/i })).toHaveAttribute('href', '#feed');
    expect(within(startHere).getByRole('link', { name: /See AI failure/i })).toHaveAttribute('href', '/theatre');
    expect(within(startHere).getByRole('link', { name: /Post with code/i })).toHaveAttribute('href', '/post/new');
    expect(within(startHere).getByRole('link', { name: /Discover/i })).toHaveAttribute('href', '/discover');
    fireEvent.click(within(startHere).getByRole('button', { name: 'Expand' }));
    expect(startHere).toHaveAttribute('data-collapsed', 'false');

    // Featured review card and Chaos Theatre card sit under the strip.
    expect(await screen.findByTestId('showcase-entry')).toHaveTextContent('30/100');
    const theatre = screen.getByTestId('theatre-entry');
    expect(theatre).toHaveAttribute('href', '/theatre');
    expect(within(theatre).getByTestId('theatre-entry-meta')).toHaveTextContent('5 scenarios');

    // Filter tabs and ranking note.
    for (const name of ['Hot (Decay)', 'Latest', 'AI Verified', 'Code ER', 'Prompts']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByTestId('ranking-note')).toHaveTextContent(/heat/i);

    // Four home rows, each with avatar, /100 score chip and severity chip.
    const rows = screen.getAllByTestId('post-row');
    expect(rows).toHaveLength(4);
    expect(within(rows[0]).getByTestId('post-avatar')).toHaveTextContent('A');
    expect(within(rows[0]).getByTestId('ai-credential')).toHaveTextContent('91/100');
    expect(within(rows[0]).getByTestId('severity-chip')).toHaveTextContent('low');
    expect(within(rows[1]).getByTestId('ai-credential')).toHaveTextContent('75/100');
    expect(within(rows[2]).getByTestId('severity-chip')).toHaveTextContent('high');

    // Favourite control works inside the row.
    const favorite = within(rows[0]).getByTestId('favorite-toggle');
    expect(favorite).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(favorite);
    expect(favorite).toHaveAttribute('aria-pressed', 'true');
    expect(favorite).toHaveTextContent('Favorited');

    // Right rail: weekly picks (score + discussion order), hot tags, community rules.
    const weekly = screen.getByTestId('weekly-picks');
    const weeklyTitles = within(weekly)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(weeklyTitles).toEqual(['Alpha reviewed', 'Beta reviewed', 'Gamma reviewed']);
    expect(within(weekly).getAllByText(/\/100$/).map((el) => el.textContent)).toEqual([
      '91/100',
      '75/100',
      '60/100',
    ]);

    const hotTags = screen.getByTestId('hot-tags');
    expect(within(hotTags).getByRole('link', { name: /#Claude/ })).toHaveAttribute('href', '/search?tagId=2');
    expect(within(hotTags).getByRole('link', { name: /#Claude/ })).toHaveTextContent('7');

    const rules = screen.getByTestId('community-rules-card');
    expect(within(rules).getAllByRole('listitem')).toHaveLength(6);
    expect(within(rules).getByRole('link', { name: /Read the full rules/i })).toHaveAttribute(
      'href',
      COMMUNITY_RULES_URL,
    );
  });

  it('marks a returning visitor and keeps the entry guide collapsed after remount', async () => {
    mockApi([]);
    const first = renderHome();
    await waitFor(() => expect(screen.getAllByTestId('post-row')).toHaveLength(4));
    expect(screen.getByTestId('start-here')).toHaveAttribute('data-collapsed', 'false');
    expect(localStorage.getItem('nexus.home.hero.visitedAt')).toBeTruthy();
    first.unmount();

    renderHome();
    expect(await screen.findByText(/welcome back/i)).toBeInTheDocument();
    expect(screen.getByTestId('start-here')).toHaveAttribute('data-collapsed', 'true');
    expect(screen.getByTestId('hero-expand')).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders no banner placeholder when the review service is healthy', async () => {
    mockApi([]);

    renderHome();

    await waitFor(() => expect(screen.getAllByTestId('post-row')).toHaveLength(4));
    expect(screen.queryByTestId('degradation-banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(get.mock.calls.some(([url]) => url === '/status/capabilities')).toBe(true),
    );
  });
});
