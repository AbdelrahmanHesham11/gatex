import { createContext, useContext } from 'react';
import type { Me, Page } from './types';

export const MeContext = createContext<Me>(null!);
/** The signed-in employee. Only inside the dashboard. */
export const useMe = () => useContext(MeContext);
export const canView = (me: Me, page: Page) => !!me.can[page];
export const canManage = (me: Me, page: Page) => me.can[page] === 2;
