import { House, MapPin, Plus } from 'lucide-react';
import { AddressTypeIcon } from '../components/AddressTypeIcon.js';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  deleteAddress,
  getAddresses,
  patchCart,
  setDefaultAddress,
  type AddressDto,
} from '../lib/cart-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-ACH-006 · Mes adresses. En mode « pick » (depuis le panier), toucher une adresse la sélectionne pour la livraison. */
export function AddressesScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { pick } = useSearch({ strict: false }) as { pick?: string };
  const list = useQuery({ queryKey: ['addresses'], queryFn: getAddresses });
  const inv = () => void qc.invalidateQueries({ queryKey: ['addresses'] });
  const makeDefault = useMutation({ mutationFn: setDefaultAddress, onSuccess: inv });
  const remove = useMutation({ mutationFn: deleteAddress, onSuccess: inv });
  const choose = useMutation({
    mutationFn: (a: AddressDto) => patchCart({ mode: 'delivery', addressId: a.id }),
    onSuccess: (d) => {
      qc.setQueryData(['cart'], d);
      void navigate({ to: '/cart' });
    },
  });
  const back = () => void navigate({ to: pick ? '/cart' : '/profile' });

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader title={t('addresses.title')} onBack={back} />
      {pick ? (
        <p className="mt-3 text-caption text-ink-secondary">{t('addresses.pickHint')}</p>
      ) : null}
      {list.data?.length === 0 ? (
        <div className="mt-12 text-center text-ink-secondary">
          <House size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
          <p className="mt-2 text-body">{t('addresses.empty')}</p>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-cardgap">
          {(list.data ?? []).map((a) => (
            <li
              key={a.id}
              className={`rounded-card border-2 bg-surface px-4 py-3 shadow-card ${a.isDefault ? 'border-primary' : 'border-transparent'}`}
            >
              <button
                type="button"
                className="flex w-full items-start gap-3 text-left"
                onClick={() =>
                  pick
                    ? choose.mutate(a)
                    : void navigate({ to: '/addresses/$id', params: { id: a.id } })
                }
              >
                <AddressTypeIcon type={a.type} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-body font-bold">
                    {a.label}{' '}
                    {a.isDefault ? (
                      <span className="rounded-pill bg-primary px-2 py-0.5 text-badge text-white">
                        {t('addresses.default')}
                      </span>
                    ) : null}
                  </span>
                  <span className="block text-caption text-ink-secondary">{a.line}</span>
                  {a.department ? (
                    <span className="block text-caption text-ink-secondary">{a.department}</span>
                  ) : (
                    <span className="block text-caption text-destructive">
                      {t('addresses.incomplete')}
                    </span>
                  )}
                  {a.landmark ? (
                    <span className="flex items-center gap-1 text-caption text-ink-secondary">
                      <MapPin size={14} strokeWidth={1.75} className="shrink-0" aria-hidden />
                      {a.landmark}
                    </span>
                  ) : null}
                </span>
                <span className="text-ink-secondary" aria-hidden>
                  ›
                </span>
              </button>
              {!pick ? (
                <div className="mt-2 flex gap-3 pl-9 text-caption font-bold">
                  {!a.isDefault ? (
                    <button
                      type="button"
                      className="text-primary"
                      onClick={() => makeDefault.mutate(a.id)}
                    >
                      {t('addresses.makeDefault')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="text-destructive"
                    onClick={() => {
                      remove.mutate(a.id);
                      toast(t('addresses.deleted'));
                    }}
                  >
                    {t('common.delete')}
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto pt-5">
        <Button
          variant="secondary"
          icon={<Plus size={18} strokeWidth={2} />}
          onClick={() =>
            void navigate(
              pick
                ? { to: '/addresses/new', search: { pick: '1' } as never }
                : { to: '/addresses/new' },
            )
          }
        >
          {t('addresses.add')}
        </Button>
      </div>
    </main>
  );
}
