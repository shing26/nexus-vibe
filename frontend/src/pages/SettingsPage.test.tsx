import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import SettingsPage from './SettingsPage';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(apiClient.get);
const put = vi.mocked(apiClient.put);
const post = vi.mocked(apiClient.post);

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

// The avatar field used to be a URL box only. The upload path is what lets a
// user pick a file; these pin the wire call, the guard rails and the preview.
describe('SettingsPage avatar upload', () => {
  const pngBytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  function pngFile(name = 'avatar.png') {
    return new File([new Uint8Array(pngBytes)], name, { type: 'image/png' });
  }

  beforeEach(() => {
    post.mockReset();
    useAuthStore.getState().setAuth('token', { id: '42', username: 'shing' }, 'refresh');
  });

  afterEach(() => {
    useAuthStore.getState().logout();
  });

  it('uploads the chosen PNG and renders the returned path', async () => {
    post.mockResolvedValue({ data: { data: '/uploads/x.png' } } as any);
    const user = userEvent.setup();
    renderPage();

    const file = pngFile();
    await user.upload(screen.getByTestId('avatar-file-input'), file);

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const [url, formData] = post.mock.calls[0];
    expect(url).toBe('/upload/image');
    expect(formData).toBeInstanceOf(FormData);
    expect((formData as FormData).get('file')).toBe(file);

    await waitFor(() =>
      expect(screen.getByLabelText('Avatar URL')).toHaveValue('/uploads/x.png'),
    );
    expect(screen.getByAltText("shing's avatar")).toHaveAttribute('src', '/uploads/x.png');
  });

  it('shows the server message and keeps the existing avatar when the upload fails', async () => {
    get.mockResolvedValue({
      data: {
        data: {
          id: '42',
          username: 'shing',
          nickname: 'shing',
          avatarUrl: '/uploads/old.png',
          bio: '',
        },
      },
    } as any);
    post.mockRejectedValue({ response: { data: { message: 'Image rejected by the server.' } } });
    const user = userEvent.setup();
    renderPage();

    await waitFor(() =>
      expect(screen.getByLabelText('Avatar URL')).toHaveValue('/uploads/old.png'),
    );

    await user.upload(screen.getByTestId('avatar-file-input'), pngFile());

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Image rejected by the server.'),
    );
    expect(screen.getByLabelText('Avatar URL')).toHaveValue('/uploads/old.png');
  });

  it('rejects a non-image type without calling the server', async () => {
    // `applyAccept` defaults to true, which drops the file before any change
    // event; the client-side type guard is what this test is about.
    const user = userEvent.setup({ applyAccept: false });
    renderPage();

    const input = screen.getByTestId('avatar-file-input') as HTMLInputElement;
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await user.upload(input, file);

    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Only JPG, PNG, GIF, or WebP images are allowed.',
    );
    // Cleared, so the same file can be picked again.
    expect(input.value).toBe('');
  });

  it('rejects a file over 5MB without calling the server', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = screen.getByTestId('avatar-file-input') as HTMLInputElement;
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', {
      type: 'image/png',
    });
    await user.upload(input, big);

    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('The image must be 5MB or smaller.');
  });

  it('saves the uploaded path with the rest of the profile', async () => {
    post.mockResolvedValue({ data: { data: '/uploads/x.png' } } as any);
    put.mockResolvedValue({
      data: {
        data: {
          id: '42',
          username: 'shing',
          nickname: 'shing',
          avatarUrl: '/uploads/x.png',
          bio: '',
        },
      },
    } as any);
    const user = userEvent.setup();
    renderPage();

    await user.upload(screen.getByTestId('avatar-file-input'), pngFile());
    await waitFor(() =>
      expect(screen.getByLabelText('Avatar URL')).toHaveValue('/uploads/x.png'),
    );

    await user.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/users/profile',
        expect.objectContaining({ avatarUrl: '/uploads/x.png' }),
      ),
    );
  });
});
