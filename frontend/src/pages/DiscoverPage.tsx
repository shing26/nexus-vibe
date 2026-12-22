import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  Heart,
  MessageCircle,
  Star,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { AI_REVIEW } from '../lib/postStatus';
import { normalizeReviewScore } from '../lib/score';
import { useFavorites } from '../lib/favorites';
import { COMMUNITY_RULES_URL } from '../links';

interface TagUsage {
  tagId: number | string;
  name: string;
  postCount: number | string;
  weeklyGain?: number | string | null;
}

interface PostLite {
  id: string;
  title: string;
  userId?: string;
  authorName?: string | null;
  categoryName?: string;
  createTime: string;
  likeCount?: number;
  commentCount?: number;
  replyCount?: number;
  aiReviewed?: number;
  aiReviewScore?: number;
  reviewSeverity?: string | null;
  status?: number;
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

function scoreTone(score: number): string {
  if (score >= 80) return 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success';
  if (score >= 60) return 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning';
  return 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger';
}

const AVATAR_PALETTE = ['#8250DF', '#BF3989', '#0969DA', '#1A7F37', '#9A6700', '#1B7C83'];

const SEVERITY_TONE: Record<string, string> = {
  low: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success',
  medium: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning',
  high: 'border-vibe-high/40 bg-vibe-high/10 text-vibe-high',
  critical: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger',
  unknown: 'border-vibe-border bg-vibe-surface text-vibe-muted',
};

function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function SectionCard({
  testId,
  title,
  action,
  isLoading,
  isError,
  empty,
  emptyText,
  onRetry,
  children,
}: {
  testId: string;
  title: string;
  action?: React.ReactNode;
  isLoading: boolean;
  isError: boolean;
  empty: boolean;
  emptyText: string;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation('discover');
  return (
    <section
      data-testid={testId}
      className="rounded-lg border border-vibe-border bg-vibe-surface"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <h2 className="text-sm font-semibold text-vibe-text">{title}</h2>
        {action}
      </div>
      {isLoading ? (
        <div className="space-y-2 px-4 pb-3" aria-busy="true">
          <div className="h-4 w-2/3 animate-pulse rounded bg-vibe-card motion-reduce:animate-none" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-vibe-card motion-reduce:animate-none" />
        </div>
      ) : isError ? (
        <div className="flex items-center justify-between gap-3 px-4 pb-3 text-xs text-vibe-muted">
          <span>{t('loadFailed')}</span>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
          >
            {t('retry')}
          </button>
        </div>
      ) : empty ? (
        <p className="px-4 pb-3 text-xs text-vibe-muted">{emptyText}</p>
      ) : (
        <div className="px-4 pb-3">{children}</div>
      )}
    </section>
  );
}

/**
 * /discover — the community discovery surface: weekly hot posts, topics,
 * unanswered help posts, this week's active users, the read-only demo card and
 * community rules. Every section reads a real backend endpoint and owns its own
 * loading/error/empty state; a failed section never masquerades as an empty one.
 */
export default function DiscoverPage() {
  const { t } = useTranslation(['discover', 'theatre', 'post']);
  const { favorites, toggle } = useFavorites();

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
  const showcaseQuery = useQuery<{ postId: string; title: string; aiReviewScore: number } | null>({
    queryKey: ['showcase'],
    queryFn: async () => (await apiClient.get('/showcase')).data.data ?? null,
    staleTime: 1000 * 60 * 5,
  });

  const topics = topicsQuery.data ?? [];
  const helpPosts = helpQuery.data ?? [];
  const leaders = leaderboardQuery.data ?? [];
  const showcase = showcaseQuery.data ?? null;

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

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-3 sm:px-6 lg:px-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-vibe-border pb-2">
        <h1 className="text-lg font-semibold text-vibe-text">{t('discover:title')}</h1>
        <div className="flex items-center gap-1.5 text-xs text-vibe-muted">
          <span>{t('discover:nav.week')}</span>
          <span>·</span>
          <span>{t('discover:nav.allChannels')}</span>
          <ChevronDown className="h-3 w-3" aria-hidden="true" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* Weekly hot posts / leaderboard */}
          <SectionCard
            testId="discover-leaderboard"
            title={t('discover:leaderboard.title')}
            action={<span className="text-[11px] text-vibe-muted">{t('discover:leaderboard.desc')}</span>}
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
                const saved = favorites.some((fav) => fav.id === item.id);
                return (
                  <li key={item.id} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-0">
                    <span className="w-4 shrink-0 font-mono text-sm font-semibold tabular-nums text-vibe-accent">
                      {index + 1}
                    </span>
                    <Link
                      to={'/post/' + item.id}
                      data-testid="discover-leaderboard-item"
                      className="group min-w-0 flex-1"
                    >
                      <span className="block truncate text-sm font-medium text-vibe-text group-hover:text-vibe-accent">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-vibe-muted">
                        {item.authorName}
                        {item.authorName && item.categoryName ? ' · ' : ''}
                        {item.categoryName}
                      </span>
                    </Link>
                    <span
                      data-testid="discover-score-chip"
                      className={
                        'hidden shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums sm:inline-flex ' +
                        (score != null
                          ? scoreTone(score)
                          : 'border-vibe-border bg-vibe-surface text-vibe-muted')
                      }
                    >
                      {score != null ? (
                        <>
                          <span>{t('discover:aiChipLabel')}</span>
                          <span className="font-semibold">{score}/100</span>
                        </>
                      ) : (
                        <>{t('discover:aiChipLabel')} · {t('discover:aiChipNotReviewed')}</>
                      )}
                    </span>
                    <span
                      data-testid="discover-severity-chip"
                      data-severity={item.reviewSeverity ?? 'unknown'}
                      className={
                        'hidden shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] lg:inline-flex ' +
                        (SEVERITY_TONE[item.reviewSeverity ?? 'unknown'] ?? SEVERITY_TONE.unknown)
                      }
                    >
                      <span>{t('post:severityPrefix')}</span>
                      <span className="font-medium">
                        {item.reviewSeverity &&
                        ['low', 'medium', 'high', 'critical'].includes(item.reviewSeverity)
                          ? t('post:reviewSeverity.' + item.reviewSeverity)
                          : t('post:severityUnknown')}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums text-vibe-muted">
                      <span className="inline-flex items-center gap-0.5">
                        <Heart className="h-3 w-3" aria-hidden="true" />
                        {item.likeCount ?? 0}
                        <span className="sr-only">{t('discover:leaderboard.likes', { count: item.likeCount ?? 0 })}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <MessageCircle className="h-3 w-3" aria-hidden="true" />
                        {item.commentCount ?? 0}
                        <span className="sr-only">{t('discover:leaderboard.comments', { count: item.commentCount ?? 0 })}</span>
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        toggle({
                          id: item.id,
                          title: item.title,
                          authorName: item.authorName ?? '',
                          categoryName: item.categoryName,
                          score,
                          savedAt: new Date().toISOString(),
                        })
                      }
                      data-testid="discover-favorite-toggle"
                      aria-pressed={saved}
                      className={
                        'inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ' +
                        (saved
                          ? 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning'
                          : 'border-vibe-border bg-vibe-card text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent')
                      }
                    >
                      <Star className="h-3 w-3" fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
                      {saved ? t('discover:favorite.saved') : t('discover:favorite.add')}
                    </button>
                  </li>
                );
              })}
            </ol>
          </SectionCard>

          {/* Topic pills */}
          <SectionCard
            testId="discover-topics"
            title={t('discover:topics.title')}
            action={
              <Link
                to="/search"
                className="text-xs font-medium text-vibe-accent hover:underline"
              >
                {t('discover:nav.allTags')}
              </Link>
            }
            isLoading={topicsQuery.isLoading}
            isError={topicsQuery.isError}
            empty={topics.length === 0}
            emptyText={t('discover:topics.empty')}
            onRetry={() => void topicsQuery.refetch()}
          >
            <ul className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {topics.map((tag) => {
                const weekly = Number(tag.weeklyGain);
                const hasWeekly = tag.weeklyGain != null && Number.isFinite(weekly);
                return (
                  <li key={tag.tagId}>
                    <Link
                      to={'/search?tagId=' + tag.tagId}
                      data-testid="discover-topic"
                      className="flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
                    >
                      <span className="shrink-0 rounded-full bg-vibe-accent/10 px-2.5 py-1 text-xs font-medium text-vibe-accent transition-colors hover:bg-vibe-accent/15">
                        #{tag.name}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-vibe-muted">
                        {t('discover:topics.postCountNeutral', { count: tag.postCount })}
                        {hasWeekly && (
                          <span data-testid="discover-topic-weekly">
                            {' '}
                            {t('discover:topics.weeklyGain', { count: weekly })}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </SectionCard>

          {/* Help & Q&A */}
          <SectionCard
            testId="discover-help"
            title={t('discover:help.title')}
            action={
              <Link
                to="/post/new"
                data-testid="discover-help-ask"
                className="rounded-md bg-vibe-accent px-2.5 py-1 text-xs font-medium text-vibe-on-accent transition-colors hover:opacity-90"
              >
                {t('discover:nav.ask')}
              </Link>
            }
            isLoading={helpQuery.isLoading}
            isError={helpQuery.isError}
            empty={helpPosts.length === 0}
            emptyText={t('discover:help.empty')}
            onRetry={() => void helpQuery.refetch()}
          >
            <ul className="divide-y divide-vibe-border">
              {helpPosts.map((item) => {
                const saved = favorites.some((fav) => fav.id === item.id);
                const statusKey =
                  item.status === 2
                    ? 'resolved'
                    : item.aiReviewed === AI_REVIEW.REVIEWING
                      ? 'reviewing'
                      : 'pending';
                return (
                  <li key={item.id} className="flex items-center gap-2.5 py-2 first:pt-1 last:pb-0">
                    <span
                      data-testid="discover-help-status"
                      data-status={statusKey}
                      className={
                        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ' +
                        (statusKey === 'resolved'
                          ? 'bg-vibe-success/15 text-vibe-success'
                          : statusKey === 'reviewing'
                            ? 'bg-vibe-accent/10 text-vibe-accent'
                            : 'bg-vibe-warning/15 text-vibe-warning')
                      }
                    >
                      {t('discover:help.status.' + statusKey)}
                    </span>
                    <Link
                      to={'/post/' + item.id}
                      data-testid="discover-help-item"
                      className="group min-w-0 flex-1"
                    >
                      <span className="block truncate text-sm text-vibe-text group-hover:text-vibe-accent">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-vibe-muted">
                        {item.authorName}
                        {item.authorName && item.categoryName ? ' · ' : ''}
                        {item.categoryName}
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        toggle({
                          id: item.id,
                          title: item.title,
                          authorName: item.authorName ?? '',
                          categoryName: item.categoryName,
                          savedAt: new Date().toISOString(),
                        })
                      }
                      aria-pressed={saved}
                      className={
                        'inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ' +
                        (saved
                          ? 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning'
                          : 'border-vibe-border bg-vibe-card text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent')
                      }
                    >
                      <Star className="h-3 w-3" fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
                      {saved ? t('discover:favorite.saved') : t('discover:favorite.add')}
                    </button>
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        </div>

        {/* Right rail */}
        <aside className="space-y-4" aria-label={t('discover:railAria')}>
          <SectionCard
            testId="discover-active"
            title={t('discover:active.title')}
            isLoading={activeQuery.isLoading}
            isError={activeQuery.isError}
            empty={activeMembers.length === 0}
            emptyText={t('discover:active.empty')}
            onRetry={() => void activeQuery.refetch()}
          >
            <ul className="space-y-2.5">
              {activeMembers.map((member) => {
                const inner = (
                  <>
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: avatarColor(member.name) }}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                    >
                      {member.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-vibe-text group-hover:text-vibe-accent">
                        {member.name}
                      </span>
                      <span className="mt-0.5 block font-mono text-[11px] tabular-nums text-vibe-muted">
                        {t('discover:active.postsNeutral', { count: member.postCount })}
                      </span>
                    </span>
                  </>
                );
                return (
                  <li key={member.key}>
                    {member.userId ? (
                      <Link
                        to={'/user/' + member.userId}
                        data-testid="discover-active-user"
                        className="group flex items-center gap-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <span data-testid="discover-active-user" className="group flex items-center gap-2.5">
                        {inner}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>

          {/* Read-only demo card */}
          <section
            data-testid="discover-demo"
            className="rounded-lg bg-[#0d1117] px-4 py-3 text-white"
          >
            <span className="inline-block rounded-full bg-vibe-success/20 px-2 py-0.5 text-[10px] font-medium text-vibe-success">
              {t('discover:demo.pill')}
            </span>
            <h2 className="mt-2 text-sm font-semibold">{t('discover:demo.title')}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-white/75">
              {t('discover:demo.desc')}
            </p>
            {showcase?.postId ? (
              <Link
                to={'/post/' + showcase.postId}
                data-testid="showcase-entry"
                className="mt-2 flex items-center justify-between gap-2 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-white transition-colors hover:border-white/30"
              >
                <span className="min-w-0 truncate font-medium">{showcase.title}</span>
                <span className="shrink-0 rounded-md border border-vibe-success/40 bg-vibe-success/10 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-vibe-success">
                  {normalizeReviewScore(showcase.aiReviewScore)}/100
                </span>
              </Link>
            ) : (
              <p className="sr-only">{t('discover:demo.showcaseEmpty')}</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link
                to="/theatre"
                data-testid="discover-demo-theatre"
                className="inline-flex items-center gap-1 rounded-md bg-vibe-accent px-2.5 py-1.5 text-xs font-medium text-vibe-on-accent transition-opacity hover:opacity-90"
              >
                {t('discover:demo.entry')}
              </Link>
              <span className="text-[11px] text-white/60">{t('discover:demo.entryHint')}</span>
            </div>
          </section>

          {/* Community rules */}
          <section data-testid="discover-rules" className="rounded-lg border border-vibe-border bg-vibe-surface">
            <h2 className="border-b border-vibe-border px-4 py-2.5 text-sm font-semibold text-vibe-text">
              {t('discover:rules.title')}
            </h2>
            <ul className="space-y-2 px-4 py-3 text-xs leading-relaxed text-vibe-muted">
              {[1, 2, 3, 4].map((n) => (
                <li key={n} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-vibe-accent" aria-hidden="true" />
                  <span>{t('discover:rules.rule' + n)}</span>
                </li>
              ))}
            </ul>
            <div className="px-4 pb-3">
              <a
                href={COMMUNITY_RULES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-vibe-accent hover:underline"
              >
                {t('discover:rules.full')}
              </a>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
