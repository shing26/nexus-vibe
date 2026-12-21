import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../api/client';

interface ShowcasePost {
  /** A string on the wire: Jackson serialises Long ids as strings so snowflake ids keep
   *  full precision in JavaScript. See backend JacksonConfig. */
  postId: string;
  title: string;
  aiReviewScore: number;
}

function scoreTone(score: number): string {
  if (score >= 80) return 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success';
  if (score >= 60) return 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning';
  return 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger';
}

/**
 * Points a visitor at one already-reviewed post, as the compact "featured review"
 * card in the home entry area.
 *
 * Renders nothing when the backend has no showcase post configured, so a deployment
 * without the seed looks exactly as it did before this existed.
 */
export default function ShowcaseEntry() {
  const { t } = useTranslation('home');
  const { data } = useQuery<ShowcasePost | null>({
    queryKey: ['showcase'],
    queryFn: async () => (await apiClient.get('/showcase')).data.data ?? null,
    staleTime: 1000 * 60 * 5,
  });

  if (!data?.postId) return null;

  return (
    <Link
      to={'/post/' + data.postId}
      data-testid="showcase-entry"
      className="press-feedback group flex items-center gap-3 rounded-lg border border-vibe-border bg-vibe-card px-4 py-3 transition-colors hover:border-vibe-accent/40 hover:bg-vibe-surface"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-vibe-success/30 bg-vibe-success/10">
        <ShieldCheck className="h-4 w-4 text-vibe-success" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-vibe-muted">
          {t('showcaseEntry.kicker')}
        </p>
        <p className="mt-0.5 truncate text-sm font-semibold text-vibe-text">
          {data.title}
        </p>
        {/* The sentence stays in the accessibility tree and the document text:
            the card is compact, not silent about being a recorded run. */}
        <span className="sr-only">
          {t('showcaseEntry.desc', { score: data.aiReviewScore })}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={
            'rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ' +
            scoreTone(data.aiReviewScore)
          }
        >
          {data.aiReviewScore}/100
        </span>
        <ArrowRight
          className="h-3.5 w-3.5 text-vibe-faint transition-colors group-hover:text-vibe-text"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
