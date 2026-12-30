import { Appearance, Share } from 'react-native';

Object.assign(Appearance, { setColorScheme() {} });
Object.assign(Share, { share: async () => ({ action: 'sharedAction' }) });
