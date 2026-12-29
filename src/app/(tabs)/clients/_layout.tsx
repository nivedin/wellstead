import { TabStack } from '@/components/tab-stack';
import { WithoutBar } from '@/components/workout-bar';

// A client's page opens with the list underneath, so back leads to it.
export const unstable_settings = { anchor: 'index' };

export default function ClientsLayout() {
  return (
    <WithoutBar>
      <TabStack />
    </WithoutBar>
  );
}
