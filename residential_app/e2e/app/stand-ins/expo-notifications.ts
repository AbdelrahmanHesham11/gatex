// A browser gets no pushes here: permission is never given, and nothing arrives.
const never = { remove() {} };
export const getPermissionsAsync = async () => ({ status: 'denied', granted: false, canAskAgain: false });
export const requestPermissionsAsync = getPermissionsAsync;
export const getExpoPushTokenAsync = async () => ({ data: '' });
export const setNotificationHandler = () => {};
export const setNotificationChannelAsync = async () => null;
export const AndroidImportance = { HIGH: 4 };
export const clearLastNotificationResponse = () => {};
export const getLastNotificationResponse = () => null;
export const addNotificationResponseReceivedListener = () => never;
export const addNotificationReceivedListener = () => never;
