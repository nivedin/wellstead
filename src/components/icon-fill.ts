import type { SymbolViewProps } from 'expo-symbols';

/** The font Android draws a `filled` icon with. iOS needs none: its symbol names say `.fill`. */
export const iconFill: Extract<SymbolViewProps['weight'], object>['android'] | undefined = undefined;
