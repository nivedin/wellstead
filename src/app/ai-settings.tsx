import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text } from 'react-native';

import { heartReads } from '@/components/ai-consent';
import { FormGroup, FormSwitch } from '@/components/form';
import { usePaper } from '@/components/one/paper';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { EDGE, words } from '@/components/tabs/parts';
import { updateSetting } from '@/db/settings';
import { useSettings } from '@/db/use-query';
import { aiReads } from '@/lib/ai';

/** What Claude may read without asking, and whether that takes in heart rate. */
export default function AiSettingsScreen() {
  const db = useSQLiteContext();
  const paper = usePaper();
  const settings = useSettings();
  if (!settings) return null;
  return (
    <Page over leave="close" title="AI">
      <PageScroll>
        <PageHeading title="AI" />
        <FormGroup style={styles.first}>
          <FormSwitch
            label="Always Allow"
            value={settings.ai_allow}
            onChange={(on) => updateSetting(db, 'ai_allow', on)}
          />
          <FormSwitch
            label="Heart Rate"
            detail={heartReads}
            value={settings.ai_heart}
            onChange={(on) => updateSetting(db, 'ai_heart', on)}
          />
        </FormGroup>
        <Text style={[words.text, styles.reads, { color: paper.dim }]}>{aiReads}</Text>
      </PageScroll>
    </Page>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 14 },
  reads: { marginTop: 24, paddingHorizontal: EDGE },
});
