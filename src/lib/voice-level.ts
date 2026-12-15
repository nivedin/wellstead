import { makeMutable } from 'react-native-reanimated';

/**
 * How loud the voice is now, 0 to 1, for the microphone's bars. A shared value, as it changes about twenty times a
 * second and only the bars draw it.
 */
export const voiceLevel = makeMutable(0);
