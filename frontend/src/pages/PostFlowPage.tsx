import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  GitBranch,
  PenLine,
  RotateCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { apiClient } from '../api/client';
import type { ApiResponse } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import { PostStateBadges } from '../components/PostCard';
import Skeleton from '../components/Skeleton';
import type { UserReviewEntry } from '../components/ReviewScoreCurve';
import {
  postFlowStage,
  postPublishState,
  type PostFlowStage,
} from '../lib/postFlow';
import { normalizeReviewScore } from '../lib/score';
import { timeAgo } from '../lib/time';
import type { PageResponse, PostPageVo } from '../types/post';

const PAGE_SIZE = 50;

/** The queue rows the admin endpoint serves; this page only needs to count them. */
interface PendingPostRow {
  /** Long on the server, serialized as a string by JacksonConfig. */
  id: string;
  title: string;
  status: number;
}

const STAGE_TONE: Record<PostFlowStage, string> = {
  held: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning',
  rejected: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger',
  publishedReviewNotRecorded: 'border-vibe-border bg-vibe-card text-vibe-muted',
  publishedReviewing: 'border-vibe-accent/40 bg-vibe-accent/10 text-vibe-accent',
  publishedReviewed: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success',
  publishedReviewFailed: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger',
  publishedReviewUnknown: 'border-vibe-border bg-vibe-card text-vibe-muted',
  unknown: 'border-vibe-border bg-vibe-card text-vibe-muted',
};

const STAGE_HINT: Record<PostFlowStage, string> = {
  held: 'flow:posts.heldHint',
  rejected: 'flow:posts.rejectedHint',
  publishedReviewNotRecorded: 'flow:posts.notRecordedHint',
  publishedReviewing: 'flow:posts.reviewPendingHint',
  publishedReviewed: 'flow:posts.reviewedHint',
  publishedReviewFailed: 'flow:posts.reviewFailedHint',
  publishedReviewUnknown: 'flow:posts.unknownHint',
  unknown: 'flow:posts.unknownHint',
};

interface FlowStepProps {
  index: number;
  icon: LucideIcon;
  title: string;
  desc: string;
  reads: string;
  badge: string;
}

function FlowStep({ index, icon: Icon, title, desc, reads, badge }: FlowStepProps) {
  return (
    <div className="flex gap-2.5 rounded-md border border-vibe-border bg-vibe-bg p-2.5">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-vibe-border bg-vibe-card font-mono text-[11px] tabular-nums text-vibe-muted">
        {index}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 shrink-0 text-vibe-accent" aria-hidden="true" />
          <p className="text-sm font-medium text-vibe-text">{title}</p>
          <span className="rounded-full border border-vibe-border bg-vibe-card px-1.5 py-0.5 text-[11px] text-vibe-faint">
            {badge}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-vibe-muted">{desc}</p>
        <p className="mt-1 font-mono text-[11px] leading-relaxed text-vibe-faint">{reads}</p>
      </div>
    </div>
  );
}

/**
 * One page for the whole post lifecycle. The publishing lane (submit → safety
 * gate → publish decision → human review) is drawn separately from the AI review
 * lane, because they are separate in the backend: review runs after a post is
 * already published and its failure never changes `status`.
 *
 * <p>Every state on this page is read from an existing endpoint — the author
 * view of `GET /posts`, `GET /agent-logs/user/{id}`, and (for admins)
 * `GET /admin/pending-posts`. The expandable source list at the bottom names
 * each field.</p>
 */
