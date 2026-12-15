import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useNetworkState } from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppleButton } from '@/components/apple-button';
import { useConfirm } from '@/components/confirm';
import { FormError, FormGroup } from '@/components/form';
import { GoogleButton, GoogleMark } from '@/components/google-button';
import { Icon } from '@/components/icon';
import { LegalNotice } from '@/components/legal';
import { Sheet, SheetButton, SheetGroup, SheetRow } from '@/components/sheet';
import { radius, spacing, useColors } from '@/constants/theme';
import { countUnsent, getAccount, localSummary, type Account } from '@/db/sync';
import { accountTables, useQuery } from '@/db/use-query';
import {
  abandonSignIn,
  addable,
  ApiError,
  canSignIn,
  deleteAccount,
  finishSignIn,
  linkIdentity,
  needsChoice,
  refreshAccount,
  removable,
  requestSync,
  signIn,
  signInError,
  signInProviders,
  signOut,
  switchAccount,
  unlinkIdentity,
  useSyncState,
  type Keep,
  type PendingSignIn,
} from '@/lib/account';
import { usePlus } from '@/lib/plus';
import { canBuy, storeName } from '@/lib/store';
import { hasData, type DataSummary, type Identity, type Provider } from '@/lib/sync-protocol';
import { useNow } from '@/lib/use-now';

type Busy = 'signing-in' | 'restoring' | 'signing-out' | 'deleting';

const busyTitles: Record<Busy, string> = {
  'signing-in': 'Signing In…',
  restoring: 'Restoring…',
  'signing-out': 'Signing Out…',
  deleting: 'Deleting…',
};

/** How each way into an account is named in Settings, as Apple's guidelines word Apple's. */
const identityTitles: Record<Provider, string> = {
  apple: 'Sign in with Apple',
  google: 'Sign in with Google',
};

/**
 * Settings' account groups: the sign-in buttons, or who's signed in, the last sync and Sign Out,
 * then the ways into the account and the buttons to add another.
 */
