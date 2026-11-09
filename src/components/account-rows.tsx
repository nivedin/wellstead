import { Image } from 'expo-image';
import { useNetworkState } from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useConfirm } from '@/components/confirm';
import { FormGroup } from '@/components/form';
import { GoogleMark } from '@/components/google-button';
import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import { spacing, useColors } from '@/constants/theme';
import { countUnsent, getAccount, type Account } from '@/db/sync';
import { useQuery } from '@/db/use-query';
import {
  abandonSignIn,
  canSignIn,
  deleteAccount,
  finishSignIn,
  needsChoice,
  signInError,
  signInWithGoogle,
  requestSync,
  signOut,
  useSyncState,
  type Keep,
  type PendingSignIn,
} from '@/lib/account';
import type { DataSummary } from '@/lib/sync-protocol';
import { useNow } from '@/lib/use-now';

type Busy = 'signing-in' | 'restoring' | 'signing-out' | 'deleting';

const busyTitles: Record<Busy, string> = {
  'signing-in': 'Signing In…',
  restoring: 'Restoring…',
  'signing-out': 'Signing Out…',
  deleting: 'Deleting…',
};

/** Settings' account group: Continue with Google, or who's signed in, the last sync and Sign Out. */
export function AccountRows() {
  const db = useSQLiteContext();
  const c = useColors();
  const account = useQuery(getAccount, []);
  const [busy, setBusy] = useState<Busy>();
  const [failed, setFailed] = useState<string>();
  const [choosing, setChoosing] = useState<PendingSignIn>();
  const [choiceOpen, setChoiceOpen] = useState(false);
  const chosen = useRef<Keep | null>(null);
  const [confirm, confirmSheet] = useConfirm();

  if (account === undefined || (!account && !canSignIn)) return null;

  const run = async (state: Busy, task: () => Promise<void>) => {
    setFailed(undefined);
    setBusy(state);
    try {
      await task();
    } catch (error) {
      setFailed(signInError(error));
    } finally {
      setBusy(undefined);
    }
  };

  const signIn = () =>
    run('signing-in', async () => {
      const pending = await signInWithGoogle(db);
      if (!pending) return;
      if (needsChoice(pending)) {
        chosen.current = null;
        setChoosing(pending);
        setChoiceOpen(true);
        return;
      }
      setBusy('restoring');
      await finishSignIn(db, pending);
    });

  const choose = (keep: Keep) => {
    chosen.current = keep;
    setChoiceOpen(false);
  };

  // Runs once the choice sheet is gone, so a confirmation can take its place.
  const afterChoice = async () => {
    const pending = choosing!;
    const keep = chosen.current;
    setChoosing(undefined);
    const replaced = {
      phone: `Replace your account’s ${describe(pending.data)} with this phone’s?`,
      account: `Replace this phone’s ${describe(pending.local)} with your account’s?`,
    };
    const confirmed =
      keep === 'both' || (keep !== null && (await confirm({ title: replaced[keep], action: 'Replace' })));
    if (!confirmed) {
      abandonSignIn(pending);
      return;
    }
    run('restoring', () => finishSignIn(db, pending, keep!));
  };

  // Sends what's waiting first, so the one question asked is the right one.
  const leave = () =>
    run('signing-out', async () => {
      await requestSync(db);
      const unsent = await countUnsent(db);
      const title =
        unsent === 0
          ? 'Sign out? Your data stays in your account.'
          : `${unsent === 1 ? '1 change hasn’t' : `${unsent} changes haven’t`} synced. Sign out and lose ${unsent === 1 ? 'it' : 'them'}?`;
      if (await confirm({ title, action: 'Sign Out' })) await signOut(db, { discard: true });
    });

  return (
    <View style={styles.wrap}>
      <FormGroup>
        {account ? (
          <>
            <Profile account={account} />
            <SyncRow account={account} />
            <Pressable accessibilityRole="button" disabled={busy !== undefined} onPress={leave}>
              {({ pressed }) => (
                <View style={[styles.row, styles.separator, { borderTopColor: c.separator, opacity: pressed ? 0.6 : 1 }]}>
                  <Text style={[styles.label, { color: c.destructive }]}>
                    {busy ? busyTitles[busy] : 'Sign Out'}
                  </Text>
                  {busy && <ActivityIndicator color={c.textSecondary} />}
                </View>
              )}
            </Pressable>
          </>
        ) : (
          <Pressable accessibilityRole="button" disabled={busy !== undefined} onPress={signIn}>
            {({ pressed }) => (
              <View style={[styles.row, { opacity: pressed ? 0.6 : 1 }]}>
                {busy ? <ActivityIndicator color={c.textSecondary} /> : <GoogleMark size={20} />}
                <Text style={[styles.label, { color: c.text }]}>{busy ? busyTitles[busy] : 'Continue with Google'}</Text>
              </View>
            )}
          </Pressable>
        )}
      </FormGroup>
      {failed && (
        <Animated.Text entering={FadeIn.duration(150)} style={[styles.failed, { color: c.destructive }]}>
          {failed}
        </Animated.Text>
      )}

      <Sheet visible={choiceOpen} onClose={() => setChoiceOpen(false)} onClosed={afterChoice} title="Keep Which Data?">
        {choosing && (
          <SheetGroup>
            <SheetRow title="Both" icon={{ ios: 'arrow.triangle.merge', android: 'merge' }} onPress={() => choose('both')} />
            <SheetRow
              title="This Phone"
              value={describe(choosing.local)}
              icon={{ ios: 'iphone', android: 'smartphone' }}
              separator
              onPress={() => choose('phone')}
            />
            <SheetRow
              title="Your Account"
              value={describe(choosing.data)}
              icon={{ ios: 'person.crop.circle', android: 'account_circle' }}
              separator
              onPress={() => choose('account')}
            />
          </SheetGroup>
        )}
      </Sheet>
      {confirmSheet}
    </View>
  );
}

