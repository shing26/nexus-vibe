import { AI_REVIEW, POST_STATUS } from './postStatus';

/**
 * Where a post sits on the real lifecycle, derived only from the two numeric
 * columns the API already serves: `status` (PostStatus) and `aiReviewed`
 * (AiReviewStatus).
 *
 * <p>The load-bearing rule is the split between the two: `status` is decided at
 * publish time by the safety gate, and `aiReviewed` is written afterwards by the
 * asynchronous review. An ACTIVE post with a FAILED review is therefore a
 * *published* post whose review failed — never a pending or unpublished one.
 * Keeping that split here means no page can accidentally invert it.</p>
 */

export interface PostFlowInput {
  status: number;
  aiReviewed: number;
}

export type PostPublishState = 'published' | 'held' | 'rejected' | 'unknown';

export type PostFlowStage =
  | 'held'
  | 'rejected'
  | 'publishedReviewNotRecorded'
  | 'publishedReviewing'
  | 'publishedReviewed'
  | 'publishedReviewFailed'
  | 'publishedReviewUnknown'
  | 'unknown';

/** Publication is a function of `status` alone; the review fields cannot change it. */
export function postPublishState(post: PostFlowInput): PostPublishState {
  if (post.status === POST_STATUS.ACTIVE) return 'published';
  if (post.status === POST_STATUS.PENDING_REVIEW) return 'held';
  if (post.status === POST_STATUS.REJECTED) return 'rejected';
  return 'unknown';
}

/**
 * The stage label for a row. `publishedReviewFailed` still starts with
 * "published" in every locale: a failed review is an annotation on a live post,
 * not a state of the post itself.
 */
export function postFlowStage(post: PostFlowInput): PostFlowStage {
  const publishState = postPublishState(post);

  if (publishState === 'held') return 'held';
  if (publishState === 'rejected') return 'rejected';
  if (publishState !== 'published') return 'unknown';

  if (post.aiReviewed === AI_REVIEW.NOT_REVIEWED) return 'publishedReviewNotRecorded';
  if (post.aiReviewed === AI_REVIEW.REVIEWING) return 'publishedReviewing';
  if (post.aiReviewed === AI_REVIEW.REVIEWED) return 'publishedReviewed';
  if (post.aiReviewed === AI_REVIEW.FAILED) return 'publishedReviewFailed';
  return 'publishedReviewUnknown';
}
