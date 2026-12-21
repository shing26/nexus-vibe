import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { PostPageVo } from '../types/post';
import { Heart, MessageCircle, Eye, Copy, Check, GitFork, Link2, ChevronDown, Pin, PinOff, Star } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import { useToastStore } from '../stores/toastStore';
import { AI_REVIEW, POST_STATUS, aiReviewLabel, postStatusLabel } from '../lib/postStatus';
import { normalizeReviewScore } from '../lib/score';
import { timeAgo } from '../lib/time';
import { useFavorites } from '../lib/favorites';

interface PostCardProps {
  post: PostPageVo;
  /**
   * `default` is the dense topic-row shared by channel/search feeds. `home` is the
   * home-page presentation: avatar block, score/100 + severity chips, author/channel/time
   * line, engagement counts and a favourite control on the row itself.
   */
  variant?: 'default' | 'home';
}

const AVATAR_PALETTE = ['#0969DA', '#8250DF', '#BF3989', '#1A7F37', '#9A6700', '#1B7C83'];

/** Deterministic colour per post, so the same row keeps its avatar across reloads. */
function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function scoreTone(score: number): string {
  if (score >= 80) return 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success';
  if (score >= 60) return 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning';
  return 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger';
}

const HOME_SEVERITY_TONE: Record<string, string> = {
  low: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success',
  medium: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning',
  high: 'border-vibe-high/40 bg-vibe-high/10 text-vibe-high',
  critical: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger',
  unavailable: 'border-vibe-border bg-vibe-surface text-vibe-muted',
  unknown: 'border-vibe-border bg-vibe-surface text-vibe-muted',
};

const POST_STATUS_TONE: Record<number, string> = {
  [POST_STATUS.ACTIVE]: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success',
  [POST_STATUS.PENDING_REVIEW]: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning',
  [POST_STATUS.REJECTED]: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger',
};

const AI_REVIEW_TONE: Record<number, string> = {
  [AI_REVIEW.NOT_REVIEWED]: 'text-vibe-faint',
  [AI_REVIEW.REVIEWED]: 'text-vibe-accent',
  [AI_REVIEW.REVIEWING]: 'text-vibe-warning',
  [AI_REVIEW.FAILED]: 'text-vibe-danger',
};

const REVIEW_SEVERITY_TONE: Record<string, string> = {
  critical: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger',
  high: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning',
  low: 'border-vibe-border bg-vibe-card text-vibe-muted',
};

/**
 * The state of one row, as words. Shared by `PostCard` and `UserProfilePage` so the
 * codes are read through `lib/postStatus` in both places and an unrecognised code
 * still renders a visible label. The reason is plain text in the row — a held post
 * must not look like an ordinary post with its state hidden behind a hover.
 */
export function PostStateBadges({ post }: { post: PostPageVo }) {
  const { t } = useTranslation(['post', 'common']);
  const reason = post.status === POST_STATUS.REJECTED ? post.rejectionReason : null;
  const score = post.aiReviewScore > 0 ? normalizeReviewScore(post.aiReviewScore) : null;
  const aiText =
    post.aiReviewed === AI_REVIEW.REVIEWED && score != null
      ? `${aiReviewLabel(post.aiReviewed)} · ${score}`
      : aiReviewLabel(post.aiReviewed);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        data-testid="post-status-badge"
        className={
          'rounded-full border px-2 py-0.5 text-xs ' +
          (POST_STATUS_TONE[post.status] ?? 'border-vibe-border bg-vibe-card text-vibe-muted')
        }
      >
        {postStatusLabel(post.status)}
      </span>
      <span
        data-testid="ai-review-badge"
        className={'text-xs ' + (AI_REVIEW_TONE[post.aiReviewed] ?? 'text-vibe-muted')}
      >
        {t('common:stateBadgePrefix')}
        {aiText}
      </span>
      {post.aiReviewed === AI_REVIEW.REVIEWED && post.reviewSeverity != null && REVIEW_SEVERITY_TONE[post.reviewSeverity] && (
        <span
          data-testid="review-severity-badge"
          className={'rounded-full border px-2 py-0.5 text-xs ' + REVIEW_SEVERITY_TONE[post.reviewSeverity]}
        >
          {t('post:reviewSeverity.' + post.reviewSeverity)}
        </span>
      )}
      {reason && (
        <span
          data-testid="rejection-reason"
          className="basis-full text-xs text-vibe-danger"
        >
          {t('post:rejectReasonPrefix')}
          {reason}
        </span>
      )}
    </span>
  );
}

