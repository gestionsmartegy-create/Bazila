import { useEffect, useState } from 'react';

let push: ((msg: string) => void) | null = null;
export const toast = (msg: string) => push?.(msg);

/** Toast unique en bas d'écran (feedback immédiat, design system). */
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    push = (m) => setMsg(m);
    return () => {
      push = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 2500);
    return () => clearTimeout(id);
  }, [msg]);
  if (!msg) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-page"
    >
      <div className="rounded-pill bg-ink px-4 py-2.5 text-body text-white shadow-card">{msg}</div>
    </div>
  );
}
