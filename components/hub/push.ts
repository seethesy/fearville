'use client';
import { useEffect, useSyncExternalStore } from 'react';
import {
  hasCapability,
  onLifecycle,
  pushPermission,
  registerPush,
} from '@/lib/native/bridge';
import { useAccount } from './account-context';

/**
 * Notifications on this phone.
 * none: no iPhone app, nobody signed in, or this environment sends none.
 * ask: iOS has not asked the player yet.
 * blocked: turned off in the iPhone's own settings, which only the player can
 * change.
 */
export type PushState = 'none' | 'ask' | 'on' | 'off' | 'blocked';

type Shown = { state: PushState; hidden: boolean };
let shown: Shown = { state: 'none', hidden: false };
const NONE = shown;
const watchers = new Set<() => void>();
function show(change: Partial<Shown>) {
  shown = { ...shown, ...change };
  for (const watcher of watchers) watcher();
}

// What the player chose on this phone. It stays when another account signs in.
type Choice = 'on' | 'off' | 'hidden';
const KEY = 'fearville-push';
function choice() {
  try {
    return localStorage.getItem(KEY) as Choice | null;
  } catch {
    return null;
  }
}
function choose(next: Choice) {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Kept for this page alone.
  }
}

async function send(body: { action: 'register' | 'forget'; token?: string }) {
  const r = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (r.ok) return;
  const { error } = (await r.json().catch(() => ({}))) as { error?: string };
  throw Error(error || 'Notifications could not be changed. Try again.');
}

/** The account this phone is registered for since the page loaded. */
let registered: string | undefined;
let account: string | undefined;

/** Whether notifications are on now. */
async function register() {
  const owner = account;
  const answer = await registerPush();
  if (answer.status === 'denied') {
    show({ state: 'blocked' });
    return false;
  }
  if (answer.status === 'failed')
    throw Error(
      'Your iPhone did not answer. Check the connection, then retry.',
    );
  await send({ action: 'register', token: answer.token });
  registered = owner;
  choose('on');
  show({ state: 'on' });
  return true;
}

/** Brings this phone in line with its own settings and who is signed in. */
async function follow(next: string | undefined) {
  account = next;
  if (!account || !hasCapability('push')) return show({ state: 'none' });
  const permission = await pushPermission();
  if (account !== next) return;
  if (permission === 'granted') {
    if (choice() === 'off') return show({ state: 'off' });
    if (registered === account) return show({ state: 'on' });
    // Each start says it again: iOS can give the phone a new token.
    await register().catch(() => show({ state: 'off' }));
    return;
  }
  registered = undefined;
  if (permission === 'denied') {
    // iOS would drop them anyway: no need to send any.
    if (choice() === 'on') {
      await send({ action: 'forget' }).catch(() => {});
      choose('hidden');
    }
    return show({ state: 'blocked' });
  }
  show({
    state: permission === 'ask' ? 'ask' : 'none',
    hidden: choice() === 'hidden',
  });
}

/** Asks iOS, the first time, and registers this phone. False when the player
 * said no to iOS; rejects with a reason they can read. */
export const turnOnPush = register;

export async function turnOffPush() {
  await send({ action: 'forget' });
  registered = undefined;
  choose('off');
  show({ state: 'off' });
}

/** The player does not want to be asked again. Settings still has the switch. */
export function hidePushOffer() {
  choose('hidden');
  show({ hidden: true });
}

export const usePush = () =>
  useSyncExternalStore(
    (watcher) => {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    () => shown,
    () => NONE,
  );

/** Keeps the phone registered for whoever is signed in. Shows nothing. */
export function PushKeeper() {
  const { state } = useAccount();
  const signedIn = state?.push ? state.account?.id : undefined;
  useEffect(() => {
    void follow(signedIn);
    // Back from the iPhone's settings, maybe with another answer.
    return onLifecycle((event) => {
      if (event === 'resume') void follow(signedIn);
    });
  }, [signedIn]);
  return null;
}
