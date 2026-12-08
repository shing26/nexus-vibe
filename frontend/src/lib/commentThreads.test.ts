import { describe, expect, it } from 'vitest';
import { buildCommentThreads } from './commentThreads';
import type { Comment } from '../types/post';

/**
 * The fold that turns the server's flat comment list into threads. Each test
 * pins one property the page depends on: roots and their replies are layered
 * and ordered, an orphan survives as a root, an empty list is not a failure,
 * and a reply to a reply lands under the same root.
 */

function comment(
  id: string,
  parentId?: number,
  targetId?: number,
): Comment {
  return {
    id,
    postId: '42',
    authorName: 'author-' + id,
    content: 'comment ' + id,
    userId: '7',
    createTime: '2026-12-01T00:00:00',
    parentId,
    targetId,
  };
}

describe('buildCommentThreads', () => {
  it('layers roots and replies and orders replies by ascending id', () => {
    const rootOne = comment('1');
    const rootTwo = comment('10');
    const later = comment('5', 1, 1);
    const earlier = comment('2', 1, 1);
    const childOfTwo = comment('11', 10, 10);

    const threads = buildCommentThreads([rootOne, rootTwo, later, earlier, childOfTwo]);

    expect(threads.roots.map((row) => row.id)).toEqual(['1', '10']);
    expect(threads.repliesOf('1').map((row) => row.id)).toEqual(['2', '5']);
    expect(threads.repliesOf('10').map((row) => row.id)).toEqual(['11']);
    expect(threads.repliesOf(1).map((row) => row.id)).toEqual(['2', '5']);
  });

  it('keeps an orphan visible as a root without promoting a real reply', () => {
    const root = comment('1');
    const reply = comment('2', 1, 1);
    const orphan = comment('7', 99, 99);

    const threads = buildCommentThreads([root, reply, orphan]);

    expect(threads.roots.map((row) => row.id)).toEqual(['1', '7']);
    expect(threads.repliesOf('1').map((row) => row.id)).toEqual(['2']);
    expect(threads.repliesOf('99')).toEqual([]);
  });

  it('returns an empty shape for an empty list', () => {
    const threads = buildCommentThreads([]);

    expect(threads.roots).toEqual([]);
    expect(threads.repliesOf('1')).toEqual([]);
  });

  it('folds a reply to a reply into the same root', () => {
    const root = comment('1');
    const firstReply = comment('2', 1, 1);
    // A reply answering reply #2 still records the thread root in parentId.
    const secondReply = comment('3', 1, 2);

    const threads = buildCommentThreads([root, firstReply, secondReply]);

    expect(threads.roots.map((row) => row.id)).toEqual(['1']);
    expect(threads.repliesOf('1').map((row) => row.id)).toEqual(['2', '3']);
  });

  it('follows a direct-parent chain to the thread root', () => {
    const root = comment('1');
    const firstReply = comment('2', 1, 1);
    // Some payloads name the immediate parent instead of the root; the walk
    // still resolves both rows to root #1.
    const secondReply = comment('3', 2, 2);

    const threads = buildCommentThreads([root, firstReply, secondReply]);

    expect(threads.roots.map((row) => row.id)).toEqual(['1']);
    expect(threads.repliesOf('1').map((row) => row.id)).toEqual(['2', '3']);
  });
});
