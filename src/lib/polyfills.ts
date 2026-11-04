import { getRandomValues, randomUUID } from 'expo-crypto';

// The data layer calls the standard crypto.randomUUID(), which React Native lacks.
if (typeof globalThis.crypto?.randomUUID !== 'function') {
  Object.defineProperty(globalThis, 'crypto', {
    value: { ...globalThis.crypto, getRandomValues, randomUUID },
    configurable: true,
  });
}