export function AccountRows() {
  const db = useSQLiteContext();
  const c = useColors();
  const account = useQuery(getAccount, [], { tables: accountTables });
  const online = useNetworkState().isInternetReachable !== false;
  const [busy, setBusy] = useState<Busy>();
  // Which sign-in button was pressed: it shows the wait.
  const [via, setVia] = useState<Provider>();
  const [failed, setFailed] = useState<string>();
  const [choosing, setChoosing] = useState<PendingSignIn>();
  const [choiceOpen, setChoiceOpen] = useState(false);
  const chosen = useRef<Keep | null>(null);
  const [confirm, confirmSheet] = useConfirm();
  const [askWhere, signOutSheet] = useSignOutSheet();
  const signedIn = !!account;

  // Another phone may have added or removed a way in since.
  useEffect(() => {
    if (signedIn && online) refreshAccount(db);
  }, [db, signedIn, online]);

  if (account === undefined || (!account && !canSignIn)) return null;

  const run = async (state: Busy, task: () => Promise<void>, otherwise?: string) => {
    setFailed(undefined);
    setBusy(state);
    try {
      await task();
    } catch (error) {
      setFailed(signInError(error, otherwise));
    } finally {
      setBusy(undefined);
    }
  };

  const startSignIn = (provider: Provider) => {
    setVia(provider);
    return run('signing-in', async () => {
      const pending = await signIn(db, provider);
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
  };

  /**
   * After adding a way in that's another account's, which has data: signs in to that one instead,
   * its data taking this phone's place. What's waiting is sent to this account first.
   */
  const switchTo = async (provider: Provider) => {
    if (!(await confirm({ title: 'Switch to that account?', action: 'Switch', destructive: false }))) return;
    setVia(provider);
    await run('signing-in', async () => {
      await requestSync(db);
      const unsent = await countUnsent(db);
      const lose = `Lose ${unsent} unsynced ${unsent === 1 ? 'change' : 'changes'}?`;
      if (unsent > 0 && !(await confirm({ title: lose, action: 'Switch' }))) return;
      await switchAccount(db, provider);
    });
  };

  const choose = (keep: Keep) => {
    chosen.current = keep;
    setChoiceOpen(false);
  };

  // Runs once the choice sheet is gone, so a confirmation can take its place.
  const afterChoice = async () => {
    const pending = choosing!;
    const keep = chosen.current;
    setChoosing(undefined);
    // The choice's rows have already said what each side holds.
    const replaced = { phone: 'Replace your account’s data?', account: 'Replace this phone’s data?' };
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
    run(
      'signing-out',
      async () => {
        await requestSync(db);
        const unsent = await countUnsent(db);
        const title = unsent === 0 ? 'Sign out?' : `Lose ${unsent} unsynced ${unsent === 1 ? 'change' : 'changes'}?`;
        const where = await askWhere(title);
        if (where) await signOut(db, { discard: true, everywhere: where === 'everywhere' });
      },
      'Couldn’t sign out. Try again.',
    );

  return (
    <View>
      {!account && process.env.EXPO_OS === 'ios' ? (
        <View>
          <SignInButtons
            busy={busy !== undefined ? via : undefined}
            onPress={(provider) => busy === undefined && startSignIn(provider)}
          />
          {failed && (
            <Text accessibilityLiveRegion="polite" style={[styles.legal, { color: c.destructive }]}>
              {failed}
            </Text>
          )}
          <LegalNotice style={styles.legal} />
        </View>
      ) : (
        <View>
          <FormGroup>
            {account ? (
              <>
                <Profile account={account} />
                <SyncRow account={account} />
                <Pressable accessibilityRole="button" disabled={busy !== undefined} onPress={leave}>
                  {({ pressed }) => (
                    <View
                      style={[
                        styles.row,
                        styles.separator,
                        { borderTopColor: c.separator, opacity: pressed ? 0.6 : 1 },
                      ]}>
                      <Text style={[styles.label, { color: c.destructive }]}>
                        {busy ? busyTitles[busy] : 'Sign Out'}
                      </Text>
                      {busy && <ActivityIndicator color={c.textSecondary} />}
                    </View>
                  )}
                </Pressable>
              </>
            ) : (
              <Pressable accessibilityRole="button" disabled={busy !== undefined} onPress={() => startSignIn('google')}>
                {({ pressed }) => (
                  <View style={[styles.row, { opacity: pressed ? 0.6 : 1 }]}>
                    {busy ? <ActivityIndicator color={c.textSecondary} /> : <GoogleMark size={20} />}
                    <Text style={[styles.label, { color: c.text }]}>
                      {busy ? busyTitles[busy] : 'Continue with Google'}
                    </Text>
                  </View>
                )}
              </Pressable>
            )}
            {failed && <FormError text={failed} />}
          </FormGroup>
          {!account && <LegalNotice style={styles.legal} />}
        </View>
      )}
      {account && (
        <IdentityRows account={account} disabled={busy !== undefined} onInUse={switchTo} style={styles.below} />
      )}

      <Sheet visible={choiceOpen} onClose={() => setChoiceOpen(false)} onClosed={afterChoice} title="Keep Which Data?">
        {choosing && (
          <SheetGroup>
            <SheetRow
              title="Both"
              icon={{ ios: 'arrow.triangle.merge', android: 'merge' }}
              onPress={() => choose('both')}
            />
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
      {signOutSheet}
    </View>
  );
}

/**
 * Apple's and Google's own buttons, for each this phone signs in with and `only` allows. Apple's is
 * as tall as Google's, which grows with the text size. `busy` is the one that's waiting.
 */
function SignInButtons({
  busy,
  only = signInProviders,
  onPress,
}: {
  busy?: Provider;
  only?: Provider[];
  onPress: (provider: Provider) => void;
}) {
  const [googleHeight, setGoogleHeight] = useState(0);
  const shown = signInProviders.filter((provider) => only.includes(provider));
  if (shown.length === 0) return null;
  return (
    <View style={styles.buttons}>
      {shown.map((provider) =>
        provider === 'apple' ? (
          <AppleButton
            key={provider}
            height={Math.max(MIN_BUTTON, googleHeight)}
            busy={busy === 'apple'}
            onPress={() => onPress('apple')}
          />
        ) : (
          <GoogleButton
            key={provider}
            busy={busy === 'google'}
            onLayout={(event) => setGoogleHeight(event.nativeEvent.layout.height)}
            onPress={() => onPress('google')}
          />
        ),
      )}
    </View>
  );
}

/** The least height of a sign-in button: Google's own, before a larger text size grows it. */
const MIN_BUTTON = 50;

/**
 * The ways into the account, each with its email, and buttons to add the ones it hasn't got.
 * Shown where there's something to see: an Apple identity, whose relay address someone may need to
 * find, two of them, or one to add. A Google-only account on Android shows nothing.
 */
function IdentityRows({
  account,
  disabled,
  onInUse,
  style,
}: {
  account: Account;
  disabled: boolean;
  onInUse: (provider: Provider) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const db = useSQLiteContext();
  const c = useColors();
  const [changing, setChanging] = useState<{ provider: Provider; removing: boolean }>();
  const [failed, setFailed] = useState<string>();
  const [confirm, confirmSheet] = useConfirm();
  const { identities } = account;
  const linked = new Set(identities.map((identity) => identity.provider));
  const toAdd = addable(identities, signInProviders);
  if (!linked.has('apple') && identities.length < 2 && toAdd.length === 0) return null;

  const add = async (provider: Provider) => {
    if (disabled || changing) return;
    setFailed(undefined);
    setChanging({ provider, removing: false });
    let inUse = false;
    try {
      await linkIdentity(db, provider);
    } catch (error) {
      inUse = error instanceof ApiError && error.code === 'in_use';
      if (!inUse) setFailed(signInError(error, 'Couldn’t add. Try again.'));
    } finally {
      setChanging(undefined);
    }
    if (inUse) onInUse(provider);
  };

  const remove = async (identity: Identity) => {
    const title = `Remove ${identityTitles[identity.provider]}?`;
    if (!(await confirm({ title, action: 'Remove' }))) return;
    setFailed(undefined);
    setChanging({ provider: identity.provider, removing: true });
    try {
      await unlinkIdentity(db, identity.provider);
    } catch (error) {
      setFailed(signInError(error, 'Couldn’t remove. Try again.'));
    } finally {
      setChanging(undefined);
    }
  };

  return (
    <View style={[styles.identities, style]}>
      {identities.length > 0 && (
        <FormGroup>
          {identities.map((identity, at) => {
            const removing = changing?.removing && changing.provider === identity.provider;
            const canRemove = removable(identities, identity, signInProviders);
            return (
              <Pressable
                key={identity.provider}
                accessibilityRole={canRemove ? 'button' : undefined}
                disabled={!canRemove || disabled || changing !== undefined}
                onPress={() => remove(identity)}>
                {({ pressed }) => (
                  <View
                    style={[
                      styles.row,
                      at > 0 && styles.separator,
                      { borderTopColor: c.separator, opacity: pressed ? 0.6 : 1 },
                    ]}>
                    <Text style={[styles.identityTitle, { color: removing ? c.destructive : c.text }]}>
                      {removing ? 'Removing…' : identityTitles[identity.provider]}
                    </Text>
                    {removing ? (
                      <ActivityIndicator color={c.textSecondary} style={styles.end} />
                    ) : (
                      <Text style={[styles.identityEmail, { color: c.textSecondary }]} numberOfLines={1}>
                        {identity.email}
                      </Text>
                    )}
                  </View>
                )}
              </Pressable>
            );
          })}
          {failed && <FormError text={failed} />}
        </FormGroup>
      )}
      <SignInButtons only={toAdd} busy={changing && !changing.removing ? changing.provider : undefined} onPress={add} />
      {confirmSheet}
    </View>
  );
}

/** Signing out of this phone alone, or of every phone the account is on. */
type Where = 'here' | 'everywhere';

/**
 * Asks which sign-out is meant, under `title`. Render the returned element; asking resolves once
 * the sheet has closed, with null if it was backed out of.
 */
function useSignOutSheet(): [(title: string) => Promise<Where | null>, ReactElement] {
  const [request, setRequest] = useState<{ title: string; resolve: (where: Where | null) => void }>();
  const [open, setOpen] = useState(false);
  const chosen = useRef<Where | null>(null);

  const ask = (title: string) =>
    new Promise<Where | null>((resolve) => {
      chosen.current = null;
      setRequest({ title, resolve });
      setOpen(true);
    });

  const choose = (where: Where) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    chosen.current = where;
    setOpen(false);
  };

  const element = (
    <Sheet
      visible={open}
      onClose={() => setOpen(false)}
      onClosed={() => request?.resolve(chosen.current)}
      title={request?.title}>
      <SheetButton title="Sign Out" tone="destructive" onPress={() => choose('here')} />
      <SheetButton title="Sign Out Everywhere" tone="destructive" onPress={() => choose('everywhere')} />
      <SheetButton title="Cancel" tone="cancel" onPress={() => setOpen(false)} />
    </Sheet>
  );

  return [ask, element];
}

function Profile({ account }: { account: Account }) {
  const c = useColors();
  const initial = (account.name || account.email)[0]?.toUpperCase();
  return (
    <View style={[styles.row, styles.profile]}>
      {account.photo ? (
        <Image
          source={{ uri: account.photo }}
          // The circle is there from the start, and the photo fades into it.
          style={[styles.avatar, { backgroundColor: c.accentTint }]}
          transition={150}
          cachePolicy="disk"
        />
      ) : (
        <View style={[styles.avatar, { backgroundColor: c.accentTint }]}>
          {initial ? (
            <Text style={[styles.avatarInitial, { color: c.accent }]}>{initial}</Text>
          ) : (
            <Icon ios="person.fill" android="person" size={24} color={c.accent} />
          )}
        </View>
      )}
      <View style={styles.who}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {account.name || account.email || 'Signed In'}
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
  const unsent = useQuery(countUnsent, [], { tables: accountTables }) ?? 0;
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
  const account = useQuery(getAccount, [], { tables: accountTables });
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [confirm, confirmSheet] = useConfirm();
  const plus = usePlus();
  if (!account) return null;

  const remove = async () => {
    // What the account holds goes with it, though this phone keeps its own copy.
    const held = await localSummary(db);
    const asked = hasData(held) ? `Delete account and its ${describe(held)}?` : 'Delete account?';
    // The store bills on whatever happens to the account, so it's said wherever the account is deleted from.
    const plan = plus?.plus;
    const cancel = canBuy && plan?.store === storeName ? 'in Manage Subscription' : 'where you bought it';
    const title = plan?.renews ? `${asked} Plus keeps renewing until you cancel it ${cancel}.` : asked;
    if (!(await confirm({ title, action: 'Delete Account', slide: true }))) return;
    setFailed(undefined);
    setDeleting(true);
    try {
      // Backing out of Apple's sheet on iPhone leaves the account as it was.
      await deleteAccount(db);
    } catch (error) {
      setFailed(
        signInError(error) === 'No internet connection' ? 'No internet connection' : 'Couldn’t delete. Try again.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <View>
      <FormGroup>
        <Pressable accessibilityRole="button" disabled={deleting} onPress={remove}>
          {({ pressed }) => (
            <View style={[styles.row, { opacity: pressed ? 0.6 : 1 }]}>
              <Text style={[styles.label, { color: c.destructive }]}>{deleting ? 'Deleting…' : 'Delete Account'}</Text>
              {deleting && <ActivityIndicator color={c.textSecondary} />}
            </View>
          )}
        </Pressable>
        {failed && <FormError text={failed} />}
      </FormGroup>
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
  // As far below the group above as Settings' groups are apart.
  below: { marginTop: spacing.lg },
  identities: { gap: spacing.sm + 4 },
  buttons: { gap: spacing.sm },
  // The title stays whole, and a long relay address is cut short instead.
  identityTitle: { fontSize: 17 },
  identityEmail: { flex: 1, fontSize: 17, textAlign: 'right' },
  end: { marginLeft: 'auto' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  separator: { borderTopWidth: StyleSheet.hairlineWidth },
  legal: { textAlign: 'left', paddingHorizontal: spacing.md, marginTop: spacing.sm },
  profile: { paddingVertical: spacing.sm + 4 },
  avatar: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 20, fontWeight: '700' },
  who: { flex: 1, gap: 2 },
  name: { fontSize: 17, fontWeight: '600' },
  email: { fontSize: 15 },
  label: { flex: 1, fontSize: 17 },
  value: { fontSize: 17 },
});
