import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-arabic';
import './ui/colors.css';
import './ui/base.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { LookProvider } from './lib/language';
import { client } from './lib/query';
import { ToastProvider } from './ui/toast';

// Guests on a phone load only their own small page, not the dashboard. Every other address leads to the dashboard.
const { routes } = /^\/([pj]\/|(terms|privacy|delete-account)\/?$)/.test(window.location.pathname) ? await import('./guest/routes') : await import('./dashboard/routes');
const router = createBrowserRouter(routes);

createRoot(document.getElementById('root')!).render(
  <StrictMode><LookProvider><ToastProvider><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></ToastProvider></LookProvider></StrictMode>,
);
