import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { apiClient } from '../api/client';
import { useChannels } from '../api/useChannels';
import type { PostPageVo } from '../types/post';
import { AI_REVIEW } from '../lib/postStatus';
import { normalizeReviewScore } from '../lib/score';
import { timeAgo } from '../lib/time';

interface RelatedPostsProps {
  postId: string;
  categoryName: string;
}

/**
 * Same-channel posts below the review card. The backend has no "related" route,
 * so this is an honest same-category list from `GET /posts?categoryId=`; the
 * section renders nothing until the channel is resolved and at least one other
 * post comes back, and a failed read stays silent rather than inventing rows.
 */
export default function RelatedPosts({ postId, categoryName }: RelatedPostsProps) {
  const { t } = useTranslation('post');
  const { data: channels } = useChannels();
  const channel = Array.isArray(channels)
    ? channels.find((item) => item.name === categoryName)
    : undefined;

  const { data } = useQuery<PostPageVo[]>({
    queryKey: ['posts', 'related', postId, channel?.id],
    queryFn: async () => {
      const res = await apiClient.get('/posts', {
        params: { categoryId: channel!.id, size: 6, type: 'all' },
      });
      return res.data.data?.list ?? res.data.data ?? [];
    },
    enabled: !!channel && !!postId,
    staleTime: 1000 * 60 * 2,
    retry: false,
  });

  if (!channel || !Array.isArray(data)) return null;
  const items = data
    .filter((item) => String(item.id) !== String(postId))
    .slice(0, 4);
  if (items.length === 0) return null;

  const scoreTone = (value: number) =>
    value >= 80
      ? 'text-vibe-success'
      : value >= 60
        ? 'text-vibe-warning'
        : 'text-vibe-danger';

  return (
    <section data-testid="related-posts" className="mt-2 border-t border-vibe-border pt-4">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-vibe-text">{t('related.title')}</h2>
        <span className="text-[11px] text-vibe-muted">{t('related.subtitle')}</span>
      </div>
      <ul>
        {items.map((item) => {
          const score =
            item.aiReviewed === AI_REVIEW.REVIEWED && item.aiReviewScore > 0
              ? normalizeReviewScore(item.aiReviewScore)
              : null;
          return (
            <li key={item.id} className="border-b border-vibe-border/70 last:border-b-0">
              <Link
                to={'/post/' + item.id}
                data-testid="related-post"
                className="group flex items-start gap-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vibe-accent"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-vibe-accent group-hover:underline">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-vibe-faint">
                    {item.authorName} · {timeAgo(item.createTime)}
                  </span>
                </span>
                {score != null && (
                  <span className={'shrink-0 font-mono text-xs font-medium tabular-nums ' + scoreTone(score)}>
                    {score}/100
                  </span>
                )}
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-vibe-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
