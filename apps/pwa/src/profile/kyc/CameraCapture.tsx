import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type Frame = 'card' | 'selfie' | 'none';

/**
 * Caméra intégrée avec gabarit : cadre de carte (CNI), ovale du visage + carte (selfie) ou plein
 * cadre (exploitation). Si la caméra n'est pas accessible (refus, navigateur ancien), `onUnavailable`
 * bascule sur l'appareil photo du téléphone.
 */
export function CameraCapture({
  facing,
  frame,
  onCapture,
  onUnavailable,
  onCancel,
}: {
  facing: 'environment' | 'user';
  frame: Frame;
  onCapture: (photo: Blob) => void;
  onUnavailable: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      onUnavailable();
      return;
    }
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().then(() => setReady(true));
        }
      })
      .catch(() => !cancelled && onUnavailable());
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
    // La caméra s'ouvre une fois par étape ; les callbacks changent à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  const shoot = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // L'aperçu du selfie est en miroir (CSS) ; l'image enregistrée est l'image réelle,
    // donc le texte de la carte reste lisible.
    ctx.drawImage(v, 0, 0);
    canvas.toBlob((b) => b && onCapture(b), 'image/jpeg', 0.92);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="relative flex-1 overflow-hidden">
        <video
          ref={video}
          playsInline
          muted
          className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`}
        />
        <Overlay frame={frame} />
        <p className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent px-6 pb-8 pt-[max(16px,env(safe-area-inset-top))] text-center text-body">
          {t(`kyc.camera.${frame}`)}
        </p>
      </div>
      <div className="flex items-center justify-between px-8 pb-[max(24px,env(safe-area-inset-bottom))] pt-5">
        <button type="button" onClick={onCancel} className="w-20 text-left text-body">
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={shoot}
          disabled={!ready}
          aria-label={t('kyc.camera.shoot')}
          className="grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-white disabled:opacity-40"
        >
          <span className="h-[60px] w-[60px] rounded-full bg-white" />
        </button>
        <span className="w-20" />
      </div>
    </div>
  );
}

function Overlay({ frame }: { frame: Frame }) {
  if (frame === 'none') return null;
  // Masque assombri autour de la zone à remplir.
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <mask id="kyc-hole">
          <rect width="100" height="100" fill="white" />
          {frame === 'card' ? (
            <rect x="8" y="29" width="84" height="53" rx="4" fill="black" />
          ) : (
            <>
              <ellipse cx="50" cy="38" rx="22" ry="28" fill="black" />
              <rect x="52" y="62" width="38" height="24" rx="2.5" fill="black" />
            </>
          )}
        </mask>
      </defs>
      <rect width="100" height="100" fill="rgba(0,0,0,0.55)" mask="url(#kyc-hole)" />
      {frame === 'card' ? (
        <rect
          x="8"
          y="29"
          width="84"
          height="53"
          rx="4"
          fill="none"
          stroke="#FFB800"
          strokeWidth="0.8"
        />
      ) : (
        <>
          <ellipse cx="50" cy="38" rx="22" ry="28" fill="none" stroke="#FFB800" strokeWidth="0.8" />
          <rect
            x="52"
            y="62"
            width="38"
            height="24"
            rx="2.5"
            fill="none"
            stroke="#FFB800"
            strokeWidth="0.8"
            strokeDasharray="2 1.5"
          />
        </>
      )}
    </svg>
  );
}
