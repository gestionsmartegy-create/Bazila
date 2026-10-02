import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Bandeau « Hors ligne » (US-ACH-001) : le dernier catalogue chargé reste consultable. */
export function OfflineBanner() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true),
      off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (online) return null;
  return (
    <div
      role="status"
      className="-mx-page bg-gold-soft px-page py-2 text-center text-caption font-semibold text-ink"
    >
      {t('offline.banner')}
    </div>
  );
}
