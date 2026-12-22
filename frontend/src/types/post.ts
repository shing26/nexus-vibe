 export interface PostPageVo {
   id: string;
   title: string;
   content: string;
   summary: string;
   authorName: string;
   authorAvatar?: string | null;
   categoryName: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  status: number;
   userId?: string;
   createTime: string;
   aiReviewed: number;
   aiReviewScore: number;
   /** 0 = normal, 1 = pinned; the list is ordered pinned-first by the server. */
   isPinned?: number | null;
  /**
   * Severity verdict from the latest code-review-agent row (`critical`,
   * `high`, `low`); null/absent when the review has not completed or the
   * list path did not batch-load it. Rendered only for reviewed rows.
   */
  reviewSeverity?: string | null;
  /** Tag names attached to the post; the detail endpoint returns them when present. */
  tags?: string[] | null;
   postType?: string;
   promptMetadata?: string;
   forkedFromId?: string;
   versionCount?: number;
   /** Whether the logged-in viewer has liked this post; null/absent when anonymous */
   likedByMe?: boolean | null;
   /**
    * Why the author's own rejected post was held. The admin's stored reason wins;
    * when none was stored, it falls back to the safety classification (`Prompt
    * injection`, `Harmful content`, `Spam`, `Safe`) or `Content policy check`.
    * Only the owner's view of a `status === 3` row fills it; null everywhere else.
    */
   rejectionReason?: string | null;
 }

 export interface PromptVersion {
   id: string;
   postId: string;
   version: number;
   branch: string;
   title: string;
   content: string;
   promptMetadata?: string;
   changeNote?: string;
   createdBy: string;
   authorName: string;
   createTime: string;
 }

 export interface Channel {
   id: number;
   slug: string;
   name: string;
   description: string;
   icon?: string;
 }

 export interface Comment {
   id: string;
   postId: string;
   authorName: string;
   content: string;
   userId: string;
   createTime: string;
   /**
    * Stored keyword-heuristic label: 0 unclassified/other, 1 question,
    * 2 complaint, 3 praise. Absent on responses from a build that predates the
    * column; treat that the same as 0.
    */
   sentiment?: number;
   /**
    * The id of the thread root this comment replies to; `0` or absent for a
    * root comment. Thread roots are folded client-side in
    * `lib/commentThreads.ts`.
    */
   parentId?: number;
   /**
    * The id of the specific comment this reply answers (the quote anchor);
    * `0` or absent when the row is not a reply.
    */
   targetId?: number;
 }

 export interface PageResponse<T> {
   list: T[];
   total: string;
   page: number;
   size: number;
   pages: number;
 }

 export interface AiLog {
   id: string;
   postId: string;
   postTitle: string;
   reviewer: string;
   severity: string | null;
   isApproved: number;
   status?: 'completed' | 'unavailable';
   createdAt: string;
 }

export interface ChannelStats {
  id: number;
  slug: string;
  /** long on the server, so JacksonConfig sends it as a string */
  postCount: string;
}

/**
 * /agent-logs/stats hands out a Map of long counters, and every Long leaves the
 * server as a string. These were typed as numbers for three rounds and only
 * ever worked because String.prototype.toLocaleString exists.
 */
export interface AiLogStats {
  totalReviews: string;
  approved: string;
  flagged: string;
  critical: string;
  high: string;
  medium: string;
  low: string;
  unknown: string;
}

 export interface AiReviewEvidence {
   quote: string;
   startLine: number | null;
   endLine: number | null;
 }

 export interface AiReviewDetail {
   postId: string;
   reviewer: string;
   score: number | null;
   severity: string;
   isApproved: boolean | number;
   codeQuality: string | string[];
   securityConcerns: string | string[];
   optimizationSuggestions: string | string[];
   reviewedAt: string;
   /** Wall-clock duration recorded into result_json by AiReviewService; absent on older rows. */
   durationMs?: number | null;
   /** Model that produced a service-mode review; absent on older or local-reviewer rows. */
   model?: string | null;
   /** Prompt-template version from PromptFactory; absent when the row has no provenance. */
   promptVersion?: string | null;
   /** 1, or 2 when the service repaired its first answer; absent on older rows. */
   attempts?: number | null;
   /** Verbatim quotes accepted from the model, with their source lines. */
   evidence?: AiReviewEvidence[] | null;
   /** Quotes the service rejected as not verbatim; absent on older rows. */
   evidenceRejected?: number | null;
   /** Verbatim model output recorded for the accepted verdict; absent on older rows. */
   rawOutput?: string | null;
   /** Repair trail recorded when the first model response needed repair. */
   repair?: AiReviewRepair | null;
 }

export interface AiReviewRepair {
  attempted?: boolean | null;
  attempts?: number | null;
  firstAttempt?: string | null;
  error?: string | null;
  resolution?: string | null;
}

 export interface ProfileStats {
   posts: number;
   comments: number;
   likesReceived: number;
   avgAiScore: number | null;
   forks: number;
   versions: number;
 }

 export interface ActivityItem {
   id: string | number;
   type: string;
   postId: string | number;
   title: string;
   createdAt: string;
 }

 export interface UserProfileSummary {
   id: string | number;
   username: string;
   nickname?: string;
   avatar?: string;
   bio?: string;
   createTime?: string;
   stats: ProfileStats;
   recentActivity: ActivityItem[];
 }
