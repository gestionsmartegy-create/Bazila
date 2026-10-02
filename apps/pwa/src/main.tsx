import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App.js';
import { ToastHost } from './components/Toast.js';
import { captureInstallPrompt } from './lib/install.js';
import { queryClient } from './lib/query-client.js';
import './i18n/index.js';
import './styles.css';

captureInstallPrompt();

// Mise à jour du service worker : on demandera confirmation à l'utilisateur (US-ONB-006).
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <ToastHost />
    </QueryClientProvider>
  </StrictMode>,
);
