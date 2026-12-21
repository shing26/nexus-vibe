import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Compass,
  Flame,
  Hash,
  Heart,
  HelpCircle,
  PlayCircle,
  RefreshCw,
  Users,
} from 'lucide-react';
import { apiClient } from '../api/client';
import ShowcaseEntry from '../components/ShowcaseEntry';
import { AI_REVIEW } from '../lib/postStatus';
import { normalizeReviewScore } from '../lib/score';
import { timeAgo } from '../lib/time';

interface TagUsage {
  tagId: number | string;
  name: string;
  postCount: number;
}

interface PostLite {
  id: string;
  title: string;
  userId?: string;
  authorName?: string | null;
  categoryName?: string;
  createTime: string;
  likeCount?: number;
  aiReviewed?: number;
  aiReviewScore?: number;
}

interface ActiveMember {
  key: string;
  name: string;
  userId?: string;
  postCount: number;
  latest: string;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function SectionCard({
  title,
  desc,
  icon,
  testId,
  isLoading,
  isError,
  empty,
  emptyText,
  onRetry,
  children,
}: {
  title: string;
  desc: string;
  icon: ReactNode;
  testId: string;
  isLoading: boolean;
  isError: boolean;
  empty: boolean;
  emptyText: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation('discover');
  return (
    <section
      data-testid={testId}
      className="rounded-lg border border-vibe-border bg-vibe-surface"
    >
      <div className="flex items-start gap-3 border-b border-vibe-border px-4 py-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-vibe-border bg-vibe-card text-vibe-accent">
          {icon}
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-vibe-text">{title}</h2>
          <p className="mt-0.5 text-xs text-vibe-muted">{desc}</p>
        </div>
      </div>
      {isLoading ? (
        <div className="space-y-2 px-4 py-3" aria-busy="true">
          <div className="h-4 w-2/3 animate-pulse rounded bg-vibe-card motion-reduce:animate-none" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-vibe-card motion-reduce:animate-none" />
        </div>
      ) : isError ? (
        <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-vibe-muted">
          <span>{t('loadFailed')}</span>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            {t('retry')}
          </button>
        </div>
      ) : empty ? (
        <p className="px-4 py-3 text-xs text-vibe-muted">{emptyText}</p>
      ) : (
        <div className="px-4 py-3">{children}</div>
      )}
    </section>
  );
}

/**
 * /discover — the community discovery surface: topics, unanswered help posts,
 * like leaderboard, this week's active users and the public demo entries. Every
 * section reads a real backend endpoint and owns its own loading/error/empty
 * state; a failed section never masquerades as an empty one.
 */
export default function DiscoverPage() {
  const { t } = useTranslation(['discover', 'theatre']);

  const topicsQuery = useQuery<TagUsage[]>({
    queryKey: ['tags', 'usage', 'discover'],
    queryFn: async () => asArray<TagUsage>((await apiClient.get('/tags/usage')).data.data),
    staleTime: 1000 * 60 * 2,
  });
  const helpQuery = useQuery<PostLite[]>({
    queryKey: ['posts', 'unanswered', 'discover'],
    queryFn: async () =>
      asArray<PostLite>((await apiClient.get('/posts/unanswered', { params: { size: 6 } })).data.data),
    staleTime: 1000 * 60,
  });
  // Both leaderboard and weekly activity are derived from public post reads:
  // /stats/* is auth-only on the server, and this page is a visitor-facing route.
  const leaderboardQuery = useQuery<PostLite[]>({
    queryKey: ['posts', 'leaderboard', 'discover'],
    queryFn: async () => {
      const res = await apiClient.get('/posts', {
        params: { hot: true, size: 5, page: 1, type: 'all' },
      });
      return asArray<PostLite>(res.data.data?.list ?? res.data.data);
    },
    staleTime: 1000 * 60 * 2,
  });
  const activeQuery = useQuery<PostLite[]>({
    queryKey: ['posts', 'recent-authors', 'discover'],
    queryFn: async () => {
      const res = await apiClient.get('/posts', {
        params: { size: 20, page: 1, type: 'all' },
      });
      return asArray<PostLite>(res.data.data?.list ?? res.data.data);
    },
    staleTime: 1000 * 60 * 2,
  });
  const showcaseQuery = useQuery({
    queryKey: ['showcase'],
    queryFn: async () => (await apiClient.get('/showcase')).data.data ?? null,
    staleTime: 1000 * 60 * 5,
  });

  const topics = topicsQuery.data ?? [];
  const helpPosts = helpQuery.data ?? [];
  const leaders = leaderboardQuery.data ?? [];
  const showcase = showcaseQuery.data;

  // "Active this week" = distinct post authors in the last 7 days, ranked by
  // how many posts they published. This is an honest, public read (posts only;
  // comment activity is not included, and the section copy says so).
  const activeMembers: ActiveMember[] = (() => {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const byKey = new Map<string, ActiveMember>();
    for (const post of activeQuery.data ?? []) {
      const created = Date.parse(post.createTime);
      if (!Number.isFinite(created) || created < cutoff) continue;
      const name = post.authorName?.trim();
      if (!name) continue;
      const key = post.userId ? 'u:' + post.userId : 'n:' + name;
      const existing = byKey.get(key);
      if (existing) {
        existing.postCount += 1;
        if (created > Date.parse(existing.latest)) existing.latest = post.createTime;
      } else {
        byKey.set(key, {
          key,
          name,
          userId: post.userId,
          postCount: 1,
          latest: post.createTime,
        });
      }
    }
    return [...byKey.values()]
      .sort((a, b) => b.postCount - a.postCount || Date.parse(b.latest) - Date.parse(a.latest))
      .slice(0, 8);
  })();
  const activeLoading = activeQuery.isLoading;
  const activeError = activeQuery.isError;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 px-4 py-6">
      <header className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-vibe-border bg-vibe-surface">
          <Compass className="h-5 w-5 text-vibe-accent" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-vibe-accent">{t('discover:eyebrow')}</p>
          <h1 className="mt-0.5 text-xl font-semibold text-vibe-text sm:text-2xl">
            {t('discover:title')}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-vibe-muted">
            {t('discover:subtitle')}
          </p>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <SectionCard
            testId="discover-topics"
            title={t('discover:topics.title')}
            desc={t('discover:topics.desc')}
            icon={<Hash className="h-4 w-4" aria-hidden="true" />}
            isLoading={topicsQuery.isLoading}
            isError={topicsQuery.isError}
            empty={topics.length === 0}
            emptyText={t('discover:topics.empty')}
            onRetry={() => void topicsQuery.refetch()}
          >
            <ul className="flex flex-wrap gap-2">
              {topics.map((tag) => (
                <li key={tag.tagId}>
                  <Link
                    to={'/search?tagId=' + tag.tagId}
                    data-testid="discover-topic"
                    className="inline-flex items-center gap-1.5 rounded-full border border-vibe-border bg-vibe-card px-2.5 py-1 text-xs text-vibe-text transition-colors hover:border-vibe-accent/50 hover:text-vibe-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
                  >
                    <span>#{tag.name}</span>
                    <span className="font-mono text-[11px] tabular-nums text-vibe-faint">
                      {t('discover:topics.postCount', { count: tag.postCount })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard
            testId="discover-help"
            title={t('discover:help.title')}
            desc={t('discover:help.desc')}
            icon={<HelpCircle className="h-4 w-4" aria-hidden="true" />}
            isLoading={helpQuery.isLoading}
            isError={helpQuery.isError}
            empty={helpPosts.length === 0}
            emptyText={t('discover:help.empty')}
            onRetry={() => void helpQuery.refetch()}
          >
            <ul className="divide-y divide-vibe-border">
              {helpPosts.map((item) => (
                <li key={item.id} className="first:pt-0 last:pb-0 py-2">
                  <Link
                    to={'/post/' + item.id}
                    data-testid="discover-help-item"
                    className="group flex items-start gap-3 focus-visible:outline-none"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-vibe-text group-hover:text-vibe-accent">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block font-mono text-xs text-vibe-faint">
                        {item.authorName}
                        {item.authorName && item.categoryName ? ' · ' : ''}
                        {item.categoryName ? item.categoryName + ' · ' : ''}
                        {timeAgo(item.createTime)}
                      </span>
                    </span>
                    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs text-vibe-muted group-hover:text-vibe-accent">
                      {t('discover:help.open')}
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard
            testId="discover-leaderboard"
            title={t('discover:leaderboard.title')}
            desc={t('discover:leaderboard.desc')}
            icon={<Flame className="h-4 w-4" aria-hidden="true" />}
            isLoading={leaderboardQuery.isLoading}
            isError={leaderboardQuery.isError}
            empty={leaders.length === 0}
            emptyText={t('discover:leaderboard.empty')}
            onRetry={() => void leaderboardQuery.refetch()}
          >
            <ol className="divide-y divide-vibe-border">
              {leaders.map((item, index) => {
                const score =
                  item.aiReviewed === AI_REVIEW.REVIEWED && (item.aiReviewScore ?? 0) > 0
                    ? normalizeReviewScore(item.aiReviewScore ?? 0)
                    : null;
                return (
                  <li key={item.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="w-4 shrink-0 font-mono text-xs tabular-nums text-vibe-faint">
                      {index + 1}
                    </span>
                    <Link
                      to={'/post/' + item.id}
                      data-testid="discover-leaderboard-item"
                      className="group min-w-0 flex-1"
                    >
                      <span className="block truncate text-sm text-vibe-text group-hover:text-vibe-accent">
                        {item.title}
                      </span>
                      {item.authorName && (
                        <span className="mt-0.5 block font-mono text-xs text-vibe-faint">
                          {item.authorName}
                        </span>
                      )}
                    </Link>
                    {score != null && (
                      <span className="shrink-0 font-mono text-xs tabular-nums text-vibe-success">
                        {score}/100
                      </span>
                    )}
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums text-vibe-muted">
                      <Heart className="h-3 w-3 text-vibe-faint" aria-hidden="true" />
                      {t('discover:leaderboard.likes', { count: item.likeCount ?? 0 })}
                    </span>
                  </li>
                );
              })}
            </ol>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard
            testId="discover-active"
            title={t('discover:active.title')}
            desc={t('discover:active.desc')}
            icon={<Users className="h-4 w-4" aria-hidden="true" />}
            isLoading={activeLoading}
            isError={activeError}
            empty={activeMembers.length === 0}
            emptyText={t('discover:active.empty')}
            onRetry={() => void activeQuery.refetch()}
          >
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {activeMembers.map((member) => {
                const display = member.name;
                const inner = (
                  <>
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-vibe-accent/15 font-mono text-[11px] text-vibe-accent"
                    >
                      {display.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-vibe-text group-hover:text-vibe-accent">
                      {display}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-vibe-faint">
                      {t('discover:active.posts', { count: member.postCount })}
                    </span>
                  </>
                );
                return (
                  <li key={member.key}>
                    {member.userId ? (
                      <Link
                        to={'/user/' + member.userId}
                        data-testid="discover-active-user"
                        className="group flex items-center gap-2 rounded-md border border-vibe-border bg-vibe-card px-2 py-1.5 transition-colors hover:border-vibe-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <span
                        data-testid="discover-active-user"
                        className="group flex items-center gap-2 rounded-md border border-vibe-border bg-vibe-card px-2 py-1.5"
                      >
                        {inner}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>

          <section
            data-testid="discover-demo"
            className="rounded-lg border border-vibe-border bg-vibe-surface"
          >
            <div className="flex items-start gap-3 border-b border-vibe-border px-4 py-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-vibe-border bg-vibe-card text-vibe-accent">
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-vibe-text">{t('discover:demo.title')}</h2>
                <p className="mt-0.5 text-xs text-vibe-muted">{t('discover:demo.desc')}</p>
              </div>
            </div>
            <div className="space-y-2.5 px-4 py-3">
              {showcase?.postId ? (
                <ShowcaseEntry />
              ) : (
                <p className="text-xs text-vibe-muted">{t('discover:demo.showcaseEmpty')}</p>
              )}
              <Link
                to="/theatre"
                data-testid="discover-demo-theatre"
                className="group flex items-start gap-2 rounded-md border border-vibe-border bg-vibe-card px-3 py-2 transition-colors hover:border-vibe-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-vibe-text group-hover:text-vibe-accent">
                    {t('discover:demo.theatreTitle')}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-vibe-muted">
                    {t('discover:demo.theatreDesc')}
                  </span>
                </span>
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-vibe-faint group-hover:text-vibe-text" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
