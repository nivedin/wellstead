import * as Haptics from 'expo-haptics';
import { useNetworkState } from 'expo-network';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppleButton, AppleMark } from '@/components/apple-button';
import { Avatar } from '@/components/avatar';
import { Question, useConfirm } from '@/components/confirm';
import { FormCard, FormError, FormLine, FormRow, Labelled, type Mark } from '@/components/form';
import { GoogleButton, GoogleMark } from '@/components/google-button';
import { Icon } from '@/components/icon';
import { LegalNotice } from '@/components/legal';
import { usePaper } from '@/components/one/paper';
import { Sheet, SheetButton, SheetGroup, SheetRow } from '@/components/sheet';
import { EDGE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { listClients } from '@/db/clients';
import { countUnsent, getAccount, localSummary, type Account } from '@/db/sync';
import { useDb } from '@/db/use-db';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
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

type Busy = 'signing-in' | 'restoring';

const busyTitles: Record<Busy, string> = {
  'signing-in': 'Signing In…',
  restoring: 'Restoring…',
};

/** Whose each way into an account is. Apple's is called Sign in with Apple, whole. */
const owners: Record<Provider, string> = { apple: 'Apple', google: 'Google' };

/**
 * The top of Settings: the sign-in buttons, or who's signed in, when that was last synced, and the ways into the
 * account, with one to add another.
 */
export function AccountRows() {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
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

  return (
    <View>
      {account ? (
        <FormCard style={styles.first}>
          <Profile account={account} />
          <IdentityRows account={account} busy={busy && via ? { via, title: busyTitles[busy] } : undefined} onInUse={switchTo} />
          {failed && <FormError text={failed} />}
        </FormCard>
      ) : (
        <View style={styles.signIn}>
          <SignInButtons
            busy={busy !== undefined ? via : undefined}
            onPress={(provider) => busy === undefined && startSignIn(provider)}
          />
          {failed && (
            <Text accessibilityLiveRegion="polite" style={[words.small, styles.failed, { color: c.destructive }]}>
              {failed}
            </Text>
          )}
          <View style={styles.legal}>
            <LegalNotice
              colors={{ text: paper.dim, link: paper.ink }}
              style={[words.small, busy !== undefined && styles.agreed]}
            />
            {/* It can take a while on a new phone. */}
            {busy !== undefined && (
              <Text accessibilityLiveRegion="polite" style={[words.small, styles.doing, { color: paper.dim }]}>
                {busyTitles[busy]}
              </Text>
            )}
          </View>
        </View>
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
              onPress={() => choose('phone')}
            />
            <SheetRow
              title="Your Account"
              value={describe(choosing.data)}
              icon={{ ios: 'person.crop.circle', android: 'account_circle' }}
              onPress={() => choose('account')}
            />
          </SheetGroup>
        )}
      </Sheet>
      {confirmSheet}
    </View>
  );
}

/**
 * Apple's and Google's own buttons, for each this phone signs in with. Apple's is
 * as tall as Google's, which grows with the text size. `busy` is the one that's waiting.
 */
function SignInButtons({ busy, onPress }: { busy?: Provider; onPress: (provider: Provider) => void }) {
  const [googleHeight, setGoogleHeight] = useState(0);
  return (
    <View style={styles.buttons}>
      {signInProviders.map((provider) =>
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
            style={styles.google}
            busy={busy === 'google'}
            onLayout={(event) => setGoogleHeight(event.nativeEvent.layout.height)}
            onPress={() => onPress('google')}
          />
        ),
      )}
    </View>
  );
}

/** The least height of a sign-in button, before a larger text size grows Google's. */
const MIN_BUTTON = 56;