function Profile({ account }: { account: Account }) {
  const c = useColors();
  return (
    <View style={[styles.row, styles.profile]}>
      {account.photo ? (
        <Image source={{ uri: account.photo }} style={styles.avatar} transition={150} cachePolicy="disk" />
      ) : (
        <View style={[styles.avatar, { backgroundColor: c.accentTint }]}>
          <Text style={[styles.avatarInitial, { color: c.accent }]}>{(account.name || account.email)[0]?.toUpperCase()}</Text>
        </View>
      )}
      <View style={styles.who}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {account.name || account.email}
        </Text>
        {account.name !== '' && (
          <Text style={[styles.email, { color: c.textSecondary }]} numberOfLines={1}>
            {account.email}
          </Text>
        )}
      </View>
    </View>
  );
}

function SyncRow({ account }: { account: Account }) {
  const c = useColors();
  const now = useNow(true, 30_000);
  const { syncing, failed } = useSyncState();
  const online = useNetworkState().isInternetReachable !== false;
  const unsent = useQuery(countUnsent, []) ?? 0;
  const waiting = `${unsent} ${unsent === 1 ? 'change' : 'changes'} waiting`;
  const value = syncing
    ? 'Syncing…'
    : !online
      ? unsent > 0
        ? `Offline · ${waiting}`
        : 'Offline'
      : failed
        ? unsent > 0
          ? waiting
          : 'Couldn’t sync'
        : account.synced_at === null
          ? 'Not yet'
          : `Synced ${ago(account.synced_at, now)}`;
  return (
    <View style={[styles.row, styles.separator, { borderTopColor: c.separator }]}>
      <Text style={[styles.label, { color: c.text }]}>Sync</Text>
      <Text style={[styles.value, { color: c.textSecondary }]}>{value}</Text>
    </View>
  );
}

/** Settings' last group, kept away from the everyday rows. */
export function DeleteAccountRow() {
  const db = useSQLiteContext();
  const c = useColors();
  const account = useQuery(getAccount, []);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [confirm, confirmSheet] = useConfirm();
  if (!account) return null;

  const remove = async () => {
    const title = 'Delete account? This phone keeps its data.';
    if (!(await confirm({ title, action: 'Delete Account' }))) return;
    setFailed(undefined);
    setDeleting(true);
    try {
      await deleteAccount(db);
    } catch (error) {
      setFailed(signInError(error) === 'No internet connection' ? 'No internet connection' : 'Couldn’t delete. Try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <FormGroup>
        <Pressable accessibilityRole="button" disabled={deleting} onPress={remove}>
          {({ pressed }) => (
            <View style={[styles.row, { opacity: pressed ? 0.6 : 1 }]}>
              <Text style={[styles.label, { color: c.destructive }]}>{deleting ? 'Deleting…' : 'Delete Account'}</Text>
              {deleting && <ActivityIndicator color={c.textSecondary} />}
            </View>
          )}
        </Pressable>
      </FormGroup>
      {failed && <Text style={[styles.failed, { color: c.destructive }]}>{failed}</Text>}
      {confirmSheet}
    </View>
  );
}

/** "12 workouts, 3 templates": the first two kinds there are. */
function describe(d: DataSummary): string {
  const parts = [
    [d.workouts, 'workout'],
    [d.templates, 'template'],
    [d.weigh_ins, 'weigh-in'],
    [d.drinks, 'drink'],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .slice(0, 2)
    .map(([n, noun]) => `${n} ${noun}${n === 1 ? '' : 's'}`)
    .join(', ');
}

function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, minHeight: 48, paddingHorizontal: spacing.md },
  separator: { borderTopWidth: StyleSheet.hairlineWidth },
  profile: { paddingVertical: spacing.sm + 4 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 20, fontWeight: '700' },
  who: { flex: 1, gap: 2 },
  name: { fontSize: 17, fontWeight: '600' },
  email: { fontSize: 15 },
  label: { flex: 1, fontSize: 17 },
  value: { fontSize: 17 },
  failed: { fontSize: 13, fontWeight: '500', marginLeft: spacing.md },
});