function stripHtml(text: string): string {
  return text?.replace(/<[^>]*>/g, '') ?? '';
}

interface PreviewInfo {
  label: string;
  code: string;
}

/**
 * The first fenced block (or first plain lines) of the body. It feeds the copy
 * action and the row's collapsible preview; the row itself stays one line until
 * the reader asks for the code, so the list keeps its Discourse density.
 */
function getPreview(post: PostPageVo): PreviewInfo | null {
  const content = post.content || '';
  const fenced = content.match(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/);
  if (fenced) {
    return { label: fenced[1] || 'code', code: fenced[2].trim() };
  }
  const plain = stripHtml(content).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2);
  if (plain.length === 0) return null;
  return { label: post.postType === 'prompt' ? 'prompt' : 'text', code: plain.join('\n') };
}

/**
 * One topic-row of the v2 list: full-width, separated by the row's own bottom
 * border, no card box. Title on the first line; channel, author, relative time
 * and the right-aligned counts on one metadata line. The role and template type
 * live on the detail page now — the row carries only what a reader scans for.
 * The first code block is one chevron away and collapsed by default.
 */
export default function PostCard({ post, variant = 'default' }: PostCardProps) {
  const { t } = useTranslation(['post', 'common']);
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'ADMIN';
  const isPinned = post.isPinned === 1;
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [forking, setForking] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const preview = getPreview(post);
  const { favorites, toggle: toggleFavorite } = useFavorites();
  const isFavorited = favorites.some((item) => item.id === String(post.id));

  const aiScore = normalizeReviewScore(post.aiReviewScore ?? 0);
  /**
   * The row's AI credential. Spike rule: only what the list payload really
   * carries — the reviewed state code and the score. Severity and retry counts
   * have no list field yet, so no invented color encodes them; the check mark
   * means exactly "this row's review completed and was recorded" (aiReviewed
   * REVIEWED), nothing more.
   */
  const credential =
    post.aiReviewed === AI_REVIEW.REVIEWED && aiScore > 0 ? (
      <span
        data-testid="ai-credential"
        title={t('post:credential.scoreTitle', { score: aiScore })}
        className="inline-flex items-center gap-1 rounded border border-vibe-success/45 bg-vibe-success/5 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-vibe-success"
      >
        <Check className="h-3 w-3" aria-hidden="true" />
        <span>{aiScore}</span>
        <span aria-hidden="true">/100</span>
        <span>{t('post:credential.verified')}</span>
      </span>
    ) : post.aiReviewed === AI_REVIEW.REVIEWING ? (
      <span data-testid="ai-credential" className="inline-flex items-center gap-1 text-xs text-vibe-warning">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vibe-warning" />
        {t('post:credential.reviewing')}
      </span>
    ) : post.aiReviewed === AI_REVIEW.FAILED ? (
      <span data-testid="ai-credential" className="inline-flex items-center gap-1 text-xs text-vibe-danger">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vibe-danger" />
        {t('post:credential.failed')}
      </span>
    ) : null;

  const handleCopyLink = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(window.location.origin + '/post/' + post.id);
    addToast(t('common:toast.linkCopied'), 'success');
  };

  const handleCopyPrompt = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!preview) return;
    navigator.clipboard.writeText(preview.code);
    setCopied(true);
    addToast(t('common:toast.promptCopied'), 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFork = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate('/login');
      return;
    }
    setForking(true);
    try {
      const res = await apiClient.post('/posts/' + post.id + '/fork');
      const postId = res.data?.data?.postId;
      // Checked rather than assumed. This used to read `res.data.data.postId`
      // straight, so an envelope with a null body reached its catch by throwing a
      // TypeError, which reported "Fork failed" for a response the server said was
      // fine and would have kept doing so if the shape ever changed again.
      if (!postId) {
        addToast(t('common:toast.forkFailed'), 'error');
        return;
      }
      addToast(t('common:toast.templateForked'), 'success');
      navigate('/post/' + postId);
    } catch {
      addToast(t('common:toast.forkFailed'), 'error');
    } finally {
      setForking(false);
    }
  };

  const handleTogglePin = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await apiClient.post('/posts/' + post.id + (isPinned ? '/unpin' : '/pin'));
      addToast(isPinned ? t('post:toast.unpinned') : t('post:toast.pinned'), 'success');
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      queryClient.invalidateQueries({ queryKey: ['post', post.id] });
    } catch {
      addToast(t('post:toast.pinFailed'), 'error');
    }
  };

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const saved = toggleFavorite({
      id: String(post.id),
      title: post.title,
      authorName: post.authorName ?? '',
      categoryName: post.categoryName,
      score: post.aiReviewed === AI_REVIEW.REVIEWED ? aiScore : null,
      savedAt: new Date().toISOString(),
    });
    addToast(t(saved ? 'post:favorite.added' : 'post:favorite.removed'), 'success');
  };

  // Admin controls exist on every row; the rest appear only where the row has
  // something to act on.
  const hasActions = !!(isAdmin || preview || post.postType === 'prompt');

  if (variant === 'home') {
    const severityKey = post.reviewSeverity ?? '';
    const severityKnown = ['low', 'medium', 'high', 'critical'].includes(severityKey);
    const severityLabel = severityKnown
      ? t('post:reviewSeverity.' + severityKey)
      : t('post:severityUnknown');
    const severityTone = HOME_SEVERITY_TONE[severityKey] ?? HOME_SEVERITY_TONE.unknown;

    const homeCredential =
      post.aiReviewed === AI_REVIEW.REVIEWED ? (
        <span
          data-testid="ai-credential"
          title={t('post:credential.scoreTitle', { score: aiScore })}
          className={
            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums ' +
            scoreTone(aiScore)
          }
        >
          <span>{t('post:aiChipLabel')}</span>
          <span className="font-semibold">{aiScore}/100</span>
          <span className="sr-only">{t('post:credential.verified')}</span>
        </span>
      ) : post.aiReviewed === AI_REVIEW.REVIEWING ? (
        <span
          data-testid="ai-credential"
          className="inline-flex items-center gap-1 rounded-full border border-vibe-warning/40 bg-vibe-warning/10 px-2 py-0.5 text-[11px] text-vibe-warning"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vibe-warning" />
          {t('post:aiChipLabel')} · {t('post:credential.reviewing')}
        </span>
      ) : post.aiReviewed === AI_REVIEW.FAILED ? (
        <span
          data-testid="ai-credential"
          className="inline-flex items-center gap-1 rounded-full border border-vibe-danger/40 bg-vibe-danger/10 px-2 py-0.5 text-[11px] text-vibe-danger"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vibe-danger" />
          {t('post:aiChipLabel')} · {t('post:credential.failed')}
        </span>
      ) : (
        <span
          data-testid="ai-credential"
          className="inline-flex items-center gap-1 rounded-full border border-vibe-border bg-vibe-surface px-2 py-0.5 text-[11px] text-vibe-muted"
        >
          {t('post:aiChipLabel')} · {t('post:aiChipNotReviewed')}
        </span>
      );

    // The severity chip is permanent on a home row: a recorded verdict shows its
    // real level, while an unreviewed row (or one with no recorded severity) shows
    // the neutral "not decided" capsule instead of dropping the slot silently.
    const homeSeverity = (
      <span
        data-testid="severity-chip"
        className={'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ' + severityTone}
      >
        <span>{t('post:severityPrefix')}</span>
        <span className="font-medium">{severityLabel}</span>
      </span>
    );

    const favoriteButton = (
      <button
        type="button"
        onClick={handleToggleFavorite}
        data-testid="favorite-toggle"
        aria-pressed={isFavorited}
        aria-label={isFavorited ? t('post:rowFavorite.remove') : t('post:rowFavorite.addLong')}
        title={
          (isFavorited ? t('post:rowFavorite.remove') : t('post:rowFavorite.addLong')) +
          ' · ' +
          t('post:rowFavorite.localHint')
        }
        className={
          'press-feedback inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors ' +
          (isFavorited
            ? 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning hover:bg-vibe-warning/15'
            : 'border-vibe-border bg-vibe-card text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent')
        }
      >
        <Star
          className="h-3.5 w-3.5"
          fill={isFavorited ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
        <span>{isFavorited ? t('post:rowFavorite.saved') : t('post:rowFavorite.add')}</span>
      </button>
    );

    const quickActions = (
      <div className="hidden items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none sm:flex">
        {isAdmin && (
          <button
            type="button"
            onClick={handleTogglePin}
            aria-label={isPinned ? t('post:actions.unpin') : t('post:actions.pin')}
            title={isPinned ? t('post:actions.unpin') : t('post:actions.pin')}
            className="press-feedback inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-1.5 py-1 text-xs text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent"
          >
            {isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
          </button>
        )}
        {preview && (
          <button
            type="button"
            onClick={handleCopyPrompt}
            title={t('post:actions.copyPromptTitle')}
            className="press-feedback inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-1.5 py-1 text-xs text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent"
          >
            {copied ? <Check className="h-3 w-3 text-vibe-success" /> : <Copy className="h-3 w-3" />}
            <span className="sr-only">{copied ? t('post:actions.copied') : t('post:actions.copy')}</span>
          </button>
        )}
        {post.postType === 'prompt' && (
          <button
            type="button"
            onClick={handleFork}
            disabled={forking}
            title={t('post:actions.forkTitle')}
            className="press-feedback inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-1.5 py-1 text-xs text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent disabled:opacity-50"
          >
            <GitFork className="h-3 w-3" />
            <span className="sr-only">{forking ? t('post:actions.forking') : t('post:actions.fork')}</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleCopyLink}
          title={t('post:actions.copyLinkTitle')}
          className="press-feedback inline-flex items-center rounded-md border border-vibe-border bg-vibe-card px-1.5 py-1 text-xs text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent"
        >
          <Link2 className="h-3 w-3" />
          <span className="sr-only">{t('post:actions.copyLinkTitle')}</span>
        </button>
      </div>
    );

    return (
      <article
        data-testid="post-row"
        className="group relative flex items-start gap-3 border-b border-vibe-border px-3 py-3 transition-colors last:border-b-0 hover:bg-vibe-surface"
      >
        <Link
          to={'/post/' + post.id}
          aria-hidden="true"
          tabIndex={-1}
          data-testid="post-avatar"
          style={{ backgroundColor: avatarColor(String(post.id) + (post.authorName ?? '')) }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
        >
          {(post.authorName || '?').trim().charAt(0).toUpperCase()}
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link
              to={'/post/' + post.id}
              className="press-feedback block min-w-0 flex-1 truncate text-[15px] font-semibold leading-snug text-vibe-text hover:text-vibe-accent"
            >
              {post.title}
            </Link>
            {isPinned && (
              <span
                data-testid="pinned-badge"
                className="shrink-0 rounded-full border border-vibe-accent/40 bg-vibe-accent/10 px-2 py-0.5 text-[11px] font-medium text-vibe-accent"
              >
                {t('post:pinnedBadge')}
              </span>
            )}
            {preview && (
              <button
                type="button"
                onClick={() => setPreviewOpen((v) => !v)}
                aria-expanded={previewOpen}
                aria-label={t('post:actions.togglePreview', { label: preview.label })}
                title={t('post:actions.togglePreview', { label: preview.label })}
                className="press-feedback shrink-0 rounded p-0.5 text-vibe-faint transition-colors hover:text-vibe-accent"
              >
                <ChevronDown
                  className={
                    'h-3.5 w-3.5 transition-transform motion-reduce:transition-none ' +
                    (previewOpen ? 'rotate-180' : '')
                  }
                />
              </button>
            )}
          </div>

          {(homeCredential || homeSeverity) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {homeCredential}
              {homeSeverity}
            </div>
          )}

          <div className="mt-1.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap font-mono text-xs text-vibe-faint">
            <span className="min-w-0 truncate">{post.authorName}</span>
            {post.categoryName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="min-w-0 truncate">{post.categoryName}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="shrink-0 tabular-nums">{timeAgo(post.createTime)}</span>
          </div>

          {preview && previewOpen && (
            <div className="mt-2 overflow-hidden rounded-md border border-vibe-border bg-vibe-bg">
              <div className="flex items-center justify-between border-b border-vibe-border px-2 py-1 text-[11px] text-vibe-faint">
                <span className="font-mono">{preview.label}</span>
                <span>{t('post:actions.preview')}</span>
              </div>
              <pre className="max-h-48 overflow-auto p-2 font-mono text-xs leading-relaxed text-vibe-text">
                {preview.code}
              </pre>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums text-vibe-faint">
            <span
              className="flex items-center gap-1"
              title={t('post:counts.likes')}
              aria-label={t('post:counts.likesValue', { count: post.likeCount })}
            >
              <Heart className="h-3 w-3" aria-hidden="true" />
              <span aria-hidden="true">{post.likeCount}</span>
            </span>
            <span
              className="flex items-center gap-1"
              title={t('post:counts.comments')}
              aria-label={t('post:counts.commentsValue', { count: post.commentCount })}
            >
              <MessageCircle className="h-3 w-3" aria-hidden="true" />
              <span aria-hidden="true">{post.commentCount}</span>
            </span>
            <span
              className="flex items-center gap-1"
              title={t('post:counts.views')}
              aria-label={t('post:counts.viewsValue', { count: post.viewCount })}
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              <span aria-hidden="true">{post.viewCount}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {quickActions}
            {favoriteButton}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group relative border-b border-vibe-border px-3 py-2.5 transition-colors hover:bg-vibe-surface">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link
              to={'/post/' + post.id}
              className="press-feedback block min-w-0 flex-1 truncate text-sm text-vibe-text hover:text-vibe-accent"
            >
              {post.title}
            </Link>
            {isPinned && (
              <span
                data-testid="pinned-badge"
                className="shrink-0 rounded-full border border-vibe-accent/40 bg-vibe-accent/10 px-2 py-0.5 text-[11px] font-medium text-vibe-accent"
              >
                {t('post:pinnedBadge')}
              </span>
            )}
            {preview && (
              <button
                type="button"
                onClick={() => setPreviewOpen((v) => !v)}
                aria-expanded={previewOpen}
                aria-label={t('post:actions.togglePreview', { label: preview.label })}
                title={t('post:actions.togglePreview', { label: preview.label })}
                className="press-feedback shrink-0 rounded p-0.5 text-vibe-faint transition-colors hover:text-vibe-accent"
              >
                <ChevronDown
                  className={
                    'h-3.5 w-3.5 transition-transform motion-reduce:transition-none ' +
                    (previewOpen ? 'rotate-180' : '')
                  }
                />
              </button>
            )}
          </div>
          {/* One line at every width: the author truncates, nothing wraps, and the
              counts stay right-aligned. Role/template moved to the detail page. */}
          <div className="mt-1 flex items-center gap-2 overflow-hidden whitespace-nowrap font-mono text-xs text-vibe-faint">
            <span className="min-w-0 truncate">{post.authorName}</span>
            <span className="shrink-0 tabular-nums">{timeAgo(post.createTime)}</span>
            <span className="ml-auto flex shrink-0 items-center gap-2.5 tabular-nums">
              {credential}
              <span
                className="flex items-center gap-1"
                title={t('post:counts.likes')}
                aria-label={t('post:counts.likesValue', { count: post.likeCount })}
              >
                <Heart className="h-3 w-3 text-vibe-faint" aria-hidden="true" />
                <span aria-hidden="true">{post.likeCount}</span>
              </span>
              <span
                className="flex items-center gap-1"
                title={t('post:counts.comments')}
                aria-label={t('post:counts.commentsValue', { count: post.commentCount })}
              >
                <MessageCircle className="h-3 w-3 text-vibe-faint" aria-hidden="true" />
                <span aria-hidden="true">{post.commentCount}</span>
              </span>
              <span
                className="flex items-center gap-1"
                title={t('post:counts.views')}
                aria-label={t('post:counts.viewsValue', { count: post.viewCount })}
              >
                <Eye className="h-3 w-3 text-vibe-faint" aria-hidden="true" />
                <span aria-hidden="true">{post.viewCount}</span>
              </span>
            </span>
          </div>
          {preview && previewOpen && (
            <div className="mt-2 overflow-hidden rounded-md border border-vibe-border bg-vibe-bg">
              <div className="flex items-center justify-between border-b border-vibe-border px-2 py-1 text-[11px] text-vibe-faint">
                <span className="font-mono">{preview.label}</span>
                <span>{t('post:actions.preview')}</span>
              </div>
              {/* A plain pre, not CodeBlock: the list must stay light, and the
                  syntax-highlighted rendering belongs to the detail page. */}
              <pre className="max-h-48 overflow-auto p-2 font-mono text-xs leading-relaxed text-vibe-text">
                {preview.code}
              </pre>
            </div>
          )}
        </div>
        {/* Quick actions — hover reveal, on the right of the row. They return at
            `sm`: on a touch-width row they are unreachable anyway, and reserving
            their width would squeeze the single metadata line until the counts
            left the viewport. */}
        {hasActions && (
          <div className="hidden shrink-0 items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none sm:flex">
            {isAdmin && (
              <button
                type="button"
                onClick={handleTogglePin}
                aria-label={isPinned ? t('post:actions.unpin') : t('post:actions.pin')}
                title={isPinned ? t('post:actions.unpin') : t('post:actions.pin')}
                className="press-feedback inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-xs text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent"
              >
                {isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
              </button>
            )}
            {preview && (
              <button
                type="button"
                onClick={handleCopyPrompt}
                title={t('post:actions.copyPromptTitle')}
                className="press-feedback inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-xs text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent"
              >
                {copied ? <Check className="h-3 w-3 text-vibe-success" /> : <Copy className="h-3 w-3" />}
                {copied ? t('post:actions.copied') : t('post:actions.copy')}
              </button>
            )}
            {post.postType === 'prompt' && (
              <button
                type="button"
                onClick={handleFork}
                disabled={forking}
                title={t('post:actions.forkTitle')}
                className="press-feedback inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-xs text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent disabled:opacity-50"
              >
                <GitFork className="h-3 w-3" />
                {forking ? t('post:actions.forking') : t('post:actions.fork')}
              </button>
            )}
          </div>
        )}
        {/* The same device-local favorite action stays available on every feed
            surface (channel, search, profile). The home variant renders its
            larger labelled button in the dedicated right-hand stack above. */}
        <button
          type="button"
          data-testid="favorite-toggle"
          onClick={handleToggleFavorite}
          aria-pressed={isFavorited}
          aria-label={isFavorited ? t('post:rowFavorite.remove') : t('post:rowFavorite.addLong')}
          title={
            (isFavorited ? t('post:rowFavorite.remove') : t('post:rowFavorite.addLong')) +
            ' · ' +
            t('post:rowFavorite.localHint')
          }
          className={
            'press-feedback hidden shrink-0 rounded-md border p-1 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent sm:inline-flex ' +
            (isFavorited
              ? 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning'
              : 'border-vibe-border bg-vibe-card text-vibe-faint hover:text-vibe-accent')
          }
        >
          <Star
            className="h-3.5 w-3.5"
            fill={isFavorited ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          onClick={handleCopyLink}
          title={t('post:actions.copyLinkTitle')}
          className="press-feedback hidden shrink-0 text-vibe-faint opacity-0 transition-opacity hover:text-vibe-text focus-visible:opacity-100 group-hover:opacity-100 motion-reduce:transition-none sm:block"
        >
          <Link2 className="h-3.5 w-3.5" />
          <span className="sr-only">{t('post:actions.copyLinkTitle')}</span>
        </button>
      </div>
    </article>
  );
}
