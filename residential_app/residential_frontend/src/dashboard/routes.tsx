import { Navigate, type RouteObject } from 'react-router';
import { Access } from './access';
import { Activity } from './activity';
import { Analytics } from './analytics';
import { Entries } from './entries';
import { Facilities } from './facilities';
import { FacilityPage } from './facility';
import { Fees } from './fees';
import { Forgot, Password, SignIn } from './door';
import { Household } from './household';
import { Import } from './import';
import { Maintenance } from './maintenance';
import { News } from './news';
import { Notifications } from './notifications';
import { Overview } from './overview';
import { Passes } from './passes';
import { Profile } from './profile';
import { Profiles } from './profiles';
import { Settings } from './settings';
import { Crashed, Shell } from './shell';
import { Team } from './team';
import { Units } from './units';

export const routes: RouteObject[] = [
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
    { path: 'profile', Component: Profile },
    { path: '*', element: <Navigate to="/dashboard" replace /> },
  ] },
  { path: '*', element: <Navigate to="/dashboard" replace /> },
];
