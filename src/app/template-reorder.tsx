import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type Animated from 'react-native-reanimated';

import { GoButton } from '@/components/one/controls';
import { Page, PageHeading, PageScroll, usePage } from '@/components/page/page';
import { Grip, REORDER_ROW, ReorderArea, ReorderHandle, ReorderName } from '@/components/reorder';
import { EDGE } from '@/components/tabs/parts';
import { listTemplates, reorderTemplates, type TemplateSummary } from '@/db/templates';
import { useQuery } from '@/db/use-query';

const TITLE = 'Reorder';

/** The templates of the folder in `?folder=`, or all of them, each dragged into place. */
export default function TemplateReorderScreen() {
  const { folder } = useLocalSearchParams<{ folder?: string }>();
  const templates = useQuery(listTemplates, []);
  return (
    <Page over leave="close" title={TITLE} foot={<GoButton kind="done" title="Done" onPress={() => router.back()} />}>
      {templates && <Names templates={templates.filter((t) => !folder || t.folder_id === folder)} />}
    </Page>
  );
}

function Names({ templates }: { templates: TemplateSummary[] }) {
  const db = useSQLiteContext();
  const { bar, footed, scroll } = usePage();
  const scroller = useRef<Animated.ScrollView>(null);
  // The order as last dropped, shown at once and not when the database has answered.
  const [dropped, setDropped] = useState<string[]>([]);
  const place = new Map(dropped.map((id, i) => [id, i]));
  const shown = [...templates].sort(
    (a, b) => (place.get(a.id) ?? dropped.length) - (place.get(b.id) ?? dropped.length),
  );

  const move = (id: string, to: number) => {
    const ids = shown.map((t) => t.id).filter((each) => each !== id);
    ids.splice(to, 0, id);
    setDropped(ids);
    reorderTemplates(db, ids);
  };

  return (
    <ReorderArea
      names
      items={shown.map((t) => ({ id: t.id, title: t.name }))}
      onMove={move}
      room={{ top: bar, bottom: footed }}
      onScrolled={(by) => scroller.current?.scrollTo({ y: Math.max(0, scroll.get() + by), animated: false })}>
      <PageScroll ref={scroller}>
        <PageHeading title={TITLE} style={styles.heading} />
        {shown.map((t, index) => (
          <ReorderHandle key={t.id} index={index}>
            <View
              accessible
              accessibilityLabel={t.name}
              // Dragging isn't something a screen reader can do.
              accessibilityActions={[
                ...(index > 0 ? [{ name: 'up', label: 'Move Up' }] : []),
                ...(index < shown.length - 1 ? [{ name: 'down', label: 'Move Down' }] : []),
              ]}
              onAccessibilityAction={(e) => move(t.id, e.nativeEvent.actionName === 'up' ? index - 1 : index + 1)}
              style={styles.row}>
              <ReorderName title={t.name} />
              <ReorderHandle now index={index} style={styles.grip}>
                <Grip />
              </ReorderHandle>
            </View>
          </ReorderHandle>
        ))}
      </PageScroll>
    </ReorderArea>
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: 20 },
  row: { height: REORDER_ROW, paddingLeft: EDGE, flexDirection: 'row', alignItems: 'center', gap: 12 },
  // As high as its row, and out to the edge of the screen.
  grip: { height: REORDER_ROW, paddingLeft: 12, marginLeft: -12, paddingRight: EDGE, justifyContent: 'center' },
});
