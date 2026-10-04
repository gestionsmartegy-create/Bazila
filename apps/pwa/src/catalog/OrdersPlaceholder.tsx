import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { TabBar } from '../components/TabBar.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { BuyerOffersList } from '../offers/BuyerOffersList.js';

/** Onglet Commandes : les commandes arrivent avec US-ACH-010 ; les négociations (US-ACH-011) sont déjà listées. */
export function OrdersPlaceholder() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('orders.title')} />
      <BuyerOffersList />
      <div className="mt-10 pb-4 text-center text-ink-secondary">
        <p className="text-4xl" aria-hidden>
          📦
        </p>
        <p className="mt-2 text-body">{t('orders.soon')}</p>
      </div>
      <TabBar />
    </main>
  );
}
