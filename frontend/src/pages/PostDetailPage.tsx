import { useState, useMemo, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Heart,
  Share2,
  MessageCircle,
  Eye,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  GitFork,
  History,
  Pencil,
  Trash2,
  Loader2,
  RefreshCw,
  Star,
  Anchor,
  AlertCircle,
  Circle,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { apiClient } from '../api/client';
import type { ApiResponse } from '../api/client';
import { serverErrorMessage } from '../api/serverErrorMessage';
import { useAuthStore } from '../stores/authStore';
import { useToastStore } from '../stores/toastStore';
import { AI_REVIEW, POST_STATUS, postStatusLabel } from '../lib/postStatus';
import { normalizeReviewScore } from '../lib/score';
import { timeAgo } from '../lib/time';
import { readRole, readVariables } from '../components/promptMetadata';
import CommentBody from '../components/CommentBody';
import CodeBlock from '../components/CodeBlock';
import { AiReviewTerminal } from '../components/AiReviewTerminal';
import { ReviewStepStrip } from '../components/ui/ReviewStepStrip';
import EmptyState from '../components/EmptyState';
import QueryError from '../components/QueryError';
import PromptVersionPanel from '../components/PromptVersionPanel';
import PromptWorkedExample from '../components/PromptWorkedExample';
import CommentSentimentFilter from '../components/CommentSentimentFilter';
import RelatedPosts from '../components/RelatedPosts';
import {
  anchorElementId,
  anchorsByBlock,
  parseFencedCodeBlocks,
  resolveEvidenceAnchors,
} from '../lib/codeAnchors';
import { useFavorites } from '../lib/favorites';

import type { AiReviewDetail, Comment, PostPageVo } from '../types/post';
import { buildCommentThreads } from '../lib/commentThreads';

const AI_USER_ID = 999;

const AVATAR_PALETTE = ['#0969DA', '#8250DF', '#BF3989', '#1A7F37', '#9A6700', '#1B7C83'];

/** Deterministic colour per author, matching the home row's avatar treatment. */
function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function aiScoreTone(score: number): string {
  if (score >= 80) return 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success';
  if (score >= 60) return 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning';
  return 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger';
}

/** Same severity chip vocabulary and tones as the home rows. */
const SEVERITY_TONE: Record<string, string> = {
  low: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success',
  medium: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning',
  high: 'border-vibe-high/40 bg-vibe-high/10 text-vibe-high',
  critical: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger',
  unavailable: 'border-vibe-border bg-vibe-surface text-vibe-muted',
  unknown: 'border-vibe-border bg-vibe-surface text-vibe-muted',
};

/** Compress a set of 1-based line numbers into `L3` / `L7–L8` label fragments. */
function formatLineRanges(lines: number[]): string {
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  const flush = () => {
    ranges.push(start === prev ? `L${start}` : `L${start}–${prev}`);
  };
  for (let i = 1; i < sorted.length; i += 1) {
    const line = sorted[i];
    if (line === prev + 1) {
      prev = line;
    } else {
      flush();
      start = line;
      prev = line;
    }
  }
  flush();
  return ranges.join('、');
}

/**
 * `com.nexus.campus.entity.CommentStatus`. A create that trips the critical
 * keyword filter is stored as 2 (held for manual audit) and still answered with
 * 200 and a `CommentVo`, so the response body — not the status code — is what
 * tells the page whether the comment is public yet.
 */
const COMMENT_STATUS = {
  VISIBLE: 1,
  AUDIT_QUEUE: 2,
} as const;

/**
 * The comment the composer is currently answering. `rootId` is the thread root
 * the new reply belongs to (sent as `parentId`); `targetId` is the comment the
 * author clicked, quoted by the reply anchor.
 */
interface ReplyTarget {
  rootId: string;
  targetId: string;
  authorName: string;
}

/** A create submission for the comment mutation; `parentId` marks a reply. */
interface CommentSubmission {
  content: string;
  parentId?: number;
  targetId?: number;
}

function CopyButton({ code }: { code: string }) {
  const { t } = useTranslation('post');
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-0.5 text-[11px] text-vibe-muted transition-colors hover:bg-vibe-surface hover:text-vibe-text"
    >
      {copied ? (
        <><Check className="h-3 w-3" /> {t('actions.copied')}</>
      ) : (
        <><Copy className="h-3 w-3" /> {t('actions.copy')}</>
      )}
    </button>
  );
}

function estimateTokens(text: string): number {
  if (!text.trim()) return 0;
  const chineseChars = (text.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) || []).length;
  const asciiText = text.replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, ' ');
  const asciiWords = asciiText.split(/\s+/).filter(Boolean).length;
  return Math.round(chineseChars * 2 + asciiWords * 1.3);
}

const SENTIMENT_CHIP_KEY: Record<number, string> = {
  1: 'question',
  2: 'complaint',
  3: 'praise',
};

/**
 * The "复核闭环" rail card. It shows only states the data really carries: the
 * post was submitted, the current review status (pending / in progress /
 * completed / failed), and what the verdict means for the loop. There is no
 * public queue-depth or "nudge" endpoint, so no queue position or催促 count is
 * invented here — the refresh button re-reads the same post/review queries.
 */