export default function PostFlowPage() {
  const { t } = useTranslation(['flow', 'common', 'post']);
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'ADMIN';
  const [searchParams] = useSearchParams();
  const focusedId = searchParams.get('post');

  const postsQuery = useQuery<PostPageVo[]>({
    queryKey: ['flow', 'posts', user?.id],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<PageResponse<PostPageVo>>>('/posts', {
        params: { userId: user?.id, page: 1, size: PAGE_SIZE },
      });
      return res.data.data?.list ?? [];
    },
    enabled: !!user?.id,
    staleTime: 1000 * 30,
  });

  // The public per-user evidence index: the latest completed review of each
  // ACTIVE post, which is exactly the review side of this flow.
  const evidenceQuery = useQuery<UserReviewEntry[]>({
    queryKey: ['flow', 'evidence', user?.id],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<UserReviewEntry[]>>(
        `/agent-logs/user/${user?.id}`,
      );
      return res.data.data ?? [];
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60,
  });

  const pendingQuery = useQuery<PendingPostRow[]>({
    queryKey: ['flow', 'admin', 'pending-posts'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<PendingPostRow[]>>('/admin/pending-posts');
      return res.data.data ?? [];
    },
    enabled: isAdmin,
    staleTime: 1000 * 30,
  });

  const posts = postsQuery.data ?? [];
  const counts = { published: 0, held: 0, rejected: 0 };
  for (const post of posts) {
    const state = postPublishState(post);
    if (state === 'published') counts.published += 1;
    else if (state === 'held') counts.held += 1;
    else if (state === 'rejected') counts.rejected += 1;
  }

  const evidenceByPost = useMemo(() => {
    const map = new Map<string, UserReviewEntry>();
    for (const entry of evidenceQuery.data ?? []) {
      map.set(String(entry.postId), entry);
    }
    return map;
  }, [evidenceQuery.data]);

  const pendingCount = pendingQuery.data?.length ?? 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 shrink-0 text-vibe-accent" aria-hidden="true" />
            <h1 className="text-2xl font-semibold text-vibe-text">{t('flow:title')}</h1>
          </div>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-vibe-muted">
            {t('flow:subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/post/new"
            className="inline-flex items-center gap-1.5 rounded-md bg-vibe-accent px-3 py-2 text-xs font-medium text-vibe-on-accent transition-colors hover:bg-vibe-accent/90"
          >
            <PenLine className="h-3.5 w-3.5" />
            {t('flow:newPost')}
          </Link>
          <Link
            to="/creations"
            className="inline-flex items-center gap-1.5 rounded-md border border-vibe-border bg-vibe-card px-3 py-2 text-xs text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
          >
            {t('flow:myCreations')}
          </Link>
        </div>
      </header>

      {/* The one sentence this page must never bury. */}
      <p
        data-testid="flow-review-not-a-gate"
        className="mb-8 rounded-lg border border-vibe-accent/30 bg-vibe-accent/10 p-3 text-sm leading-relaxed text-vibe-text"
      >
        {t('flow:notAGate')}
      </p>

      <section aria-labelledby="flow-how" className="mb-8">
        <h2 id="flow-how" className="text-sm font-semibold text-vibe-text">
          {t('flow:how.title')}
        </h2>
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="rounded-lg border border-vibe-border bg-vibe-surface p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-vibe-muted">
              {t('flow:how.publishLane')}
            </p>
            <div className="mt-2 space-y-2">
              <FlowStep
                index={1}
                icon={PenLine}
                title={t('flow:how.steps.submit.title')}
                desc={t('flow:how.steps.submit.desc')}
                reads={t('flow:how.steps.submit.reads')}
                badge={t('flow:how.badge.publish')}
              />
              <FlowStep
                index={2}
                icon={ShieldCheck}
                title={t('flow:how.steps.safety.title')}
                desc={t('flow:how.steps.safety.desc')}
                reads={t('flow:how.steps.safety.reads')}
                badge={t('flow:how.badge.safety')}
              />
              <FlowStep
                index={3}
                icon={GitBranch}
                title={t('flow:how.steps.publish.title')}
                desc={t('flow:how.steps.publish.desc')}
                reads={t('flow:how.steps.publish.reads')}
                badge={t('flow:how.badge.publish')}
              />
              <div className="ml-3 border-l-2 border-vibe-warning/40 pl-2">
                <FlowStep
                  index={4}
                  icon={User}
                  title={t('flow:how.steps.human.title')}
                  desc={t('flow:how.steps.human.desc')}
                  reads={t('flow:how.steps.human.reads')}
                  badge={t('flow:how.badge.held')}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-vibe-border bg-vibe-surface p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-vibe-muted">
              {t('flow:how.reviewLane')}
            </p>
            <div className="mt-2 space-y-2">
              <FlowStep
                index={5}
                icon={Bot}
                title={t('flow:how.steps.review.title')}
                desc={t('flow:how.steps.review.desc')}
                reads={t('flow:how.steps.review.reads')}
                badge={t('flow:how.badge.after')}
              />
            </div>
            <p
              data-testid="flow-review-lane-note"
              className="mt-2 rounded-md border border-vibe-border bg-vibe-bg p-2.5 text-xs leading-relaxed text-vibe-muted"
            >
              {t('flow:how.reviewNote')}
            </p>
          </div>
        </div>
      </section>

      {isAdmin && (
        <section
          aria-labelledby="flow-admin"
          className="mb-8 rounded-lg border border-vibe-border bg-vibe-surface p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 id="flow-admin" className="text-sm font-semibold text-vibe-text">
                {t('flow:admin.title')}
              </h2>
              <p className="mt-1 text-xs text-vibe-muted">
                {pendingQuery.isLoading
                  ? t('common:loading')
                  : pendingQuery.isError
                    ? t('flow:admin.error')
                    : pendingCount === 0
                      ? t('flow:admin.empty')
                      : t('flow:admin.waiting', { count: pendingCount })}
              </p>
            </div>
            <Link
              to="/admin/audit"
              className="inline-flex items-center gap-1.5 rounded-md border border-vibe-border bg-vibe-card px-3 py-2 text-xs text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
            >
              {t('flow:admin.open')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      <section aria-labelledby="flow-posts">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="flow-posts" className="text-sm font-semibold text-vibe-text">
              {t('flow:posts.title')}
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-vibe-muted">
              {t('flow:posts.subtitle')}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs tabular-nums text-vibe-muted">
            <span
              data-testid="flow-count-published"
              className="rounded-full border border-vibe-success/40 bg-vibe-success/10 px-2 py-0.5 text-vibe-success"
            >
              {t('flow:summary.published')} {counts.published}
            </span>
            <span
              data-testid="flow-count-held"
              className="rounded-full border border-vibe-warning/40 bg-vibe-warning/10 px-2 py-0.5 text-vibe-warning"
            >
              {t('flow:summary.held')} {counts.held}
            </span>
            <span
              data-testid="flow-count-rejected"
              className="rounded-full border border-vibe-danger/40 bg-vibe-danger/10 px-2 py-0.5 text-vibe-danger"
            >
              {t('flow:summary.rejected')} {counts.rejected}
            </span>
          </div>
        </div>

        {postsQuery.isError ? (
          <div
            role="alert"
            className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-vibe-danger/40 bg-vibe-danger/5 p-4 text-sm text-vibe-danger"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {t('flow:posts.error')}
            </span>
            <button
              type="button"
              onClick={() => postsQuery.refetch()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-danger/30 bg-vibe-danger/10 px-2 py-1.5 text-xs hover:bg-vibe-danger/20"
            >
              <RotateCw className="h-3.5 w-3.5" />
              {t('flow:posts.retry')}
            </button>
          </div>
        ) : postsQuery.isLoading ? (
          <div aria-label={t('flow:posts.loadingAria')} className="mt-3 space-y-2">
            <Skeleton className="h-20 rounded-lg" />
            <Skeleton className="h-20 rounded-lg" />
            <Skeleton className="h-20 rounded-lg" />
          </div>
        ) : posts.length === 0 ? (
          <div className="mt-3 rounded-lg border border-vibe-border bg-vibe-surface p-10 text-center">
            <p className="text-sm text-vibe-muted">{t('flow:posts.empty')}</p>
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {posts.map((post) => {
              const stage = postFlowStage(post);
              const publishState = postPublishState(post);
              const focused = focusedId != null && String(post.id) === focusedId;
              const canOpen = publishState === 'published' || publishState === 'held';
              const evidence = evidenceByPost.get(String(post.id));
              return (
                <li
                  key={post.id}
                  data-testid="flow-post-row"
                  data-stage={stage}
                  data-publish-state={publishState}
                  className={
                    'rounded-lg border bg-vibe-surface p-3 transition-colors ' +
                    (focused
                      ? 'border-vibe-accent ring-1 ring-vibe-accent/40'
                      : 'border-vibe-border')
                  }
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {canOpen ? (
                        <Link
                          to={'/post/' + post.id}
                          className="block truncate text-sm font-medium text-vibe-text transition-colors hover:text-vibe-accent"
                        >
                          {post.title}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-medium text-vibe-text">{post.title}</p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          data-testid="flow-stage"
                          className={'rounded-full border px-2 py-0.5 text-xs ' + STAGE_TONE[stage]}
                        >
                          {t('flow:stage.' + stage)}
                        </span>
                        <PostStateBadges post={post} />
                      </div>
                    </div>
                    {canOpen && (
                      <Link
                        to={'/post/' + post.id}
                        className="inline-flex shrink-0 items-center gap-1 text-xs text-vibe-muted transition-colors hover:text-vibe-accent"
                      >
                        {t('flow:posts.open')}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-vibe-muted">
                    {t(STAGE_HINT[stage])}
                  </p>

                  {focused && (
                    <p
                      data-testid="flow-just-submitted"
                      className="mt-1 text-xs font-medium text-vibe-accent"
                    >
                      {t('flow:posts.justSubmitted')}
                    </p>
                  )}

                  {stage === 'publishedReviewed' &&
                    (evidence ? (
                      <p data-testid="flow-evidence" className="mt-1 text-xs text-vibe-muted">
                        <span className="font-medium text-vibe-text">
                          {t('flow:posts.evidence')}
                        </span>
                        {' · '}
                        {evidence.score != null
                          ? t('flow:posts.evidenceScore', {
                              score: normalizeReviewScore(evidence.score),
                            })
                          : t('flow:posts.evidenceNoScore')}
                        {evidence.severity ? ' · ' + evidence.severity : ''}
                        {' · '}
                        {timeAgo(evidence.reviewedAt)}
                      </p>
                    ) : (
                      <p data-testid="flow-evidence-none" className="mt-1 text-xs text-vibe-faint">
                        {t('flow:posts.noEvidence')}
                      </p>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <details className="mt-8 rounded-lg border border-vibe-border bg-vibe-surface">
        <summary className="cursor-pointer px-4 py-2.5 text-xs text-vibe-muted transition-colors hover:text-vibe-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vibe-accent">
          {t('flow:sources.title')}
        </summary>
        <dl className="grid gap-3 border-t border-vibe-border p-4 text-xs sm:grid-cols-2">
          {[
            ['postStatus', 'postStatusValue'],
            ['reviewState', 'reviewStateValue'],
            ['reviewEvidence', 'reviewEvidenceValue'],
            ['heldQueue', 'heldQueueValue'],
          ].map(([labelKey, valueKey]) => (
            <div key={labelKey}>
              <dt className="font-medium text-vibe-text">{t('flow:sources.' + labelKey)}</dt>
              <dd className="mt-0.5 font-mono text-[11px] leading-relaxed text-vibe-faint">
                {t('flow:sources.' + valueKey)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-vibe-border px-4 py-2 text-xs leading-relaxed text-vibe-faint">
          {t('flow:sources.note')}
        </p>
      </details>
    </div>
  );
}
