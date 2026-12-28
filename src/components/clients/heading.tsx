import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Face } from '@/components/clients/face';
import { PageHeading } from '@/components/page/page';
import { EDGE } from '@/components/tabs/parts';

type Props = {
  name: string;
  /** They're training now. */
  lit?: boolean;
  /** Said more quietly under it. */
  children?: ReactNode;
};

/** Whose page it is: their face, their name, and a line under that. */
export function ClientHeading({ name, lit, children }: Props) {
  return (
    <View style={styles.heading}>
      <Face name={name} size={64} lit={lit} />
      <PageHeading title={name} style={styles.said}>
        {children}
      </PageHeading>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: EDGE, minHeight: 64 },
  said: { flex: 1, paddingHorizontal: 0 },
});
