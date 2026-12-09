import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import LanguageToggle from '../components/LanguageToggle';

type Tab = 'profile' | 'password';

const fieldClass =
  'w-full rounded-md border border-vibe-border bg-vibe-bg px-4 py-2.5 text-sm text-vibe-text placeholder-vibe-faint transition-colors focus:border-vibe-accent/50 focus:outline-none focus:ring-1 focus:ring-vibe-accent/50';
const labelClass = 'mb-1 block text-xs text-vibe-muted';

// The server rejects anything outside this set; checking here keeps the failure
// a message instead of a wasted 5MB round trip.
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

export default function SettingsPage() {
  const { t } = useTranslation('profile');
  const navigate = useNavigate();
  const { isAuthenticated, user, setAuth } = useAuthStore();

  const [activeTab, setActiveTab] = useState<Tab>('profile');

  // Profile state
  const [nickname, setNickname] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bio, setBio] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarFileInput = useRef<HTMLInputElement>(null);

  // Whether `bio` holds a value the server gave us. The login response carries
  // no bio, so when the profile request fails the empty textarea is "unknown",
  // not "the user cleared it". Omitting the field from the PUT is what tells the
  // controller to keep the stored value.
  const profileLoaded = useRef(false);
  const bioDirty = useRef(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (user) {
      setNickname(user.nickname || '');
      setAvatarUrl(user.avatarUrl || user.avatar || '');
      setBio(user.bio ?? '');
    }
  }, [user]);

  // The auth store does not always carry bio (login answers with a subset of the
  // profile), so read the authoritative profile when the page opens. Without
  // this the textarea stayed empty and saving any other field wrote that empty
  // string back, clearing the stored bio.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    const loadProfile = async () => {
      try {
        const res = await apiClient.get('/users/profile');
        if (cancelled) return;
        const profile = res.data?.data;
        if (!profile) return;
        setNickname(profile.nickname || '');
        setAvatarUrl(profile.avatarUrl || profile.avatar || '');
        setBio(profile.bio ?? '');
        profileLoaded.current = true;
      } catch {
        // The bio the server holds is unknown. Do not invent an empty one: the
        // submit path omits the field unless the user edited it.
      }
    };
    loadProfile();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError('');
    setProfileSuccess('');

    if (!AVATAR_TYPES.includes(file.type)) {
      setProfileError(t('settings.profile.uploadUnsupported'));
      if (avatarFileInput.current) avatarFileInput.current.value = '';
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setProfileError(t('settings.profile.uploadTooLarge'));
      if (avatarFileInput.current) avatarFileInput.current.value = '';
      return;
    }

    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      // No Content-Type on purpose: axios lets the browser write the multipart
      // boundary, and setting it by hand breaks the upload.
      const res = await apiClient.post('/upload/image', formData);
      const path = res.data?.data;
      if (typeof path === 'string' && path) {
        setAvatarUrl(path);
      }
    } catch (err: any) {
      setProfileError(err.response?.data?.message || t('settings.profile.uploadFailed'));
    } finally {
      // Reset the input so picking the same file again still fires a change.
      if (avatarFileInput.current) avatarFileInput.current.value = '';
      setAvatarUploading(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    setProfileSaving(true);
    try {
      const payload: { nickname: string; avatarUrl: string; bio?: string } = {
        nickname,
        avatarUrl,
      };
      // Send bio only when it is a real value from the server or the user's own
      // edit. Omitting it leaves the stored bio untouched.
      if (profileLoaded.current || bioDirty.current) {
        payload.bio = bio;
      }
      const res = await apiClient.put('/users/profile', payload);
      // Update auth store with returned user data
      if (res.data.data) {
        setAuth(useAuthStore.getState().token!, res.data.data);
        // The response is authoritative: from here on the textarea holds a
        // value the server actually has.
        profileLoaded.current = true;
      }
      setProfileSuccess(t('settings.profile.updated'));
    } catch (err: any) {
      setProfileError(err.response?.data?.message || t('settings.profile.failed'));
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (newPassword !== confirmPassword) {
      setPasswordError(t('settings.password.mismatch'));
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError(t('settings.password.tooShort'));
      return;
    }

    setPasswordSaving(true);
    try {
      await apiClient.put('/users/password', {
        oldPassword: currentPassword,
        newPassword,
      });
      setPasswordSuccess(t('settings.password.changed'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setPasswordError(err.response?.data?.message || t('settings.password.failed'));
    } finally {
      setPasswordSaving(false);
    }
  };

  if (!isAuthenticated || !user) return null;

  const tabs: { key: Tab; label: string }[] = [
    { key: 'profile', label: t('settings.tabs.profile') },
    { key: 'password', label: t('settings.tabs.password') },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-8 text-lg font-semibold text-vibe-text">{t('settings.title')}</h1>

      {/* Language — the in-place half of the toggle: the user-menu button switches
          in one tap; this section says what the choice does and where it lives. */}
      <section className="mb-8 rounded-lg border border-vibe-border bg-vibe-surface p-4">
        <h2 className="text-sm font-semibold text-vibe-text">{t('settings.language.heading')}</h2>
        <p className="mt-0.5 text-xs text-vibe-muted">{t('settings.language.description')}</p>
        <div className="mt-3">
          <LanguageToggle />
        </div>
      </section>

      {/* Tabs — the same GitHub underline style as the home feed */}
      <div className="mb-8 flex border-b border-vibe-border">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            aria-pressed={activeTab === tab.key}
            className={`-mb-px border-b-2 px-6 py-3 text-sm transition-colors ${
              activeTab === tab.key
                ? 'border-vibe-accent font-medium text-vibe-text'
                : 'border-transparent text-vibe-muted hover:text-vibe-text'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'profile' && (
        <form onSubmit={handleProfileSubmit} className="space-y-6">
          {profileError && (
            <div role="alert" className="rounded-md border border-vibe-danger/40 bg-vibe-danger/5 px-4 py-3 text-xs text-vibe-danger">
              {profileError}
            </div>
          )}
          {profileSuccess && (
            <div role="status" className="rounded-md border border-vibe-success/40 bg-vibe-success/10 px-4 py-3 text-xs text-vibe-success">
              {profileSuccess}
            </div>
          )}

          <div>
            <label className={labelClass}>{t('settings.profile.username')}</label>
            <input
              type="text"
              value={user.username}
              disabled
              className="w-full cursor-not-allowed rounded-md border border-vibe-border bg-vibe-card px-4 py-2.5 text-sm text-vibe-faint"
            />
            <p className="mt-1 text-xs text-vibe-faint">{t('settings.profile.usernameLocked')}</p>
          </div>

          <div>
            <label htmlFor="nickname" className={labelClass}>{t('settings.profile.nickname')}</label>
            <input
              id="nickname"
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={50}
              placeholder={t('settings.profile.nicknamePlaceholder')}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="avatarUrl" className={labelClass}>{t('settings.profile.avatarUrl')}</label>
            <input
              id="avatarUrl"
              type="text"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              maxLength={255}
              placeholder={t('settings.profile.avatarPlaceholder')}
              className={fieldClass}
            />
            {avatarUrl && (
              <img
                src={avatarUrl}
                alt={t('settings.profile.avatarPreviewAlt', {
                  name: nickname || user?.username || '',
                })}
                className="mt-2 h-16 w-16 rounded-full border border-vibe-border object-cover"
              />
            )}
            <div className="mt-2">
              <input
                ref={avatarFileInput}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                data-testid="avatar-file-input"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => avatarFileInput.current?.click()}
                disabled={avatarUploading}
                className="rounded-md border border-vibe-border px-3 py-1.5 text-xs text-vibe-text transition-colors hover:border-vibe-accent/50 disabled:cursor-not-allowed disabled:opacity-50 dark:disabled:opacity-60"
              >
                {avatarUploading
                  ? t('settings.profile.uploading')
                  : t('settings.profile.uploadAvatar')}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="bio" className={labelClass}>{t('settings.profile.bio')}</label>
            <textarea
              id="bio"
              value={bio}
              onChange={(e) => {
                bioDirty.current = true;
                setBio(e.target.value);
              }}
              maxLength={255}
              placeholder={t('settings.profile.bioPlaceholder')}
              rows={4}
              className={fieldClass + ' resize-none'}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={profileSaving}
              className="rounded-md bg-vibe-accent px-6 py-2 text-sm font-medium text-vibe-on-accent transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:disabled:opacity-60"
            >
              {profileSaving ? t('settings.profile.saving') : t('settings.profile.save')}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'password' && (
        <form onSubmit={handlePasswordSubmit} className="max-w-md space-y-6">
          {passwordError && (
            <div role="alert" className="rounded-md border border-vibe-danger/40 bg-vibe-danger/5 px-4 py-3 text-xs text-vibe-danger">
              {passwordError}
            </div>
          )}
          {passwordSuccess && (
            <div role="status" className="rounded-md border border-vibe-success/40 bg-vibe-success/10 px-4 py-3 text-xs text-vibe-success">
              {passwordSuccess}
            </div>
          )}

          <div>
            <label htmlFor="currentPassword" className={labelClass}>{t('settings.password.current')}</label>
            <input
              id="currentPassword"
              name="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="newPassword" className={labelClass}>{t('settings.password.new')}</label>
            <input
              id="newPassword"
              name="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className={labelClass}>{t('settings.password.confirm')}</label>
            <input
              id="confirmPassword"
              name="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={passwordSaving}
              className="rounded-md bg-vibe-accent px-6 py-2 text-sm font-medium text-vibe-on-accent transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:disabled:opacity-60"
            >
              {passwordSaving ? t('settings.password.changing') : t('settings.password.change')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
