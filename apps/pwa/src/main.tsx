import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { CrashBoundary } from './components/CrashScreen.js';
import { ToastHost } from './components/Toast.js';
import { UpdateBanner } from './components/UpdateBanner.js';
import { suppressInstallPrompt } from './lib/install.js';
import { isNative } from './lib/platform.js';
import { queryClient } from './lib/query-client.js';
import './i18n/index.js';
import './styles.css';

suppressInstallPrompt();

// Le service worker est enregistré dans lib/sw-update.ts (bandeau de mise à jour, US-ONB-006).
import './lib/sw-update.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <CrashBoundary>
        <App />
      </CrashBoundary>
      <ToastHost />
      <UpdateBanner />
    </QueryClientProvider>
  </StrictMode>,
);

if (isNative()) void import('./lib/native.js').then((m) => m.startNative());