/** The ways into the account, each with its mark and its email, and one to add each it hasn't got. */
function IdentityRows({
  account,
  busy,
  onInUse,
}: {
  account: Account;
  /** What's being done about one of them already, and how that's said. */
  busy?: { via: Provider; title: string };
  onInUse: (provider: Provider) => void;
}) {
  const db = useDb();
  const paper = usePaper();
  const [changing, setChanging] = useState<{ provider: Provider; removing: boolean }>();
  const [failed, setFailed] = useState<string>();
  const [confirm, confirmSheet] = useConfirm();
  const { identities } = account;
  const marks: Record<Provider, Mark> = {
    apple: <AppleMark size={20} color={paper.ink} />,
    google: <GoogleMark size={18} />,
  };

  const add = async (provider: Provider) => {
    if (busy || changing) return;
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

  const remove = async ({ provider }: Identity) => {
    if (!(await confirm({ title: `Remove Sign in with ${owners[provider]}?`, action: 'Remove' }))) return;
    setFailed(undefined);
    setChanging({ provider, removing: true });
    try {
      await unlinkIdentity(db, provider);
    } catch (error) {
      setFailed(signInError(error, 'Couldn’t remove. Try again.'));
    } finally {
      setChanging(undefined);
    }
  };

  return (
    <>
      {identities.map((identity) => {
        const { provider, email } = identity;
        const removing = changing?.removing && changing.provider === provider;
        return (
          <FormLine key={provider} icon={marks[provider]}>
            <Labelled label={`Signed in with ${owners[provider]}`} detail={email} color={paper.ink} />
            {removing ? (
              <ActivityIndicator color={paper.dim} />
            ) : (
              removable(identities, identity, signInProviders) && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove Sign in with ${owners[provider]}`}
                  disabled={busy !== undefined || changing !== undefined}
                  hitSlop={12}
                  onPress={() => remove(identity)}
                  style={({ pressed }) => pressed && styles.pressed}>
                  <Text style={[words.text, { color: paper.dim }]}>Remove</Text>
                </Pressable>
              )
            )}
          </FormLine>
        );
      })}
      {addable(identities, signInProviders).map((provider) => {
        const waits = busy?.via === provider || (changing && !changing.removing && changing.provider === provider);
        return (
          <Pressable
            key={provider}
            accessibilityRole="button"
            accessibilityState={{ busy: waits }}
            disabled={busy !== undefined || changing !== undefined}
            onPress={() => add(provider)}
            style={({ pressed }) => pressed && styles.pressed}>
            <FormLine icon={marks[provider]}>
              <Labelled
                label={busy?.via === provider ? busy.title : `Add Sign in with ${owners[provider]}`}
                color={paper.ink}
              />
              {waits ? (
                <ActivityIndicator color={paper.dim} />
              ) : (
                <Icon ios="plus" android="add" size={17} weight="semibold" color={paper.faint} />
              )}
            </FormLine>
          </Pressable>
        );
      })}
      {failed && <FormError text={failed} />}
      {confirmSheet}
    </>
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
      heading={request && <Question title={request.title} />}>
      <SheetButton title="Sign Out" tone="accent" onPress={() => choose('here')} />
      <SheetButton title="Sign Out Everywhere" tone="quiet" onPress={() => choose('everywhere')} />
      <SheetButton title="Cancel" tone="cancel" onPress={() => setOpen(false)} />
    </Sheet>
  );

  return [ask, element];
}

/** Who's signed in, and how what's on this phone stands with the account. */
function Profile({ account }: { account: Account }) {
  const paper = usePaper();
  const settings = useSettings();
  const now = useNow(true, 30_000);
  const { syncing, failed } = useSyncState();
  const online = useNetworkState().isInternetReachable !== false;
  const unsent = useQuery(countUnsent, [], { tables: accountTables }) ?? 0;
  const waiting = unsent > 0 && `${unsent} ${unsent === 1 ? 'change' : 'changes'} waiting`;
  const synced = syncing
    ? 'Syncing…'
    : !online
      ? ['Offline', waiting].filter(Boolean).join(' · ')
      : failed
        ? waiting || 'Couldn’t sync'
        : account.synced_at === null
          ? 'Not synced yet'
          : `Synced ${ago(account.synced_at, now)}`;
  return (
    <View accessible style={styles.profile}>
      <Avatar size={52} />
      <View style={styles.who}>
        <Text style={[styles.name, { color: paper.ink }]} numberOfLines={1}>
          {settings?.name || account.name || account.email || 'Signed In'}
        </Text>
        <Text style={[words.small, { color: paper.dim }]}>{synced}</Text>
      </View>
    </View>
  );
}

/** The end of Settings: signing out, in red with the account that's left, and under that deleting it. */
export function LeaveRows() {
  const account = useQuery(getAccount, [], { tables: accountTables });
  if (!account) return null;
  return (
    <>
      <SignOutRow account={account} />
      <DeleteAccount />
    </>
  );
}

function SignOutRow({ account }: { account: Account }) {
  const db = useDb();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [askWhere, signOutSheet] = useSignOutSheet();

  // Sends what's waiting first, so the one question asked is the right one.
  const leave = async () => {
    setFailed(undefined);
    setLeaving(true);
    try {
      await requestSync(db);
      const unsent = await countUnsent(db);
      // A trainer's clients are on this phone only.
      const clients = (await listClients(db)).length;
      const lost = [
        unsent > 0 && `${unsent} unsynced ${unsent === 1 ? 'change' : 'changes'}`,
        clients > 0 && `${clients} ${clients === 1 ? 'client’s' : 'clients’'} workouts`,
      ].filter(Boolean);
      const where = await askWhere(lost.length > 0 ? `Lose ${lost.join(' and ')}?` : 'Sign out?');
      if (where) await signOut(db, { discard: true, everywhere: where === 'everywhere' });
    } catch (error) {
      setFailed(signInError(error, 'Couldn’t sign out. Try again.'));
    } finally {
      setLeaving(false);
    }
  };

  return (
    <>
      <FormCard style={styles.leaves}>
        <FormRow
          destructive
          icon={{ ios: 'rectangle.portrait.and.arrow.right', android: 'logout' }}
          label={leaving ? 'Signing Out…' : 'Sign Out'}
          detail={account.email}
          busy={leaving}
          disabled={leaving}
          onPress={leave}
        />
        {failed && <FormError text={failed} />}
      </FormCard>
      {signOutSheet}
    </>
  );
}

/** Kept away from the everyday rows, and quieter than what's far more often meant. */
function DeleteAccount() {
  const db = useDb();
  const c = useColors();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [confirm, confirmSheet] = useConfirm();
  const plus = usePlus();

  const remove = async () => {
    // What the account holds goes with it, though this phone keeps its own copy.
    const held = await localSummary(db);
    const asked = hasData(held) ? `Delete account and its ${describe(held)}?` : 'Delete account?';
    // The store bills on whatever happens to the account, so it's said wherever the account is deleted from.
    const plan = plus?.plus?.renews ? plus.plus : plus?.renewing;
    const cancel = canBuy && plan?.store === storeName ? 'in Manage Subscription' : 'where you bought it';
    const title = plan ? `${asked} Plus keeps renewing until you cancel it ${cancel}.` : asked;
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
    <View style={styles.last}>
      <Pressable
        accessibilityRole="button"
        disabled={deleting}
        onPress={remove}
        style={({ pressed }) => [styles.delete, pressed && styles.pressed]}>
        {deleting && <ActivityIndicator color={c.destructive} />}
        <Text style={[words.text, { color: c.destructive }]}>{deleting ? 'Deleting…' : 'Delete Account'}</Text>
      </Pressable>
      {failed && (
        <Text accessibilityLiveRegion="polite" style={[words.small, { color: c.destructive }]}>
          {failed}
        </Text>
      )}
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
  first: { marginTop: 22 },
  leaves: { marginTop: 32 },
  last: { marginTop: 10, paddingHorizontal: EDGE, alignItems: 'center' },
  delete: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 20 },
  signIn: { marginTop: 24, paddingHorizontal: EDGE },
  buttons: { gap: 12 },
  google: { minHeight: MIN_BUTTON },
  failed: { marginTop: 12, textAlign: 'center' },
  legal: { marginTop: 14 },
  agreed: { opacity: 0 },
  doing: { ...StyleSheet.absoluteFill, textAlign: 'center' },
  pressed: { opacity: 0.55 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  who: { flex: 1, gap: 1 },
  name: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.44 },
});
