import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text } from 'react-native';

import { heartReads } from '@/components/ai-consent';
import { FormCard, FormSwitch } from '@/components/form';
import { usePaper } from '@/components/one/paper';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { words } from '@/components/tabs/parts';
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
        <FormCard
          style={styles.first}
          foot={<Text style={[words.small, styles.reads, { color: paper.dim }]}>{aiReads}</Text>}>
          <FormSwitch
            icon={{ ios: 'checkmark.shield.fill', android: 'verified_user', filled: true }}
            label="Always Allow"
            value={settings.ai_allow}
            onChange={(on) => updateSetting(db, 'ai_allow', on)}
          />
          <FormSwitch
            icon={{ ios: 'heart.fill', android: 'favorite', filled: true }}
            label="Heart Rate"
            detail={heartReads}
            value={settings.ai_heart}
            onChange={(on) => updateSetting(db, 'ai_heart', on)}
          />
        </FormCard>
      </PageScroll>
    </Page>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 22 },
  reads: { marginTop: 12, marginHorizontal: 16 },
});
