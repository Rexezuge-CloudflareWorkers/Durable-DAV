import { useCallback, useEffect, useState } from 'react';
import { useMatch } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { NoticeBar, useCurrentUser, useNotice, useSpaLanguage } from '@rexezuge/web';
import { Header } from './components/layout/Header';
import { SpaViewRouter } from './components/layout/SpaViewRouter';
import { SUPPORTED_LANGUAGES, spaI18n } from './i18n';
import { apiClient } from './lib/api';
import type { CurrentUser } from './types';

function TopHeader({ userEmail, username }: { userEmail: string | null; username?: string | null }) {
  // The marketing/global header is root-only: every other route renders a
  // contextual `ContextBar` instead, so the top anchor never moves pages.
  const isRootPage = useMatch('/') !== null;
  return isRootPage ? <Header userEmail={userEmail} username={username} /> : null;
}

export default function SpaApp() {
  const { t } = useTranslation();
  const { notice, showNotice } = useNotice();
  const { user: loadedUser, loading, error } = useCurrentUser<CurrentUser>(apiClient);
  // The kit's hook is read-only; a rename (ProfileSettingsCard) lands here instead.
  const [edited, setEdited] = useState<CurrentUser | null>(null);
  const user = edited ?? loadedUser;
  // `null` while the first request is in flight, `false` only for a 401. Any other failure still renders the
  // shell, with a notice, so a 5xx on `/user/me` does not read as a logout.
  const authorized = loading ? null : error?.status !== 401;
  useEffect(() => {
    if (error !== null && error.status !== 401) {
      showNotice('error', `Could Not Load Your Account: ${error.message}`);
    }
  }, [error, showNotice]);

  const { language, status, pending, changeLanguage } = useSpaLanguage({
    preferred: user?.preferredLanguage,
    supported: SUPPORTED_LANGUAGES,
    storageKey: spaI18n.storageKey,
    runtime: spaI18n,
  });
  const handleLanguageChange = useCallback(
    (tag: string) => {
      void changeLanguage(tag).then((saved) => {
        if (saved) {
          if (user) setEdited({ ...user, preferredLanguage: spaI18n.normalize(tag) });
        } else {
          showNotice('error', t('errors.languageSaveFailed', 'Unable To Save Language.'));
        }
      });
    },
    [changeLanguage, showNotice, t, user],
  );

  const ownerFromEmail = user ? user.email.split('@', 1)[0] : '';
  const defaultOwner = user?.username?.trim() ? user.username : ownerFromEmail;

  return (
    <div className="min-h-screen bg-[var(--color-surface-base)] text-[var(--color-text-primary)]">
      <TopHeader userEmail={user?.email ?? null} username={user?.username ?? null} />
      <NoticeBar notice={notice} statusLabels={{ success: t('common.success', 'Success'), error: t('common.error', 'Error') }} />

      <SpaViewRouter
        user={user}
        setUser={setEdited}
        authorized={authorized}
        showNotice={showNotice}
        defaultOwner={defaultOwner}
        language={status === 'error' ? 'unknown' : language}
        onLanguageChange={handleLanguageChange}
        languageDisabled={pending || status !== 'ready'}
      />
    </div>
  );
}
