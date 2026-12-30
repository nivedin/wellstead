import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Whether Android lets the app's alarms ring to the second. From Android 14 that starts off, and
 * until it's allowed in system settings "Rest over" and the interval timer's changes can come late.
 * Where it can't be told, it counts as allowed.
 */
export async function exactAlarmsAllowed(): Promise<boolean> {
  try {
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    return true;
  }
}

/** Opens the system's switch for them, unless they're allowed already. Resolves once the app is back. */
export async function askForExactAlarms(): Promise<void> {
  try {
    await Notifications.requestExactAlarmPermissionsAsync();
  } catch {
    // No such switch to open: alarms are set as closely as the system allows.
  }
}

/** The same, read again whenever the app comes back, as from that switch. Undefined until first read. */
export function useExactAlarmsAllowed(): boolean | undefined {
  const [allowed, setAllowed] = useState<boolean>();
  useEffect(() => {
    const read = () => exactAlarmsAllowed().then(setAllowed);
    read();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => subscription.remove();
  }, []);
  return allowed;
}

/**
 * Whether a timer's alert may show, asking the first time. As notifications are first allowed it
 * goes on to the alarms switch, that once: from then on it's a row in Settings. `due` is when they
 * were allowed with no timer to ring yet, and the switch is still to be asked for.
 */
export async function timerAlertsAllowed(due = false): Promise<boolean> {
  const { granted } = await Notifications.getPermissionsAsync();
  if (granted && !due) return true;
  if (!granted && !(await Notifications.requestPermissionsAsync()).granted) return false;
  await askForExactAlarms();
  return true;
}
