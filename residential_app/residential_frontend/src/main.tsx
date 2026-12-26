import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-arabic';
import './ui/colors.css';
import './ui/base.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { Access } from './dashboard/access';
import { Activity } from './dashboard/activity';
import { Analytics } from './dashboard/analytics';
import { Entries } from './dashboard/entries';
import { Facilities } from './dashboard/facilities';
import { FacilityPage } from './dashboard/facility';
import { Fees } from './dashboard/fees';
import { Forgot, Password, SignIn } from './dashboard/door';
import { Household } from './dashboard/household';
import { Import } from './dashboard/import';
import { Maintenance } from './dashboard/maintenance';
import { News } from './dashboard/news';
import { Notifications } from './dashboard/notifications';
import { Overview } from './dashboard/overview';
import { Passes } from './dashboard/passes';
import { Profiles } from './dashboard/profiles';
import { Settings } from './dashboard/settings';
import { Crashed, Shell } from './dashboard/shell';
import { Team } from './dashboard/team';
import { Units } from './dashboard/units';
import { LookProvider } from './lib/language';
import { client } from './lib/query';
import { ToastProvider } from './ui/toast';

// The residents' website will live beside /dashboard. Until then every other address leads there.
const router = createBrowserRouter([
  { path: '/dashboard/sign-in', Component: SignIn },
  { path: '/dashboard/forgot', Component: Forgot },
  { path: '/dashboard/password', Component: Password },
  { path: '/dashboard', Component: Shell, ErrorBoundary: Crashed, children: [
    { index: true, Component: Overview },
    { path: 'apartments', Component: Access },
    { path: 'profiles', Component: Profiles },
    { path: 'household', Component: Household },
    { path: 'fees', Component: Fees },
    { path: 'maintenance', Component: Maintenance },
    { path: 'facilities', Component: Facilities },
    { path: 'facilities/:id', Component: FacilityPage },
    { path: 'news', Component: News },
    { path: 'team', Component: Team },
    { path: 'units', Component: Units },
    { path: 'units/import', Component: Import },
    { path: 'passes', Component: Passes },
    { path: 'entries', Component: Entries },
    { path: 'analytics', Component: Analytics },
    { path: 'settings', Component: Settings },
    { path: 'activity', Component: Activity },
    { path: 'notifications', Component: Notifications },
    { path: '*', element: <Navigate to="/dashboard" replace /> },
  ] },
  { path: '*', element: <Navigate to="/dashboard" replace /> },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode><LookProvider><ToastProvider><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></ToastProvider></LookProvider></StrictMode>,
);
