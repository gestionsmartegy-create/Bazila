import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}
export const canScan = () =>
  typeof window !== 'undefined' &&
  Boolean(window.BarcodeDetector) &&
  Boolean(navigator.mediaDevices?.getUserMedia);

/** Lecture d'un QR via la caméra arrière (BarcodeDetector, Android Chrome) ; repli : saisie manuelle (US-FRA-002). */
export function QrScanner({
  onResult,
  onClose,
}: {
  onResult: (value: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    (async () => {
      try {
        if (!window.BarcodeDetector) throw new Error('unsupported');
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        timer = setInterval(async () => {
          if (!videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const v = codes[0]?.rawValue;
            if (v) {
              if (timer) clearInterval(timer);
              onResult(v);
            }
          } catch {
            /* image non prête */
          }
        }, 400);
      } catch (e) {
        setError(
          e instanceof Error && e.name === 'NotAllowedError'
            ? t('scan.denied')
            : t('scan.unsupported'),
        );
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [onResult, t]);
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={t('scan.title')}
    >
      <div className="flex items-center justify-between px-page pt-4 safe-top">
        <p className="text-body font-bold">{t('scan.title')}</p>
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1 rounded-pill bg-white/20 px-3 py-1.5 text-caption font-bold"
        >
          <X size={14} strokeWidth={1.75} aria-hidden /> {t('common.cancel')}
        </button>
      </div>
      <div className="relative mt-4 flex-1">
        <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-56 w-56 rounded-card border-4 border-white/80" />
        </div>
      </div>
      <p className="px-page py-4 text-center text-caption text-white/80 safe-bottom">
        {error ?? t('scan.hint')}
      </p>
    </div>
  );
}