function ReviewLoopCard({
  post,
  review,
  canManage,
  onRefresh,
}: {
  post: PostPageVo;
  review?: AiReviewDetail | null;
  canManage: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation('post');
  const status = post.aiReviewed;
  const reviewed = status === AI_REVIEW.REVIEWED;
  const reviewing = status === AI_REVIEW.REVIEWING;
  const failed = status === AI_REVIEW.FAILED;
  const approved = review
    ? review.isApproved === true ||
      Number(review.isApproved) === 1 ||
      String(review.isApproved).toLowerCase() === 'true'
    : null;

  const pill = reviewed
    ? approved === false
      ? { label: t('review.loopPillNeedsFix'), cls: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning' }
      : { label: t('review.loopPillApproved'), cls: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success' }
    : reviewing
      ? { label: t('review.loopPillReviewing'), cls: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning' }
      : failed
        ? { label: t('review.loopPillFailed'), cls: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger' }
        : { label: t('review.loopPillPending'), cls: 'border-vibe-border bg-vibe-surface text-vibe-muted' };

  const reviewedMeta = review?.reviewedAt
    ? timeAgo(review.reviewedAt)
    : t('review.loopStepMetaUnknown');
  const reviewStepTitle = reviewing
    ? t('review.loopStepReviewing')
    : reviewed
      ? t('review.loopStepReviewed')
      : failed
        ? t('review.loopStepFailed')
        : t('review.loopStepReviewPending');
  const reviewStepMeta = reviewing
    ? t('review.loopStepReviewMetaReviewing')
    : reviewed
      ? reviewedMeta
      : failed
        ? t('review.loopStepReviewMetaFailed')
        : t('review.loopStepReviewMetaPending');
  const decisionMeta = reviewed
    ? approved === false
      ? t('review.loopStepDecisionNeedsFix')
      : t('review.loopStepDecisionApproved')
    : t('review.loopStepDecisionPending');

  const steps: Array<{
    key: string;
    state: 'done' | 'active' | 'error' | 'pending';
    title: string;
    meta: string;
  }> = [
    {
      key: 'submitted',
      state: 'done',
      title:
        post.versionCount && post.versionCount > 0
          ? t('review.loopStepSubmittedVersion', { n: post.versionCount })
          : t('review.loopStepSubmitted'),
      meta:
        post.versionCount && post.versionCount > 0
          ? `v${post.versionCount}`
          : t('review.loopStepSubmittedMeta'),
    },
    {
      key: 'review',
      state: reviewing ? 'active' : reviewed ? 'done' : failed ? 'error' : 'pending',
      title: reviewStepTitle,
      meta: reviewStepMeta,
    },
    {
      key: 'decision',
      state: reviewed ? (approved === false ? 'active' : 'done') : 'pending',
      title: t('review.loopStepDecision'),
      meta: decisionMeta,
    },
  ];

  return (
    <section
      data-testid="review-loop"
      className="rounded-lg border border-vibe-border bg-vibe-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-vibe-text">
          <RefreshCw className="h-3.5 w-3.5 text-vibe-accent" aria-hidden="true" />
          {t('review.loopTitle')}
        </h2>
        <span className={'rounded-full border px-2 py-0.5 text-[11px] font-medium ' + pill.cls}>
          {pill.label}
        </span>
      </div>
      <ol className="mt-3 space-y-2.5">
        {steps.map((step) => (
          <li key={step.key} className="flex items-start gap-2">
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
              {step.state === 'done' ? (
                <Check className="h-4 w-4 text-vibe-success" aria-hidden="true" />
              ) : step.state === 'active' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-vibe-warning motion-reduce:animate-none" aria-hidden="true" />
              ) : step.state === 'error' ? (
                <AlertCircle className="h-4 w-4 text-vibe-danger" aria-hidden="true" />
              ) : (
                <Circle className="h-3.5 w-3.5 text-vibe-faint" aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 flex-1 text-xs leading-snug text-vibe-text">
              {step.title}
            </span>
            <span className="shrink-0 text-[11px] text-vibe-faint">{step.meta}</span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="review-refresh"
          onClick={onRefresh}
          className="inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2.5 py-1 text-xs text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          {t('review.loopRefresh')}
        </button>
        {canManage && (
          <Link
            to={'/post/' + post.id + '/edit'}
            data-testid="review-edit-link"
            className="inline-flex items-center gap-1 rounded-md border border-vibe-accent/40 bg-vibe-accent/10 px-2.5 py-1 text-xs font-medium text-vibe-accent transition-colors hover:bg-vibe-accent/20"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            {t('review.loopEdit')}
          </Link>
        )}
      </div>
      <p className="mt-2.5 text-[11px] leading-relaxed text-vibe-muted">
        {t('review.loopDesc')}
      </p>
    </section>
  );
}

/**
 * The post detail page, aligned with the visual sample: a two-column reading
 * surface (post + code + comments on the left, AI review + re-review loop rail
 * on the right at xl) under the shared light shell. All data shown is the
 * server's: scores, severity, findings, evidence lines, counts and history are
 * read from the post/review records, and missing values stay neutral.
 */
export default function PostDetailPage() {
  const { t } = useTranslation(['post', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const addToast = useToastStore((s) => s.addToast);
  const reduceMotion = useReducedMotion();
  const { favorites, toggle: toggleFavorite } = useFavorites();

  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const likeInFlight = useRef(false);
  const [showHistory, setShowHistory] = useState(false);
  const [activeEvidence, setActiveEvidence] = useState<number | null>(null);

  const { data: post, isLoading, refetch: refetchPost } = useQuery({
    queryKey: ['post', id],
    queryFn: async () => {
      const res = await apiClient.get('/posts/' + id);
      return res.data.data;
    },
    enabled: !!id,
    staleTime: 1000 * 60,
    refetchInterval: (query) => {
      const data = query.state.data as PostPageVo | undefined;
      // Poll only while the reviewer is actually working. A text post defaults
      // to NOT_REVIEWED (0); the old predicate polled on anything that was not
      // REVIEWED (1) or FAILED (3), so an ordinary post polled every 5s forever
      // and the detail read's view_count increment ran with it. REVIEWED,
      // FAILED and NOT_REVIEWED all have nothing left to wait for.
      return data?.aiReviewed === AI_REVIEW.REVIEWING ? 5000 : false;
    },
  });

  const {
    data: commentsData,
    isError: commentsError,
    error: commentsErrorObj,
    refetch: refetchComments,
  } = useQuery({
    queryKey: ['comments', id],
    queryFn: async () => {
      const res = await apiClient.get('/comments/post/' + id);
      return res.data.data;
    },
    enabled: !!id,
    staleTime: 1000 * 30,
  });

  // The list arrives flat; fold it once so the renderer and the sentiment
  // filter can both work from roots. The filter keeps its own grouping and only
  // ever sees roots; replies ride along under the root that rendered them.
  const threads = useMemo(
    () => buildCommentThreads((commentsData ?? []) as Comment[]),
    [commentsData],
  );
  // The quote anchor needs to resolve a reply's `targetId` back to its author.
  const commentById = useMemo(() => {
    const map = new Map<string, Comment>();
    for (const comment of (commentsData ?? []) as Comment[]) {
      map.set(String(comment.id), comment);
    }
    return map;
  }, [commentsData]);

  const hasCodeBlock = /```[\s\S]*```/.test(post?.content || '');
  // A prompt post is reviewed by prompt-review-agent whether or not the prompt
  // embeds a code fence, so its type — not `hasCodeBlock` — is the render gate.
  // A text/code post keeps the original rule: its review is about the code.
  const reviewEligible = post?.postType === 'prompt' || hasCodeBlock;
  const { data: aiReviewDetail, isLoading: aiReviewLoading, isError: aiReviewError, refetch: refetchAiReview } = useQuery<AiReviewDetail | null>({
    queryKey: ['agent-logs', 'post', id, 'latest'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<AiReviewDetail | null>>(`/agent-logs/post/${id}/latest`);
      return res.data.data ?? null;
    },
    enabled: !!id && post?.aiReviewed === AI_REVIEW.REVIEWED && reviewEligible,
    staleTime: 1000 * 60 * 5,
    retry: false,
  });

  // The post cache updates quickly (polling) but the review cache holds for
  // 5 minutes — without this, a re-review would leave the terminal showing
  // the old score while the header already shows the new one.
  useEffect(() => {
    if (post?.aiReviewed === AI_REVIEW.REVIEWED && id) {
      queryClient.invalidateQueries({ queryKey: ['agent-logs', 'post', id, 'latest'] });
    }
  }, [post?.aiReviewed, id, queryClient]);

  // Seed like state from the server (likedByMe survives reloads; anonymous
  // viewers get null → false). Re-syncs when a refetch brings new values.
  const serverPostId = post?.id;
  const serverLikedByMe = post?.likedByMe;
  const serverLikeCount = post?.likeCount;
  useEffect(() => {
    if (serverPostId == null) return;
    setLiked(serverLikedByMe ?? false);
    setLikeCount(serverLikeCount ?? 0);
  }, [serverPostId, serverLikedByMe, serverLikeCount]);

  // Always fetched for a reviewed post: the voucher's call count is the number
  // of review-log rows this endpoint already serves, so the count and the history
  // panel cannot disagree. The panel below just reveals the same data.
  const { data: reviewHistory } = useQuery<AiReviewDetail[]>({
    queryKey: ['agent-logs', 'post', id, 'history'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<AiReviewDetail[]>>(`/agent-logs/post/${id}`);
      return res.data.data ?? [];
    },
    enabled: !!id && post?.aiReviewed === AI_REVIEW.REVIEWED,
  });

  // Evidence anchoring: map each review quote onto the fenced code blocks in the
  // current post body (block-relative lines, matching CodeBlock's 1-based count).
  const postContent = post?.content ?? '';
  const codeBlocks = useMemo(() => parseFencedCodeBlocks(postContent), [postContent]);
  const rawEvidence = aiReviewDetail?.evidence;
  const evidenceAnchors = useMemo(
    () => resolveEvidenceAnchors(postContent, rawEvidence),
    [postContent, rawEvidence],
  );
  const blockAnchorLines = useMemo(() => anchorsByBlock(evidenceAnchors), [evidenceAnchors]);
  const activeAnchor = activeEvidence != null ? evidenceAnchors[activeEvidence] ?? null : null;

  const commentMutation = useMutation({
    mutationFn: async (submission: CommentSubmission) => {
      // A normal comment sends only what it has; a reply adds the thread root
      // and the quoted comment. Never send `parentId: 0` on an ordinary post.
      const body: { postId?: string; content: string; parentId?: number; targetId?: number } = {
        postId: id,
        content: submission.content,
      };
      if (submission.parentId !== undefined && submission.targetId !== undefined) {
        body.parentId = submission.parentId;
        body.targetId = submission.targetId;
      }
      const res = await apiClient.post('/comments', body);
      // A held comment still arrives as 200 + CommentVo; its `status` is the
      // only sign that it is not public. An older build omits the field, which
      // falls through to the ordinary published path.
      return (res.data.data ?? {}) as { status?: number };
    },
    onSuccess: (created, submission) => {
      const isReply = submission.parentId !== undefined;
      setCommentText('');
      setReplyTarget(null);
      queryClient.invalidateQueries({ queryKey: ['comments', id] });
      if (created.status === COMMENT_STATUS.AUDIT_QUEUE) {
        // Accepted but not published: say so, and leave `commentCount` alone
        // because the server's count already excludes held comments.
        addToast(
          t(isReply ? 'post:comments.replyHeldForReview' : 'post:comments.form.heldForReview'),
          'info',
        );
        return;
      }
      addToast(t(isReply ? 'post:comments.replyPosted' : 'post:comments.form.posted'), 'success');
      if (post) {
        queryClient.setQueryData<PostPageVo>(['post', id], { ...post, commentCount: post.commentCount + 1 });
      }
    },
    onError: (error) => {
      // The textarea keeps its content — a failed post must not swallow the
      // user's words — and the toast carries the server's own sentence.
      addToast(serverErrorMessage(error, t('post:comments.form.postFailed')), 'error');
    },
  });

  const handleLike = async () => {
    // Without a token the backend answers 401 and the click would vanish
    // silently — route to login instead, like the comment/fork actions.
    if (!user) {
      addToast(t('common:toast.loginToLike'), 'error');
      navigate('/login');
      return;
    }
    // One toggle per click: the backend Lua script toggles for real on every
    // request, so a double-fire would add and remove in the same burst.
    if (likeInFlight.current) return;
    likeInFlight.current = true;
    const nextLiked = !liked;
    try {
      const res = await apiClient.post('/posts/' + id + '/like');
      // The server count (Redis SCARD after the toggle) is the single truth
      setLiked(nextLiked);
      setLikeCount(res.data.data?.currentLikes ?? likeCount + (nextLiked ? 1 : -1));
    } catch {
      // A swallowed failure read as "the like went through"; say otherwise.
      addToast(t('common:toast.likeFailed'), 'error');
    } finally {
      likeInFlight.current = false;
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    addToast(t('common:toast.linkCopied'), 'success');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCommentSubmit = () => {
    const content = commentText.trim();
    if (!content) return;
    if (!user) { window.location.href = '/login'; return; }
    if (replyTarget) {
      // `parentId` is the thread root (what the filter groups on), `targetId`
      // is the comment the author actually answered (the quote anchor).
      commentMutation.mutate({
        content,
        parentId: Number(replyTarget.rootId),
        targetId: Number(replyTarget.targetId),
      });
      return;
    }
    commentMutation.mutate({ content });
  };

  const startReply = (comment: Comment, rootId: string) => {
    setReplyTarget({ rootId, targetId: comment.id, authorName: comment.authorName });
  };

  const handleDeleteComment = async (comment: Comment) => {
    if (!window.confirm(t('post:comments.deleteConfirm'))) return;
    try {
      await apiClient.delete('/comments/' + comment.id);
      addToast(t('post:comments.deleted'), 'success');
      // Refresh the rows. The header reads the list length while rows remain,
      // and the post's own count once the list is empty, so decrement that too
      // (never below zero) to keep the fallback honest.
      queryClient.invalidateQueries({ queryKey: ['comments', id] });
      queryClient.setQueryData<PostPageVo>(['post', id], (previous) =>
        previous
          ? { ...previous, commentCount: Math.max(0, previous.commentCount - 1) }
          : previous,
      );
      if (replyTarget && (replyTarget.targetId === comment.id || replyTarget.rootId === comment.id)) {
        setReplyTarget(null);
      }
    } catch (error) {
      addToast(serverErrorMessage(error, t('post:comments.deleteFailed')), 'error');
    }
  };

  const canManage = !!user && (user.role === 'ADMIN' || user.id === post?.userId);

  const handleEvidenceSelect = (index: number) => {
    setActiveEvidence(index);
    const anchor = evidenceAnchors[index];
    if (!anchor) return;
    const el =
      typeof document !== 'undefined'
        ? document.getElementById(anchorElementId(anchor.blockIndex, anchor.startLine))
        : null;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }
  };

  const handleCodeLineClick = (blockIndex: number, lineNumber: number) => {
    const index = evidenceAnchors.findIndex(
      (anchor) =>
        anchor != null &&
        anchor.blockIndex === blockIndex &&
        lineNumber >= anchor.startLine &&
        lineNumber <= anchor.endLine,
    );
    if (index >= 0) setActiveEvidence(index);
  };

  const handleReviewRefresh = () => {
    void refetchPost();
    if (post?.aiReviewed === AI_REVIEW.REVIEWED) {
      void refetchAiReview();
      void queryClient.invalidateQueries({ queryKey: ['agent-logs', 'post', id, 'history'] });
    }
    addToast(t('post:review.loopRefreshed'), 'success');
  };

  const handleFavoriteToggle = () => {
    if (!post) return;
    const aiScorePillNow =
      post.aiReviewed === AI_REVIEW.REVIEWED && post.aiReviewScore > 0
        ? normalizeReviewScore(post.aiReviewScore)
        : null;
    const saved = toggleFavorite({
      id: String(post.id),
      title: post.title,
      authorName: post.authorName,
      categoryName: post.categoryName,
      score: aiScorePillNow,
      savedAt: new Date().toISOString(),
    });
    addToast(saved ? t('post:favorite.added') : t('post:favorite.removed'), 'success');
  };

  const handleDelete = async () => {
    if (!post) return;
    if (!window.confirm(t('post:deleteConfirm'))) return;
    try {
      await apiClient.delete('/posts/' + post.id);
      addToast(t('common:toast.postDeleted'), 'success');
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      navigate('/');
    } catch (err: any) {
      addToast(err.response?.data?.message || t('common:toast.deleteFailed'), 'error');
    }
  };

  // Prompt Playground state
  const variables = useMemo(() => readVariables(post?.promptMetadata), [post]);
  const promptRole = readRole(post?.promptMetadata);

  const [varValues, setVarValues] = useState<Record<string, string>>({});

  const varsKey = variables.join(',');
  useEffect(() => {
    setVarValues((prev) => {
      const next: Record<string, string> = {};
      varsKey.split(',').filter(Boolean).forEach((v) => { next[v] = prev[v] ?? ''; });
      return next;
    });
  }, [varsKey]);

  const renderedPrompt = useMemo(() => {
    let text = post?.content ?? '';
    const vars = varsKey.split(',').filter(Boolean);
    vars.forEach((v) => {
      text = text.replace(new RegExp('\\{\\{' + v + '\\}\\}', 'g'), varValues[v] || '{{' + v + '}}');
    });
    return text;
  }, [post?.content, varsKey, varValues]);

  const playgroundTokens = useMemo(() => estimateTokens(renderedPrompt), [renderedPrompt]);

  const [playgroundCopied, setPlaygroundCopied] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [playgroundOpen, setPlaygroundOpen] = useState(true);
  const [forking, setForking] = useState(false);
  const handleCopyRendered = async () => {
    await navigator.clipboard.writeText(renderedPrompt);
    setPlaygroundCopied(true);
    setTimeout(() => setPlaygroundCopied(false), 2000);
  };

  const handleFork = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    setForking(true);
    try {
      const res = await apiClient.post('/posts/' + id + '/fork');
      addToast(t('common:toast.templateForked'), 'success');
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      navigate('/post/' + res.data.data.postId);
    } catch {
      addToast(t('common:toast.forkFailed'), 'error');
    } finally {
      setForking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-[1280px] px-4 py-3">
        <div className="animate-pulse motion-reduce:animate-none space-y-4">
          <div className="h-6 w-3/4 rounded bg-vibe-surface" />
          <div className="h-4 w-1/2 rounded bg-vibe-surface" />
          <div className="h-64 rounded bg-vibe-surface" />
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h2 className="mb-2 text-lg font-semibold text-vibe-text">{t('post:notFoundTitle')}</h2>
        <p className="text-sm text-vibe-muted">{t('post:notFoundDesc')}</p>
      </div>
    );
  }

  const comments = commentsData ?? [];
  const totalComments = comments.length > 0 ? comments.length : post.commentCount;
  // 2 = REVIEWING; 3 = FAILED gets its own quiet terminal notice (backend retries)
  const aiPending = reviewEligible && post.aiReviewed === AI_REVIEW.REVIEWING;
  const aiScore = normalizeReviewScore(post.aiReviewScore ?? 0);
  const isFavorited = favorites.some((item) => item.id === String(post.id));
  const authorColor = avatarColor(String(post.id) + post.authorName);
  const tags = ((post.tags ?? []) as unknown[]).filter(
    (tag): tag is string => typeof tag === 'string' && tag.trim().length > 0,
  );
  const severityKey = (aiReviewDetail?.severity || post.reviewSeverity || '').toLowerCase();
  const severityKnown = ['low', 'medium', 'high', 'critical'].includes(severityKey);
  const severityLabel = severityKnown ? t('post:reviewSeverity.' + severityKey) : t('post:severityUnknown');
  const severityTone = SEVERITY_TONE[severityKey] ?? SEVERITY_TONE.unknown;

  const historyEntries = reviewHistory ?? [];
  const historySummary = historyEntries.length
    ? [...historyEntries]
        .reverse()
        .map((entry, index) => {
          const score = entry.score == null ? '--' : normalizeReviewScore(entry.score);
          return `v${index + 1} ${score}/100`;
        })
        .join(' → ')
    : '';

  // The AI credential chip follows the home-row vocabulary: score/100 for a
  // completed review, a neutral not-reviewed capsule otherwise.
  const aiChip =
    post.aiReviewed === AI_REVIEW.REVIEWED ? (
      <span
        data-testid="ai-credential"
        title={t('post:credential.scoreTitle', { score: aiScore })}
        className={
          'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] tabular-nums ' +
          aiScoreTone(aiScore)
        }
      >
        <span>{t('post:aiChipLabel')}</span>
        <span className="font-semibold">{aiScore}/100</span>
      </span>
    ) : post.aiReviewed === AI_REVIEW.REVIEWING ? (
      <span
        data-testid="ai-credential"
        className="inline-flex items-center gap-1 rounded-full border border-vibe-warning/40 bg-vibe-warning/10 px-2.5 py-1 text-[11px] text-vibe-warning"
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vibe-warning" />
        {t('post:aiChipLabel')} · {t('post:credential.reviewing')}
      </span>
    ) : post.aiReviewed === AI_REVIEW.FAILED ? (
      <span
        data-testid="ai-credential"
        className="inline-flex items-center gap-1 rounded-full border border-vibe-danger/40 bg-vibe-danger/10 px-2.5 py-1 text-[11px] text-vibe-danger"
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vibe-danger" />
        {t('post:aiChipLabel')} · {t('post:credential.failed')}
      </span>
    ) : (
      <span
        data-testid="ai-credential"
        className="inline-flex items-center gap-1 rounded-full border border-vibe-border bg-vibe-surface px-2.5 py-1 text-[11px] text-vibe-muted"
      >
        {t('post:aiChipLabel')} · {t('post:aiChipNotReviewed')}
      </span>
    );

  // One comment row, shared by roots and their replies. A reply is indented and,
  // when its `targetId` resolves to a loaded comment, names the author it
  // answers. The reply button is on every row; only the row's own author or an
  // admin gets a delete button, and never on an AI-authored row.
  const renderCommentRow = (comment: Comment, threadRootId: string, indented: boolean) => {
    const isAi = Number(comment.userId) === AI_USER_ID;
    const isAdmin = user?.role === 'ADMIN';
    const isAuthor = !!user && Number(comment.userId) === Number(user.id);
    const canDelete = isAdmin || (isAuthor && !isAi);
    const targetId = Number(comment.targetId ?? 0);
    const target = targetId > 0 ? commentById.get(String(targetId)) : undefined;
    const sentimentKey = comment.sentiment != null ? SENTIMENT_CHIP_KEY[comment.sentiment] : undefined;
    return (
      <div
        key={comment.id}
        className={
          'rounded-lg border border-vibe-border bg-vibe-card p-3'
          + (indented ? ' ml-8 border-l-2 border-l-vibe-border sm:ml-10' : '')
        }
      >
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            style={{ backgroundColor: avatarColor(comment.authorName + comment.id) }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
          >
            {(comment.authorName || '?').trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-vibe-text">{comment.authorName}</span>
              {sentimentKey && (
                <span className="rounded-full border border-vibe-border bg-vibe-surface px-1.5 py-0.5 text-[10px] text-vibe-muted">
                  {t('post:sentiment.' + sentimentKey)}
                </span>
              )}
              {isAi && <span className="rounded border border-vibe-accent/40 bg-vibe-accent/10 px-1 text-[10px] text-vibe-accent">{t('post:comments.aiBadge')}</span>}
              <span className="text-[11px] tabular-nums text-vibe-faint">{timeAgo(comment.createTime)}</span>
              {target && (
                <span className="rounded border border-vibe-border px-1.5 py-0.5 text-[10px] text-vibe-muted">
                  {t('post:comments.replyingTo', { name: target.authorName })}
                </span>
              )}
            </div>
            <CommentBody content={comment.content} />
            <div className="mt-1.5 flex items-center gap-3 text-[11px]">
              <button
                type="button"
                onClick={() => startReply(comment, threadRootId)}
                className="text-vibe-muted transition-colors hover:text-vibe-accent"
              >
                {t('post:comments.reply')}
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => void handleDeleteComment(comment)}
                  className="text-vibe-muted transition-colors hover:text-vibe-danger"
                >
                  {t('post:comments.delete')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const promptActions: ReactNode = post.postType === 'prompt' ? (
    <>
      <button
        type="button"
        onClick={handleFork}
        disabled={forking}
        className="inline-flex items-center gap-1.5 rounded-md bg-vibe-accent px-3 py-1.5 text-xs font-medium text-vibe-on-accent transition-colors hover:bg-vibe-accent/90 disabled:opacity-50"
        title={t('post:actions.forkTitle')}
      >
        <GitFork className="h-3.5 w-3.5" />
        {forking ? t('post:actions.forking') : t('post:actions.fork')}
      </button>
      <button
        type="button"
        onClick={() => setShowVersions(true)}
        className="inline-flex items-center gap-1.5 rounded-md border border-vibe-border bg-vibe-card px-3 py-1.5 text-xs text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
        title={t('post:actions.history')}
      >
        <History className="h-3.5 w-3.5" />
        {t('post:actions.history')}
      </button>
    </>
  ) : null;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-3">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* LEFT, TOP — header, body, code, prompt surfaces */}
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          {/* HEADER ROW — wraps so the action buttons drop below the title on
              narrow screens instead of squeezing it to one word per line */}
          <header className="mb-4">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                style={{ backgroundColor: authorColor }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
              >
                {(post.authorName || '?').trim().charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold leading-snug text-vibe-text">{post.title}</h1>
                {/* Identity line: who wrote it, where, when. Mono, one row, no pills. */}
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-vibe-faint">
                  <span className="text-vibe-muted">{post.authorName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{post.categoryName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{timeAgo(post.createTime)}</span>
                  {post.postType === 'prompt' && post.versionCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">v{post.versionCount}</span>
                    </>
                  )}
                  <span className="ml-auto flex items-center gap-2.5 tabular-nums">
                    <span
                      className="flex items-center gap-1"
                      aria-label={t('post:stats.views', { count: post.viewCount })}
                      title={t('post:counts.views')}
                    >
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      <span aria-hidden="true">{post.viewCount}</span>
                    </span>
                    <span
                      className="flex items-center gap-1"
                      aria-label={t('post:stats.comments', { count: totalComments })}
                      title={t('post:counts.comments')}
                    >
                      <MessageCircle className="h-3 w-3" aria-hidden="true" />
                      <span aria-hidden="true">{totalComments}</span>
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Chips (score, severity, tags) and the inline actions share one row. */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {post.status === POST_STATUS.PENDING_REVIEW && (
                  <span className="rounded-full border border-vibe-warning/40 bg-vibe-warning/10 px-2 py-0.5 text-[11px] text-vibe-warning">
                    {postStatusLabel(post.status)}
                  </span>
                )}
                {aiChip}
                <span
                  data-testid="severity-chip"
                  className={
                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] ' +
                    severityTone
                  }
                >
                  <span>{t('post:severityPrefix')}</span>
                  <span className="font-medium">{severityLabel}</span>
                </span>
                {tags.map((tag) => (
                  <Link
                    key={tag}
                    to={'/search?keyword=' + encodeURIComponent(tag)}
                    className="rounded-full border border-vibe-accent/20 bg-vibe-accent/5 px-2 py-1 text-[11px] text-vibe-accent transition-colors hover:bg-vibe-accent/10"
                  >
                    #{tag}
                  </Link>
                ))}
                {post.postType === 'prompt' && (
                  <span className="rounded-full border border-vibe-border bg-vibe-card px-2 py-0.5 text-[11px] text-vibe-muted">{t('post:template')}</span>
                )}
                {promptRole && (
                  <span className="max-w-[220px] truncate rounded-full border border-vibe-border bg-vibe-card px-2 py-0.5 font-mono text-[11px] text-vibe-muted" title={promptRole}>
                    {promptRole}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleLike}
                  aria-label={t('post:counts.likesValue', { count: likeCount })}
                  className={
                    'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition-colors ' +
                    (liked
                      ? 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger'
                      : 'border-vibe-border bg-vibe-card text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent')
                  }
                >
                  <Heart className={'h-3.5 w-3.5 ' + (liked ? 'fill-vibe-danger' : '')} aria-hidden="true" />
                  <span className="tabular-nums" aria-hidden="true">{likeCount}</span>
                  <span aria-hidden="true">{t('post:actions.like')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2.5 py-1 text-xs text-vibe-muted transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-vibe-success" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  {copiedLink ? t('post:actions.copied') : t('post:actions.share')}
                </button>
                <button
                  type="button"
                  data-testid="post-favorite-toggle"
                  onClick={handleFavoriteToggle}
                  aria-pressed={isFavorited}
                  title={
                    (isFavorited ? t('post:favorite.remove') : t('post:favorite.add')) +
                    ' · ' +
                    t('post:favorite.localHint')
                  }
                  className={
                    'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ' +
                    (isFavorited
                      ? 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning'
                      : 'border-vibe-border bg-vibe-card text-vibe-muted hover:border-vibe-accent/40 hover:text-vibe-accent')
                  }
                >
                  <Star
                    className="h-3.5 w-3.5"
                    fill={isFavorited ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                  {isFavorited ? t('post:rowFavorite.saved') : t('post:rowFavorite.add')}
                </button>
              </div>
            </div>

            {post.forkedFromId && (
              <Link
                to={'/post/' + post.forkedFromId}
                className="mt-1.5 inline-flex items-center gap-1 text-xs text-vibe-muted transition-colors hover:text-vibe-accent"
              >
                <GitFork className="h-3 w-3" />
                {t('post:forkedFrom', { id: post.forkedFromId })}
              </Link>
            )}
          </header>

          {/* POST CONTENT — markdown with the code-block header and copy control */}
          <div className="prose prose-sm mb-4 max-w-none text-vibe-text dark:prose-invert prose-headings:text-vibe-text prose-a:text-vibe-accent prose-code:text-vibe-accent prose-code:bg-vibe-surface prose-code:px-1 prose-code:py-0.5 prose-code:text-xs prose-pre:bg-transparent prose-pre:p-0">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                code({ className, children, ...props }) {
                  const match = /language-(\w+)/.exec(className || '');
                  const codeStr = String(children).replace(/\n$/, '');
                  if (match) {
                    const normalizedCode = codeStr.replace(/\n+$/, '');
                    const block =
                      codeBlocks.find(
                        (candidate) =>
                          candidate.language === match[1].toLowerCase() &&
                          candidate.code.replace(/\n+$/, '') === normalizedCode,
                      ) ??
                      codeBlocks.find((candidate) => candidate.code.replace(/\n+$/, '') === normalizedCode);
                    const anchoredLines = block ? blockAnchorLines.get(block.index) ?? [] : [];
                    const activeLine =
                      block && activeAnchor?.blockIndex === block.index
                        ? activeAnchor.startLine
                        : null;
                    return (
                      <div className="my-4 overflow-hidden rounded-lg border border-vibe-border bg-vibe-card not-prose">
                        <div className="flex items-center justify-between gap-2 border-b border-vibe-border bg-vibe-surface px-3 py-1.5">
                          <span className="font-mono text-[11px] text-vibe-muted">{match[1]}</span>
                          <div className="flex items-center gap-2">
                            {anchoredLines.length > 0 && (
                              <span
                                data-testid="code-anchor-badge"
                                className="inline-flex items-center gap-1 rounded bg-vibe-warning/10 px-1.5 py-0.5 font-mono text-[10px] text-vibe-warning"
                              >
                                <Anchor className="h-3 w-3" aria-hidden="true" />
                                {t('post:review.anchorBadge')} · {formatLineRanges(anchoredLines)}
                              </span>
                            )}
                            <CopyButton code={codeStr} />
                          </div>
                        </div>
                        <CodeBlock
                          language={match[1]}
                          code={codeStr}
                          showLineNumbers
                          anchorLines={anchoredLines}
                          activeAnchorLine={activeLine}
                          anchorIdPrefix={block ? `code-anchor-${block.index}` : undefined}
                          onAnchorClick={
                            block ? (line) => handleCodeLineClick(block.index, line) : undefined
                          }
                        />
                      </div>
                    );
                  }
                  return <code className={className} {...props}>{children}</code>;
                },
              }}
            >
              {post.content}
            </ReactMarkdown>
          </div>

          {/* SECONDARY ACTIONS — prompt fork/history and owner edit/delete */}
          {(promptActions || canManage) && (
            <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-vibe-border pb-4">
              {promptActions}
              {canManage && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/post/' + post.id + '/edit')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-vibe-border bg-vibe-card px-3 py-1.5 text-xs text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t('post:actions.edit')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="inline-flex items-center gap-1.5 rounded-md border border-vibe-danger/40 bg-vibe-danger/10 px-3 py-1.5 text-xs text-vibe-danger transition-colors hover:bg-vibe-danger/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('post:actions.delete')}
                  </button>
                </>
              )}
            </div>
          )}

          {/* PROMPT PLAYGROUND */}
          {post.postType === 'prompt' && variables.length > 0 && (
            <div className="mb-6">
              <div className="overflow-hidden rounded-lg border border-vibe-border bg-vibe-surface">
                <button
                  type="button"
                  onClick={() => setPlaygroundOpen((v) => !v)}
                  className="flex w-full items-center gap-2 border-b border-vibe-border bg-vibe-card/50 px-4 py-2.5 text-left transition-colors hover:bg-vibe-card"
                  aria-expanded={playgroundOpen}
                >
                  <span className="text-xs font-medium text-vibe-faint">
                    {t('post:playground.sectionTitle')}
                  </span>
                  <span className="text-xs tabular-nums text-vibe-muted">{t('post:playground.tokens', { n: playgroundTokens })}</span>
                  <span className="ml-auto text-vibe-accent">
                    {playgroundOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </span>
                </button>
                {playgroundOpen && (
                  <div className="space-y-4 p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {variables.map((v) => (
                        <div key={v} className="space-y-1.5">
                          <label className="text-xs text-vibe-muted">{v}</label>
                          <input
                            value={varValues[v] ?? ''}
                            onChange={(e) => setVarValues((prev) => ({ ...prev, [v]: e.target.value }))}
                            placeholder={t('post:playground.inputPlaceholder', { name: v })}
                            className="w-full rounded-md border border-vibe-border bg-vibe-bg px-3 py-2 text-sm text-vibe-text placeholder-vibe-faint transition-colors focus:border-vibe-accent/50 focus:outline-none focus:ring-1 focus:ring-vibe-accent/50"
                          />
                        </div>
                      ))}
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs text-vibe-muted">{t('post:playground.livePreview')}</span>
                        <span className="text-xs tabular-nums text-vibe-faint">{t('post:playground.tokens', { n: playgroundTokens })}</span>
                      </div>
                      <pre className="w-full max-h-48 overflow-y-auto rounded-md border border-vibe-border bg-vibe-bg p-3 font-mono text-xs leading-relaxed text-vibe-text whitespace-pre-wrap">
                        {renderedPrompt || <span className="text-vibe-faint">{t('post:playground.previewPlaceholder')}</span>}
                      </pre>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleCopyRendered}
                        className="inline-flex items-center gap-1.5 rounded-md bg-vibe-accent px-4 py-2 text-xs font-medium text-vibe-on-accent transition-colors hover:bg-vibe-accent/90"
                      >
                        {playgroundCopied ? <><Check className="h-3.5 w-3.5" /> {t('post:playground.copied')}</> : <><Copy className="h-3.5 w-3.5" /> {t('post:playground.copyPrompt')}</>}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WORKED EXAMPLE — sibling of the playground, filled from the two
              optional keys inside the stored promptMetadata. Renders nothing when
              the post is not a prompt or has no example. */}
          <PromptWorkedExample
            postType={post.postType}
            promptMetadata={post.promptMetadata}
            prompt={renderedPrompt}
          />
        </div>

        {/* RIGHT RAIL — AI review card + re-review loop card */}
        <aside
          data-testid="post-review-rail"
          className="order-2 min-w-0 space-y-3 self-start xl:sticky xl:top-16 xl:col-start-2 xl:row-span-2 xl:row-start-1"
        >
          <section data-testid="review-section">
            {aiPending && (
              <div data-testid="review-pending-box">
                <div role="status" aria-live="polite" className="rounded-lg border border-vibe-border bg-vibe-card p-4 text-sm">
                  <div className="flex items-center gap-2 font-medium text-vibe-accent">
                    <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                    {t('post:aiPendingBox.title')}
                  </div>
                  {/* The strip cycles to show that something is happening, so it is hidden from
                      assistive technology on purpose: a live region that re-announces four step
                      labels every 1.4s is worse than the line it would talk over. The steps are
                      read for real once the review lands and the panel replays them. */}
                  <div aria-hidden="true" className="mt-2.5">
                    <ReviewStepStrip mode="running" />
                  </div>
                  <p className="mt-2 text-xs text-vibe-muted">{t('post:aiPendingBox.pollNote')}</p>
                </div>
              </div>
            )}
            {reviewEligible && post.aiReviewed === AI_REVIEW.REVIEWED && (
              <div data-testid="review-reviewed">
                {aiReviewLoading ? (
                  <AiReviewTerminal state="loading" defaultExpanded />
                ) : aiReviewError ? (
                  <AiReviewTerminal state="error" onRetry={() => refetchAiReview()} />
                ) : aiReviewDetail ? (
                  <AiReviewTerminal
                    state="data"
                    detail={aiReviewDetail}
                    reviewCount={reviewHistory?.length}
                    evidenceAnchors={evidenceAnchors}
                    activeEvidenceIndex={activeEvidence}
                    onEvidenceSelect={handleEvidenceSelect}
                    defaultExpanded
                    compact
                  >
                    <div data-testid="review-history" className="border-t border-vibe-border px-4 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowHistory((v) => !v)}
                          aria-expanded={showHistory}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-text transition-colors hover:text-vibe-accent"
                        >
                          <History className="h-3.5 w-3.5" />
                          {showHistory ? t('post:review.history.hide') : t('post:review.history.show')}
                        </button>
                        {historySummary && (
                          <span
                            data-testid="review-history-summary"
                            className="font-mono text-[11px] tabular-nums text-vibe-muted"
                          >
                            {historySummary}
                          </span>
                        )}
                      </div>
                      {showHistory && (
                        <div className="mt-2 rounded-md border border-vibe-border bg-vibe-surface text-xs">
                          <div className="border-b border-vibe-border px-3 py-2 text-vibe-muted">
                            {t('post:review.history.title')}
                          </div>
                          {(reviewHistory ?? []).length === 0 ? (
                            <p className="p-3 text-vibe-muted">{t('post:review.history.empty')}</p>
                          ) : (
                            <ul>
                              {(reviewHistory ?? []).map((entry, i) => (
                                <li key={i} className="flex flex-wrap items-center gap-2 border-b border-vibe-border px-3 py-2 last:border-0">
                                  <span className="tabular-nums text-vibe-muted">
                                    {t('post:review.round', { n: (reviewHistory ?? []).length - i })}
                                  </span>
                                  <span className="tabular-nums text-vibe-muted">{entry.reviewedAt ? timeAgo(entry.reviewedAt) : '--'}</span>
                                  <span className="tabular-nums text-vibe-accent">{entry.score == null ? '--' : normalizeReviewScore(entry.score)}/100</span>
                                  <span className="uppercase text-vibe-muted">{entry.severity || 'unknown'}</span>
                                  <span className={entry.isApproved ? 'text-vibe-success' : 'text-vibe-warning'}>
                                    {entry.isApproved ? t('post:review.history.approved') : t('post:review.history.needsReview')}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  </AiReviewTerminal>
                ) : (
                  <AiReviewTerminal state="unavailable" />
                )}
              </div>
            )}
            {reviewEligible && post.aiReviewed === AI_REVIEW.FAILED && (
              <div data-testid="review-failed">
                <AiReviewTerminal state="failed" />
              </div>
            )}
            {reviewEligible && post.aiReviewed === AI_REVIEW.NOT_REVIEWED && (
              <AiReviewTerminal state="not-reviewed" />
            )}
            {!reviewEligible && <AiReviewTerminal state="not-applicable" />}
          </section>

          {reviewEligible && (
            <ReviewLoopCard
              post={post}
              review={aiReviewDetail}
              canManage={canManage}
              onRefresh={handleReviewRefresh}
            />
          )}
        </aside>

        {/* LEFT, BOTTOM — comments and related posts */}
        <div className="order-3 min-w-0 xl:col-start-1 xl:row-start-2">
          {/* COMMENTS SECTION */}
          <section className="border-t border-vibe-border pb-8 pt-5">
            {commentsError ? (
              // A failed read is not an empty thread: only a successful, empty
              // response may render the no-comments copy below.
              <QueryError
                message={t('post:comments.loadFailed')}
                error={commentsErrorObj}
                onRetry={() => { void refetchComments(); }}
              />
            ) : comments.length > 0 ? (
              // Only roots go to the filter, so its counts are root counts and a
              // selected group still shows each root with its replies beneath it.
              <CommentSentimentFilter
                comments={threads.roots}
                heading={
                  <h2 className="text-sm font-semibold text-vibe-text">
                    {t('post:comments.heading', { n: totalComments })}
                  </h2>
                }
                renderComment={(root: Comment) => (
                  <div key={root.id} className="space-y-2.5">
                    {renderCommentRow(root, root.id, false)}
                    {threads.repliesOf(root.id).map((reply) =>
                      renderCommentRow(reply, root.id, true),
                    )}
                  </div>
                )}
              />
            ) : (
              <EmptyState
                preset="noComments"
                className="py-8"
                title={t('common:empty.noComments.title')}
                desc={t('common:empty.noComments.desc')}
              />
            )}

            {/* Comment Form */}
            <div className="mt-4 overflow-hidden rounded-lg border border-vibe-border bg-vibe-card">
              {replyTarget && (
                <div className="flex items-center justify-between gap-2 border-b border-vibe-border bg-vibe-accent/5 px-3 py-2 text-xs">
                  <span className="text-vibe-accent">
                    {t('post:comments.replyingTo', { name: replyTarget.authorName })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    className="text-vibe-muted underline underline-offset-2 transition-colors hover:text-vibe-text"
                  >
                    {t('post:comments.cancelReply')}
                  </button>
                </div>
              )}
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={t('post:comments.form.placeholder')}
                rows={2}
                className="w-full resize-none bg-vibe-card px-3.5 py-3 text-sm leading-relaxed text-vibe-text placeholder-vibe-faint focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2 border-t border-vibe-border bg-vibe-card px-3 py-2">
                <span className="text-[11px] text-vibe-faint">
                  {t('post:comments.form.hint')}
                </span>
                <button
                  type="button"
                  onClick={handleCommentSubmit}
                  disabled={!commentText.trim() || commentMutation.isPending}
                  className="rounded-md bg-vibe-accent px-4 py-1.5 text-xs font-medium text-vibe-on-accent transition-colors hover:bg-vibe-accent/90 disabled:cursor-not-allowed disabled:opacity-40 dark:disabled:opacity-60"
                >
                  {commentMutation.isPending ? t('post:comments.form.posting') : t('post:comments.form.post')}
                </button>
              </div>
            </div>
          </section>

          <RelatedPosts postId={String(post.id)} categoryName={post.categoryName} />
        </div>
      </div>

      <PromptVersionPanel
        postId={post.id}
        open={showVersions}
        onClose={() => setShowVersions(false)}
        canRestore={!!user && (user.role === 'ADMIN' || user.id === post.userId)}
      />
    </div>
  );
}
