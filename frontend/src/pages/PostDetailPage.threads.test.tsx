import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PostDetailPage from './PostDetailPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import { useToastStore } from '../stores/toastStore';
import type { Comment, PostPageVo } from '../types/post';

/**
 * Comment threads on the detail page: replying, the quote anchor, and removal.
 *
 * <p>These cases own their mock (including `delete`, which the older page test
 * never needed) so the threading behaviour is pinned without editing the
 * existing suite. The server already stores `parentId`/`targetId`; what is
 * proved here is that the page sends them, draws replies beneath their root,
 * and only offers deletion to someone allowed to use it.</p>
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const postApi = vi.mocked(apiClient.post);
const deleteApi = vi.mocked(apiClient.delete);

const POST: PostPageVo = {
  id: '42',
  title: 'Threading a comment list',
  content: 'A plain body without code.',
  summary: '',
  authorName: 'shing',
  categoryName: 'Agent 实战',
  viewCount: 12,
  likeCount: 0,
  commentCount: 1,
  status: 1,
  createTime: '2026-11-20T10:00:00.000Z',
  aiReviewed: 0,
  aiReviewScore: 0,
  postType: 'text',
  userId: '99',
};

function comment(overrides: Partial<Comment> & Pick<Comment, 'id'>): Comment {
  return {
    postId: '42',
    authorName: 'author-' + overrides.id,
    content: 'comment ' + overrides.id,
    userId: '7',
    createTime: '2026-12-01T00:00:00',
    ...overrides,
  };
}

/** The rows `/comments/post/42` currently serves; a delete mutates this. */
let currentComments: Comment[] = [];

function mockApi() {
  get.mockImplementation(async (url: string) => {
    if (url === '/posts/42') return { data: { code: 200, data: POST } };
    if (url === '/comments/post/42') return { data: { code: 200, data: currentComments } };
    return { data: { code: 200, data: null } };
  });
}

function renderDetail() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/post/42']}>
        <Routes>
          <Route path="/post/:id" element={<PostDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PostDetailPage comment threads', () => {
  beforeEach(() => {
    currentComments = [];
    get.mockReset();
    postApi.mockReset();
    deleteApi.mockReset();
    useToastStore.setState({ toasts: [] });
    useAuthStore.setState({
      token: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
    });
    mockApi();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('posts a reply with the thread root and the quoted comment ids', async () => {
    currentComments = [
      comment({ id: '1', authorName: 'Alice', content: 'Root thought', userId: '9' }),
    ];
    useAuthStore.setState({
      token: 'token',
      refreshToken: null,
      user: { id: '7', username: 'shing' },
      isAuthenticated: true,
    });
    postApi.mockResolvedValueOnce({ data: { code: 200, data: { id: '2', status: 1 } } });

    renderDetail();

    await screen.findByText('Root thought');
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));

    // The composer enters reply mode and names the author being answered.
    expect(screen.getByText('Replying to @Alice')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Write your comment/), {
      target: { value: 'Answering the root' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));

    await waitFor(() => expect(postApi).toHaveBeenCalled());
    // Assert the wire body directly so a regression reports the mismatch rather
    // than dissolving into a poll timeout.
    expect(postApi.mock.calls[0][1]).toEqual({
      postId: '42',
      content: 'Answering the root',
      parentId: 1,
      targetId: 1,
    });
  });

  it('renders a reply beneath its root and quotes the author it answers', async () => {
    currentComments = [
      comment({ id: '1', authorName: 'Alice', content: 'Root thought' }),
      comment({
        id: '2',
        authorName: 'Bob',
        content: 'A reply to the root',
        parentId: 1,
        targetId: 1,
      }),
    ];

    renderDetail();

    const root = await screen.findByText('Root thought');
    const reply = screen.getByText('A reply to the root');

    expect(screen.getByText('Replying to @Alice')).toBeInTheDocument();
    // Document order is the rendering order: the reply follows its root.
    expect(
      root.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('deletes the author own comment after confirmation and refreshes the list', async () => {
    currentComments = [
      comment({ id: '1', authorName: 'Alice', content: 'Root thought', userId: '7' }),
    ];
    useAuthStore.setState({
      token: 'token',
      refreshToken: null,
      user: { id: '7', username: 'shing' },
      isAuthenticated: true,
    });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    deleteApi.mockImplementation(async () => {
      currentComments = [];
      return { data: { code: 200, data: null } };
    });

    renderDetail();

    await screen.findByText('Root thought');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(confirmSpy).toHaveBeenCalled();

    await waitFor(() => expect(deleteApi).toHaveBeenCalledWith('/comments/1'));
    // The invalidated list refetches without the deleted row...
    await waitFor(() => expect(screen.queryByText('Root thought')).not.toBeInTheDocument());
    // ...and the header count drops to zero, never below it.
    expect(screen.getByLabelText('0 comments')).toBeInTheDocument();
    expect(useToastStore.getState().toasts.map((toast) => toast.message)).toContain(
      'Comment deleted',
    );
  });

  it('hides the delete control from a viewer who is neither the author nor an admin', async () => {
    currentComments = [
      comment({ id: '1', authorName: 'Alice', content: 'Root thought', userId: '9' }),
    ];
    useAuthStore.setState({
      token: 'token',
      refreshToken: null,
      user: { id: '7', username: 'shing' },
      isAuthenticated: true,
    });

    renderDetail();

    await screen.findByText('Root thought');
    // Every row can be replied to...
    expect(screen.getByRole('button', { name: 'Reply' })).toBeInTheDocument();
    // ...but only the author (or an admin) sees a way to remove it.
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});
