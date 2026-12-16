import { SymbolView, type SymbolViewProps, type SymbolWeight } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { iconFill } from './icon-fill';

type Names = Exclude<SymbolViewProps['name'], string>;
export type IosSymbol = NonNullable<Names['ios']>;
export type AndroidSymbol = NonNullable<Names['android']>;
/** The same icon named for both platforms. */
export type IconName = { ios: IosSymbol; android: AndroidSymbol };

/**
 * SF Symbol on iOS, Material Symbol on Android. Screen readers pass over it, as what it stands for is
 * said by the control or text beside it, unless it's given an `accessibilityLabel` of its own. `weight`
 * applies to the SF Symbol; Android draws its regular weight, `filled` to match an iOS `.fill` symbol.
 */
export function Icon({
  ios,
  android,
  size = 22,
  weight,
  filled = false,
  color,
  accessibilityLabel,
}: {
  ios: IosSymbol;
  android: AndroidSymbol;
  size?: number;
  weight?: SymbolWeight;
  filled?: boolean;
  color: ColorValue;
  accessibilityLabel?: string;
}) {
  const hidden = accessibilityLabel === undefined;
  return (
    <SymbolView
      name={{ ios, android }}
      size={size}
      weight={filled && iconFill ? { ios: weight ?? 'unspecified', android: iconFill } : weight}
      tintColor={color}
      accessible={!hidden}
      accessibilityRole={hidden ? undefined : 'image'}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'yes'}
    />
  );
}
