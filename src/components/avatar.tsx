import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery, useSettings } from '@/db/use-query';

/** Who the app is for: the photo their account came with, or the first letter of their name. */
export function Avatar({ size }: { size: number }) {
  const paper = usePaper();
  const settings = useSettings();
  const account = useQuery(getAccount, [], { tables: accountTables });
  const initial = Array.from(settings?.name || account?.name || account?.email || '')[0]?.toUpperCase();
  const circle = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.circle, circle, { backgroundColor: paper.quiet }]}>
      {initial ? (
        <Text allowFontScaling={false} style={{ fontSize: size * 0.42, fontWeight: '600', color: paper.ink }}>
          {initial}
        </Text>
      ) : (
        <Icon ios="person.fill" android="person" filled size={size * 0.46} color={paper.ink} />
      )}
      {/* Over the letter, which is there until the photo is. */}
      {account?.photo && (
        <Image source={{ uri: account.photo }} style={[styles.photo, circle]} transition={150} cachePolicy="disk" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { position: 'absolute', top: 0, left: 0 },
});
