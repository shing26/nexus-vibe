import type { Comment } from '../types/post';

/**
 * Folds the flat comment list the API serves into the thread shape the page
 * renders: a root comment followed by the replies that answer it.
 *
 * <p>The server stores `parentId` as the id of the thread root (0 for a root)
 * and `targetId` as the comment being quoted. It never groups the rows itself,
 * so the page needs one deterministic fold to draw replies under their root.</p>
 *
 * <p>Two properties are load-bearing. A reply whose root is gone (deleted, or
 * not in the page of rows that was loaded) must still be visible — it is
 * rendered as a root of its own rather than silently dropped. And walks are
 * guarded against cycles, so a malformed `parentId` loop cannot hang the page.</p>
 */

export interface CommentThreads {
  /** Root comments plus any orphan that had to be promoted to a root. */
  roots: Comment[];
  /** The replies to `rootId`, ascending by id; empty for a root with none. */
  repliesOf: (rootId: string | number) => Comment[];
}

/**
 * Normalizes an id to a map key. `Comment.id` is a string and `parentId` is a
 * number, so a strict `===` between them never matches; both run through here.
 */
function idKey(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const numeric = Number(value);
  return Number.isFinite(numeric) ? String(numeric) : String(value);
}

/** A root is a comment with no `parentId`, or `parentId: 0`. */
function isRootComment(comment: Comment): boolean {
  const parent = Number(comment.parentId ?? 0);
  return !Number.isFinite(parent) || parent === 0;
}

/** Ascending numeric id when both parse as numbers, lexical otherwise. */
function compareByIdAsc(a: Comment, b: Comment): number {
  const left = Number(a.id);
  const right = Number(b.id);
  if (Number.isFinite(left) && Number.isFinite(right)) return left - right;
  return String(a.id).localeCompare(String(b.id));
}

/**
 * Walks `parentId` up to a root. A comment is a root when its own `parentId`
 * is 0/absent; following a chain therefore lets a reply to a reply land under
 * the same thread even if the payload names its direct parent. Returns the
 * root's id, or `null` when the chain runs into a missing row or a cycle.
 */
function resolveRootId(
  comment: Comment,
  byId: Map<string, Comment>,
): string | null {
  const seen = new Set<string>();
  let current: Comment = comment;
  for (;;) {
    const parent = Number(current.parentId ?? 0);
    if (!Number.isFinite(parent) || parent === 0) return idKey(current.id);
    const key = idKey(parent);
    if (seen.has(key)) return null;
    seen.add(key);
    const owner = byId.get(key);
    if (!owner) return null;
    if (isRootComment(owner)) return idKey(owner.id);
    current = owner;
  }
}

export function buildCommentThreads(comments: Comment[]): CommentThreads {
  const byId = new Map<string, Comment>();
  for (const comment of comments) {
    byId.set(idKey(comment.id), comment);
  }

  const roots: Comment[] = [];
  const rootKeys = new Set<string>();
  for (const comment of comments) {
    if (isRootComment(comment)) {
      roots.push(comment);
      rootKeys.add(idKey(comment.id));
    }
  }

  const replies = new Map<string, Comment[]>();
  for (const comment of comments) {
    if (isRootComment(comment)) continue;
    const rootId = resolveRootId(comment, byId);
    if (rootId !== null && rootKeys.has(rootId)) {
      const bucket = replies.get(rootId);
      if (bucket) bucket.push(comment);
      else replies.set(rootId, [comment]);
    } else {
      // The root this reply pointed at is not in the list. Keep the row visible
      // by showing it as a root of its own; nothing disappears.
      roots.push(comment);
    }
  }

  for (const bucket of replies.values()) {
    bucket.sort(compareByIdAsc);
  }

  return {
    roots,
    repliesOf(rootId: string | number): Comment[] {
      return replies.get(idKey(rootId)) ?? [];
    },
  };
}
