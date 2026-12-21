import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../api/client';
import type { PostPageVo } from '../types/post';
import { AI_REVIEW } from '../lib/postStatus';
import { normalizeReviewScore } from '../lib/score';
import { COMMUNITY_RULES_URL } from '../links';

interface TagUsage {
  tagId: number;
  name: string;
  /** The API serialises this count as a string on some rows; display and order tolerate both. */
  postCount: number | string;
}

function asPostList(body: unknown): PostPageVo[] {
  if (Array.isArray(body)) return body as PostPageVo[];
  if (body && typeof body === 'object') {
    const list = (body as { list?: unknown }).list;
    if (Array.isArray(list)) return list as PostPageVo[];
  }
  return [];
}

function discussionWeight(post: PostPageVo): number {
  return (post.likeCount ?? 0) + (post.commentCount ?? 0) * 2;
}

/**
 * "Weekly picks" ranks reviewed posts by their /100 review score plus a bounded
 * discussion term, so a high score leads and an active thread can lift a close
 * runner-up. Nothing here invents a number: every title, score and tag count is
 * the value the public API returned.
 */
function weeklyWeight(post: PostPageVo): number {
  const score = normalizeReviewScore(post.aiReviewScore ?? 0);
  return score * 10 + Math.min(200, discussionWeight(post) * 5);
}

export default function HomeRightRail({ enabled = true }: { enabled?: boolean }) {
  const { t } = useTranslation('home');

  const { data: weeklyData } = useQuery({
    // Held until the primary feed settled: the weekly query hits the same /posts
    // endpoint, and starting both at once would double a failing request on a
    // season where the feed itself is the failure being reported.
    enabled,
    queryKey: ['posts', 'weekly-picks'],
    queryFn: async () => {
      const body = (
        await apiClient.get('/posts', {
          params: { aiScoreMin: 1, sort: 'ai', type: 'post', size: 20, page: 1 },
        })
      ).data.data;
      return asPostList(body);
    },
    staleTime: 1000 * 60 * 5,
  });

  const { data: tagsData } = useQuery({
    queryKey: ['tags', 'usage', 'home'],
    queryFn: async () => {
      const body = (await apiClient.get('/tags/usage')).data.data;
      if (!Array.isArray(body)) return [];
      return (body as TagUsage[]).filter(
        (tag) => tag && typeof tag.name === 'string' && typeof tag.tagId === 'number',
      );
    },
    staleTime: 1000 * 60 * 5,
  });

  const weekly = [...(weeklyData ?? [])]
    .filter((post) => post && post.aiReviewed === AI_REVIEW.REVIEWED && post.aiReviewScore > 0)
    .sort((a, b) => weeklyWeight(b) - weeklyWeight(a))
    .slice(0, 3);

  const tags = [...(tagsData ?? [])]
    .filter((tag) => Number(tag.postCount ?? 0) > 0)
    .sort((a, b) => Number(b.postCount ?? 0) - Number(a.postCount ?? 0))
    .slice(0, 6);

  const rules = [
    t('rules.rule1'),
    t('rules.rule2'),
    t('rules.rule3'),
    t('rules.rule4'),
  ];

  return (
    <div className="space-y-4">
      <section
        data-testid="weekly-picks"
        className="rounded-lg border border-vibe-border bg-vibe-card p-4"
      >
        <h2 className="text-sm font-semibold text-vibe-text">{t('weekly.title')}</h2>
        <p className="mt-0.5 text-[11px] text-vibe-muted">{t('weekly.subtitle')}</p>
        {weekly.length === 0 ? (
          <p className="mt-2 text-xs text-vibe-muted">{t('weekly.empty')}</p>
        ) : (
          <ol className="mt-2.5 space-y-2">
            {weekly.map((post, index) => {
              const score = normalizeReviewScore(post.aiReviewScore ?? 0);
              return (
                <li key={post.id} className="flex items-start gap-2">
                  <span className="w-4 shrink-0 font-mono text-xs font-semibold text-vibe-accent">
                    {index + 1}
                  </span>
                  <Link
                    to={'/post/' + post.id}
                    title={post.title}
                    className="min-w-0 flex-1 truncate text-xs leading-relaxed text-vibe-text hover:text-vibe-accent"
                  >
                    {post.title}
                  </Link>
                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-vibe-success">
                    {score}/100
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section
        data-testid="hot-tags"
        className="rounded-lg border border-vibe-border bg-vibe-card p-4"
      >
        <h2 className="text-sm font-semibold text-vibe-text">{t('hotTags.title')}</h2>
        {tags.length === 0 ? (
          <p className="mt-2 text-xs text-vibe-muted">{t('hotTags.empty')}</p>
        ) : (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {tags.map((tag) => (
              <Link
                key={tag.tagId}
                to={'/search?tagId=' + tag.tagId}
                className="flex min-w-0 items-center justify-between gap-1 rounded-md border border-vibe-accent/20 bg-vibe-accent/5 px-2 py-1 text-[11px] text-vibe-accent transition-colors hover:border-vibe-accent/40 hover:bg-vibe-accent/10"
              >
                <span className="min-w-0 truncate">#{tag.name}</span>
                <span className="shrink-0 font-mono tabular-nums text-vibe-muted">{tag.postCount}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section
        data-testid="community-rules"
        className="rounded-lg border border-vibe-border bg-vibe-card p-4"
      >
        <h2 className="text-sm font-semibold text-vibe-text">{t('rules.title')}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-vibe-muted">
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <a
          href={COMMUNITY_RULES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-vibe-accent hover:underline"
        >
          {t('rules.full')}
        </a>
      </section>
    </div>
  );
}
