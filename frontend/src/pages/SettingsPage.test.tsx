import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import SettingsPage from './SettingsPage';
import { useAuthStore } from '../stores/authStore';

vi.mock('../api/client', () => ({
  apiClient: { put: vi.fn() },
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  );
}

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
