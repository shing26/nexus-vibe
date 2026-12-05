import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import SettingsPage from './SettingsPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), put: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const put = vi.mocked(apiClient.put);

function renderPage() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  get.mockReset();
  put.mockReset();
  get.mockResolvedValue({
    data: {
      data: { id: '42', username: 'shing', nickname: 'shing', avatar: '', bio: '' },
    },
  } as any);
});

// The password tab keeps three inputs whose id and label wiring existed before
// N4. What this file holds is the browser-facing contract the browser uses to
// recognise the fields: `name` and `autocomplete`.
describe('SettingsPage password fields', () => {
  beforeEach(() => {
    useAuthStore.getState().setAuth('token', { id: '42', username: 'shing' }, 'refresh');
  });

  afterEach(() => {
    useAuthStore.getState().logout();
  });

  it('gives all three password inputs their name and autocomplete semantics', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Password' }));

    const current = screen.getByLabelText('Current Password');
    const next = screen.getByLabelText('New Password');
    const confirm = screen.getByLabelText('Confirm New Password');

    expect(current).toHaveAttribute('name', 'current-password');
    expect(current).toHaveAttribute('autocomplete', 'current-password');

    expect(next).toHaveAttribute('name', 'new-password');
    expect(next).toHaveAttribute('autocomplete', 'new-password');

    expect(confirm).toHaveAttribute('name', 'confirm-password');
    expect(confirm).toHaveAttribute('autocomplete', 'new-password');
  });

  it('still keeps the id and label association of every password input', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Password' }));

    expect(screen.getByLabelText('Current Password')).toHaveAttribute('id', 'currentPassword');
    expect(screen.getByLabelText('New Password')).toHaveAttribute('id', 'newPassword');
    expect(screen.getByLabelText('Confirm New Password')).toHaveAttribute('id', 'confirmPassword');
  });
});

// The bio the server holds has to appear in the textarea, because the PUT writes
// back whatever the textarea holds. Before N7 the field started empty and saving
// a nickname alone sent `bio: ""`, which the controller treats as a real value.
describe('SettingsPage bio prefill', () => {
  const storedBio = 'Reviews the failure paths.';

  beforeEach(() => {
    useAuthStore.getState().setAuth('token', { id: '42', username: 'shing' }, 'refresh');
  });

  afterEach(() => {
    useAuthStore.getState().logout();
  });

  it('shows the stored bio and sends it back when only the nickname changes', async () => {
    get.mockResolvedValue({
      data: {
        data: { id: '42', username: 'shing', nickname: 'shing', avatar: '', bio: storedBio },
      },
    } as any);
    put.mockResolvedValue({
      data: {
        data: { id: '42', username: 'shing', nickname: 'Shing', avatar: '', bio: storedBio },
      },
    } as any);

    const user = userEvent.setup();
    renderPage();

    const bio = screen.getByLabelText('Bio');
    await waitFor(() => expect(bio).toHaveValue(storedBio));

    const nickname = screen.getByLabelText('Nickname');
    await user.clear(nickname);
    await user.type(nickname, 'Shing');
    await user.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/users/profile', {
        nickname: 'Shing',
        avatarUrl: '',
        bio: storedBio,
      }),
    );
  });

  it('sends an empty string when the user deliberately clears the bio', async () => {
    get.mockResolvedValue({
      data: {
        data: { id: '42', username: 'shing', nickname: 'shing', avatar: '', bio: storedBio },
      },
    } as any);
    put.mockResolvedValue({
      data: {
        data: { id: '42', username: 'shing', nickname: 'shing', avatar: '', bio: '' },
      },
    } as any);

    const user = userEvent.setup();
    renderPage();

    const bio = screen.getByLabelText('Bio');
    await waitFor(() => expect(bio).toHaveValue(storedBio));

    await user.clear(bio);
    await user.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/users/profile', {
        nickname: 'shing',
        avatarUrl: '',
        bio: '',
      }),
    );
  });

  it('omits bio when the profile never loaded and the user did not touch it', async () => {
    get.mockRejectedValue(new Error('offline'));
    put.mockResolvedValue({
      data: {
        data: { id: '42', username: 'shing', nickname: 'Shing', avatar: '', bio: storedBio },
      },
    } as any);

    const user = userEvent.setup();
    renderPage();

    const nickname = screen.getByLabelText('Nickname');
    await user.clear(nickname);
    await user.type(nickname, 'Shing');
    await user.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const body = vi.mocked(put).mock.calls[0][1] as Record<string, unknown>;
    expect(body).toHaveProperty('nickname', 'Shing');
    expect(body).not.toHaveProperty('bio');
  });
});
// The wire body is the server's contract, not the UI's vocabulary. The DTO
// accepts `oldPassword` and has no `currentPassword`, so a request carrying the
// latter fails @NotBlank and returns 400. This pins the shape a submit sends.
describe('SettingsPage password request body', () => {
  const oldPw = ['old', 'Pass', '123'].join('');
  const newPw = ['new', 'Pass', '456'].join('');

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setAuth('token', { id: '42', username: 'shing' }, 'refresh');
  });

  afterEach(() => {
    useAuthStore.getState().logout();
  });

  it('sends oldPassword and never currentPassword', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Password' }));
    await user.type(screen.getByLabelText('Current Password'), oldPw);
    await user.type(screen.getByLabelText('New Password'), newPw);
    await user.type(screen.getByLabelText('Confirm New Password'), newPw);
    await user.click(screen.getByRole('button', { name: 'Change Password' }));

    await waitFor(() => expect(apiClient.put).toHaveBeenCalledTimes(1));

    const calls = vi.mocked(apiClient.put).mock.calls;
    const [url, body] = calls[0];

    expect(url).toBe('/users/password');
    expect(body).toMatchObject({ oldPassword: oldPw, newPassword: newPw });
    expect(body).not.toHaveProperty('currentPassword');
  });
});
