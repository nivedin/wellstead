import Constants from 'expo-constants';
import { Linking, Share } from 'react-native';

import { legal } from '@/lib/account';

const ios = process.env.EXPO_OS === 'ios';

/** The app's page in this phone's store. */
const storePage = ios
  ? 'https://apps.apple.com/app/id6837964170'
  : 'https://play.google.com/store/apps/details?id=com.nivedin.dailygoals';

const config = Constants.expoConfig;
/** Which build this is, as someone would quote it: "1.2.0 (7)". */
export const version = `${config?.version} (${ios ? config?.ios?.buildNumber : config?.android?.versionCode})`;

/** Opens a mail to whoever makes the app, that says which build it's about; or, without a mail app, the page that has the address. */
export const writeToUs = () =>
  Linking.openURL(`mailto:nivedinp@gmail.com?subject=${encodeURIComponent(`Wellstead ${version}`)}`).catch(() =>
    Linking.openURL(legal.support),
  );

export const rate = () => Linking.openURL(ios ? `${storePage}?action=write-review` : storePage);

export const shareApp = () => Share.share(ios ? { url: storePage } : { message: storePage });
