import { describe, expect, it } from 'vitest';
import { postFlowStage, postPublishState } from './postFlow';

/**
 * The split that the flow page depends on: `status` decides publication and
 * `aiReviewed` only annotates a post that is already published. ACTIVE + FAILED
 * is a published post with a failed review, never a held one.
 */
describe('post flow derivation', () => {
  it('keeps an ACTIVE post published when its review failed', () => {
    const post = { status: 1, aiReviewed: 3 };
    expect(postPublishState(post)).toBe('published');
    expect(postFlowStage(post)).toBe('publishedReviewFailed');
  });

  it('places a held post at the safety gate regardless of review code', () => {
    expect(postPublishState({ status: 2, aiReviewed: 0 })).toBe('held');
    expect(postFlowStage({ status: 2, aiReviewed: 0 })).toBe('held');
  });

  it('places a rejected post at the human decision', () => {
    expect(postPublishState({ status: 3, aiReviewed: 0 })).toBe('rejected');
    expect(postFlowStage({ status: 3, aiReviewed: 0 })).toBe('rejected');
  });

  it('distinguishes the four review states of a published post', () => {
    expect(postFlowStage({ status: 1, aiReviewed: 0 })).toBe('publishedReviewNotRecorded');
    expect(postFlowStage({ status: 1, aiReviewed: 2 })).toBe('publishedReviewing');
    expect(postFlowStage({ status: 1, aiReviewed: 1 })).toBe('publishedReviewed');
    expect(postFlowStage({ status: 1, aiReviewed: 3 })).toBe('publishedReviewFailed');
  });

  it('never guesses when an unknown code arrives', () => {
    expect(postPublishState({ status: 99, aiReviewed: 0 })).toBe('unknown');
    expect(postFlowStage({ status: 1, aiReviewed: 99 })).toBe('publishedReviewUnknown');
  });
});
