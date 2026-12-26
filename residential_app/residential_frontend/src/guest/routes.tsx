import type { RouteObject } from 'react-router';
import { DeleteAccount } from './delete-account';
import { Invite } from './invite';
import { GuestPass } from './pass';

export const routes: RouteObject[] = [
  { path: '/p/:code', Component: GuestPass },
  { path: '/j/*', Component: Invite },
  { path: '/terms', lazy: async () => ({ Component: (await import('./legal')).Terms }), HydrateFallback: () => null },
  { path: '/privacy', lazy: async () => ({ Component: (await import('./legal')).Privacy }), HydrateFallback: () => null },
  { path: '/delete-account', Component: DeleteAccount },
];
