import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';

import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Mass } from '@/components/page/mass';
import { Page, PageHeading, useAtTop, usePage } from '@/components/page/page';
import { EDGE, Meter, words } from '@/components/tabs/parts';
import { fadeIn } from '@/lib/motion';

export function ImportReading({ name }: { name?: string }) {
  return (
    <Page over leave="close" title="Import">
      <Head title="Import" name={name} />
      {/* A small file is read before there'd be anything to wait for. */}
      <Animated.View entering={fadeIn(200).delay(300)} style={styles.wait}>
        <Spinner />
      </Animated.View>
    </Page>
  );
}

function Spinner() {
  const paper = usePaper();
  return <ActivityIndicator accessibilityLabel="Reading file" color={paper.dim} />;
}

type CountProps = {
  done: number;
  total: number;
  /** They're all in: how to see them. */
  onHistory?: () => void;
};

/** The workouts as they're brought in, counted, and what that came to. */
export function ImportCount({ done, total, onHistory }: CountProps) {
  const said = {
    figure: done.toLocaleString(),
    unit: onHistory ? (done === 1 ? 'workout' : 'workouts') : `of ${total.toLocaleString()}`,
  };
  const longest = total.toLocaleString();
  return (
    <Page
      over
      // It can't be left in the middle of this.
      leave={onHistory ? 'close' : null}
      title="Import"
      foot={onHistory && <GoButton kind="history" title="View History" onPress={onHistory} />}>
      <Head title={onHistory ? 'Imported' : 'Importing'} />
      <Mass
        shown={said}
        readings={[
          { figure: longest, unit: `of ${longest}` },
          { figure: longest, unit: 'workouts' },
        ]}
        style={styles.count}
      />
      <Meter share={total ? done / total : 0} style={styles.meter} />
    </Page>
  );
}

type ProblemProps = { title: string; name?: string; action: string; onAction: () => void };

/** Nothing to import, or it failed: says which, and offers the way on. */
export function ImportProblem({ title, name, action, onAction }: ProblemProps) {
  return (
    <Page over leave="close" title="Import" foot={<GoButton kind={action} title={action} onPress={onAction} />}>
      <Head title={title} name={name} />
    </Page>
  );
}

function Head({ title, name }: { title: string; name?: string }) {
  const paper = usePaper();
  const { heading } = usePage();
  useAtTop();
  return (
    <PageHeading title={title} style={{ paddingTop: heading }}>
      {name && (
        <Text numberOfLines={2} style={[words.text, styles.name, { color: paper.dim }]}>
          {name}
        </Text>
      )}
    </PageHeading>
  );
}

const styles = StyleSheet.create({
  name: { marginTop: 4 },
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 120 },
  count: { marginTop: 20 },
  meter: { marginTop: 40, marginHorizontal: EDGE },
});
