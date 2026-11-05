import { requireNativeModule } from 'expo';

const RestCountdown = requireNativeModule<{
  show(endsAt: number): void;
  hide(): void;
  setColor(color: string): void;
}>('RestCountdown');

/** Counts down to `endsAt` in a silent notification, on the lock screen too. */
export function showRestCountdown(endsAt: number): void {
  RestCountdown.show(endsAt);
}

export function hideRestCountdown(): void {
  RestCountdown.hide();
}

export function setRestCountdownColor(color: string): void {
  RestCountdown.setColor(color);
}
