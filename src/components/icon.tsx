import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

type Names = Exclude<SymbolViewProps['name'], string>;
export type IosSymbol = NonNullable<Names['ios']>;
export type AndroidSymbol = NonNullable<Names['android']>;

/** SF Symbol on iOS, Material Symbol on Android. */
export function Icon({
  ios,
  android,
  size = 22,
  color,
}: {
  ios: IosSymbol;
  android: AndroidSymbol;
  size?: number;
  color: ColorValue;
}) {
  return <SymbolView name={{ ios, android }} size={size} tintColor={color} />;
}
