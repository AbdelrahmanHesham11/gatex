import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { api } from './api';
import { reportError } from './crashes';

// Expo Go on Android can't receive pushes, and loading the library there fails.
const possible = !(Platform.OS === 'android' && isRunningInExpoGo());
const projectId: string | undefined = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
const library = () => import('expo-notifications');

export type PushState = 'on' | 'ask' | 'blocked' | 'impossible';
export async function pushState(): Promise<PushState> {
  if (!possible) return 'impossible';
  const { status, canAskAgain } = await (await library()).getPermissionsAsync();
  return status === 'granted' ? 'on' : canAskAgain ? 'ask' : 'blocked';
}

/** Tells the server where to send pushes. After every start, because the address can change. */
export async function registerPush() {
  if (!possible || !Device.isDevice || !projectId || (await pushState()) !== 'on') return;
  const notifications = await library();
  const { data } = await notifications.getExpoPushTokenAsync({ projectId });
  await api.put('/v1/me/push-token', { push_token: data });
}
export async function askForPush() {
  if (!possible) return;
  const { requestPermissionsAsync } = await library();
  if ((await requestPermissionsAsync()).granted) await registerPush();
}
export const forgetPush = () => api.put('/v1/me/push-token', { push_token: null }).catch(() => {});

/** Shows pushes while the app is open, and opens the right screen when one is tapped. */
export function listenToPush(open: (link: string) => void, arrived: () => void) {
  if (!possible) return () => {};
  let stop = () => {}, stopped = false;
  void library().then((n) => {
    if (stopped) return;
    n.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });
    if (Platform.OS === 'android') n.setNotificationChannelAsync('default', { name: 'GateX', importance: n.AndroidImportance.HIGH }).catch(reportError);
    const go = (response: { notification: { request: { content: { data?: Record<string, unknown> } } } }) => {
      const link = response.notification.request.content.data?.link;
      n.clearLastNotificationResponse();
      if (typeof link === 'string') open(link);
    };
    const last = n.getLastNotificationResponse();
    if (last) go(last);
    const taps = n.addNotificationResponseReceivedListener(go);
    const arrivals = n.addNotificationReceivedListener(arrived);
    stop = () => { taps.remove(); arrivals.remove(); };
  });
  return () => { stopped = true; stop(); };
}
