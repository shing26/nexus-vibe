import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PromptVersionPanel from './PromptVersionPanel';
import { apiClient } from '../api/client';

/**
 * The version history is a modal, so it owes a keyboard user the same contract
 * as the sidebar drawer: a named dialog, Escape to close, Tab cycling inside it,
 * focus in on open and back to the opener on close.
 */

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const versions = [
  {
    id: 'v2',
    postId: '1',
    version: 2,
    branch: 'main',
    title: 'Current head',
    content: '',
    createdBy: '1',
    authorName: 'alice',
    createTime: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'v1',
    postId: '1',
    version: 1,
    branch: 'main',
    title: 'Older version',
    content: '',
    createdBy: '1',
    authorName: 'alice',
    createTime: '2026-11-01T10:00:00.000Z',
  },
];

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open versions
      </button>
      <PromptVersionPanel
        postId="1"
        open={open}
        onClose={() => setOpen(false)}
        canRestore
      />
    </>
  );
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
}

async function openPanel() {
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Open versions' });
  await user.click(trigger);
  const dialog = await screen.findByRole('dialog');
  return { user, trigger, dialog };
}

describe('PromptVersionPanel dialog semantics', () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: { code: 200, data: versions } } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing while closed', () => {
    renderPanel();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('is a named modal dialog and moves focus into it on open', async () => {
    renderPanel();
    const { dialog } = await openPanel();

    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('Prompt template versions');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus(),
    );
  });

  it('closes on Escape and returns focus to the opener', async () => {
    renderPanel();
    const { trigger } = await openPanel();

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('cycles Tab from the last focusable element back to the first', async () => {
    renderPanel();
    const { dialog } = await openPanel();

    const closeButton = screen.getByRole('button', { name: 'Close' });
    await waitFor(() => expect(closeButton).toHaveFocus());

    const restoreButton = screen.getByRole('button', { name: 'Restore' });
    expect(dialog).toContainElement(restoreButton);
    restoreButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });

    expect(closeButton).toHaveFocus();
  });

  it('cycles Shift+Tab from the first focusable element to the last', async () => {
    renderPanel();
    await openPanel();

    const closeButton = screen.getByRole('button', { name: 'Close' });
    await waitFor(() => expect(closeButton).toHaveFocus());

    closeButton.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });

    expect(screen.getByRole('button', { name: 'Restore' })).toHaveFocus();
  });
});
