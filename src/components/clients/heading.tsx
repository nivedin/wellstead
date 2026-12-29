import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { faceAs, HEAD, nameAs } from '@/components/clients/carry';
import { Face } from '@/components/clients/face';
import { Glides } from '@/components/glide/glide';
import { PageHeading } from '@/components/page/page';
import { EDGE } from '@/components/tabs/parts';
import type { Client } from '@/db/clients';

type Props = {
  client: Pick<Client, 'id' | 'name'>;
  /** They're training now. */
  lit?: boolean;
  /** Said more quietly under it. */
  children?: ReactNode;
};

/** Whose page it is: their face, their name, and a line under that. */
export function ClientHeading({ client: { id, name }, lit, children }: Props) {
  return (
    <View style={styles.heading}>
      <Glides as={faceAs(id)}>
        <Face name={name} size={HEAD.face} lit={lit} />
      </Glides>
      <PageHeading title={name} as={nameAs(id)} style={styles.said}>
        {children}
      </PageHeading>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: HEAD.gap, paddingHorizontal: EDGE, minHeight: HEAD.face },
  said: { flex: 1, paddingHorizontal: 0 },
});
