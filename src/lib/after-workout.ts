import { router } from 'expo-router';

/** Back to Today, once a finished workout has been summed up: closes its pages and the workout under them together. */
export const toToday = () => router.dismissTo('/');
