// One small, versioned bridge between the web app and the iOS/Android shells.
//
// Contract with the shells (each shell chooses how to implement it):
//   window.FearvilleNative = {
//     version: number,                 // the shell's bridge version
//     capabilities: string[],          // see Capability
//     call(method, args?): Promise<unknown>,
//   }
//   Shells send events with
//   window.dispatchEvent(new CustomEvent('fearville:native', { detail: { type, ... } })).
//
// Every wrapper checks its capability first and falls back to a browser
// feature or a safe no-op, so the same code runs in Safari, Chrome and older
// app builds that lack a newer capability.

/** The bridge protocol version this web build speaks. */
export const WEB_BRIDGE_VERSION = 1;

export type Capability =
  | 'secureStorage'
  | 'haptics'
  | 'audio'
  | 'lifecycle'
  | 'share'
  | 'keepAwake'
  | 'push'
  | 'auth'
  | 'appleSheet';

type NativeHost = {
  version: number;
  capabilities: string[];
  call(method: string, args?: Record<string, unknown>): Promise<unknown>;
};

export const NATIVE_EVENT = 'fearville:native';

function host(): NativeHost | undefined {
  if (typeof window === 'undefined') return undefined;
  const native = (window as unknown as { FearvilleNative?: NativeHost })
    .FearvilleNative;
  return native && typeof native.call === 'function' ? native : undefined;
}

/** True inside the iOS or Android app shell. */
export function isNativeShell() {
  return !!host();
}

/** The shell's bridge version, or 0 in a browser. */
export function bridgeVersion() {
  return Number(host()?.version) || 0;
}

/** Capabilities the current shell offers (empty in a browser). */
export function capabilities(): Capability[] {
  const list = host()?.capabilities;
  return Array.isArray(list)
    ? (list.filter((c) => typeof c === 'string') as Capability[])
    : [];
}

export function hasCapability(capability: Capability) {
  return capabilities().includes(capability);
}

/** Call a native method if the capability exists. Never throws. */
async function call(
  capability: Capability,
  method: string,
  args?: Record<string, unknown>,
): Promise<{ ok: boolean; value?: unknown }> {
  const native = host();
  if (!native || !hasCapability(capability)) return { ok: false };
  try {
    return { ok: true, value: await native.call(method, args) };
  } catch {
    return { ok: false };
  }
}

function browserNavigator(): (Navigator & Record<string, unknown>) | undefined {
  return typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & Record<string, unknown>);
}

// ── Secure storage ──────────────────────────────────────────────────────────
// Account and seat tokens in Keychain / Android Keystore-backed storage. In a
// browser they stay in HttpOnly cookies, which scripts cannot read, so the
// fallback stores nothing and returns null.

export type SecureKey = 'account' | `seat:${string}`;

export const secureStorage = {
  async get(key: SecureKey): Promise<string | null> {
    const result = await call('secureStorage', 'secureStorage.get', { key });
    return result.ok && typeof result.value === 'string' ? result.value : null;
  },
  async set(key: SecureKey, value: string): Promise<boolean> {
    return (await call('secureStorage', 'secureStorage.set', { key, value }))
      .ok;
  },
  async remove(key: SecureKey): Promise<boolean> {
    return (await call('secureStorage', 'secureStorage.remove', { key })).ok;
  },
};

// ── Haptics ─────────────────────────────────────────────────────────────────

export type Haptic = 'tap' | 'error' | 'waiting' | 'alarm';
const VIBRATION: Record<Haptic, number | number[]> = {
  tap: 10,
  error: [30, 40, 30],
  waiting: [80, 100, 80],
  // One pulse of the alarm, a little shorter than its beat.
  alarm: 350,
};

let vibrates = true;
/** The player's own Vibration setting, on until their settings are read. */
export function allowHaptics(on: boolean) {
  vibrates = on;
}

/** Light tap on votes and Rite moves; error buzz on an illegal move or
 * timeout; a double buzz for a night choice waiting off screen; one long pulse
 * for each beat of the alarm. */
export function haptic(kind: Haptic) {
  if (!vibrates) return;
  if (hasCapability('haptics')) {
    void call('haptics', 'haptics.play', { kind });
    return;
  }
  // Android browsers vibrate; Safari has no vibration API.
  const nav = browserNavigator();
  if (typeof nav?.vibrate === 'function') {
    try {
      nav.vibrate(VIBRATION[kind]);
    } catch {
      // Some browsers block vibration without a recent gesture.
    }
  }
}

// ── Audio ───────────────────────────────────────────────────────────────────

export type Cue = 'phase' | 'error';

/**
 * Play a cue natively (respects the silent switch). Returns false when the
 * caller should play its own web audio instead.
 */
export function nativeCue(kind: Cue, volume: number) {
  if (!hasCapability('audio')) return false;
  void call('audio', 'audio.cue', {
    kind,
    volume: Math.max(0, Math.min(1, volume)),
  });
  return true;
}

// ── Lifecycle ───────────────────────────────────────────────────────────────

export type LifecycleEvent = 'resume' | 'pause' | 'online' | 'offline';

/**
 * Subscribe to app lifecycle and network changes. In the shells these come
 * from the OS; in a browser from page visibility and online/offline events.
 * Returns an unsubscribe function.
 */
export function onLifecycle(
  handler: (event: LifecycleEvent) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const native = hasCapability('lifecycle');
  const fromNative = (event: Event) => {
    const detail = (event as CustomEvent<{ type?: string; state?: string }>)
      .detail;
    if (
      detail?.type === 'lifecycle' &&
      ['resume', 'pause', 'online', 'offline'].includes(detail.state ?? '')
    )
      handler(detail.state as LifecycleEvent);
  };
  const visibility = () =>
    handler(
      typeof document !== 'undefined' && document.hidden ? 'pause' : 'resume',
    );
  const online = () => handler('online');
  const offline = () => handler('offline');
  if (native) window.addEventListener(NATIVE_EVENT, fromNative);
  else if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', visibility);
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  return () => {
    window.removeEventListener(NATIVE_EVENT, fromNative);
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('online', online);
    window.removeEventListener('offline', offline);
  };
}

// ── Share sheet ─────────────────────────────────────────────────────────────

export type ShareContent = { title: string; text?: string; url: string };
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'unavailable';

/**
 * Open the share sheet of the shell or the browser. 'unavailable' when there
 * is none or it did not open.
 */
export async function openShareSheet(
  content: ShareContent,
): Promise<Exclude<ShareResult, 'copied'>> {
  if (hasCapability('share')) {
    const result = await call('share', 'share.open', content);
    if (result.ok) return result.value === false ? 'cancelled' : 'shared';
  }
  const nav = browserNavigator();
  if (typeof nav?.share !== 'function') return 'unavailable';
  try {
    await nav.share(content);
    return 'shared';
  } catch (error) {
    return (error as { name?: string })?.name === 'AbortError'
      ? 'cancelled'
      : 'unavailable';
  }
}

/** Share a table invite link: the share sheet, or else the clipboard. */
export async function share(content: ShareContent): Promise<ShareResult> {
  const sheet = await openShareSheet(content);
  if (sheet !== 'unavailable') return sheet;
  const nav = browserNavigator();
  if (typeof nav?.clipboard?.writeText === 'function') {
    try {
      await nav.clipboard.writeText(content.url);
      return 'copied';
    } catch {
      // Clipboard access denied; fall through.
    }
  }
  return 'unavailable';
}

// ── Keep awake ──────────────────────────────────────────────────────────────

/**
 * Ask the shell to keep the screen on. Returns false
 * when there is no native support, so the caller can use the Wake Lock API.
 */
export async function nativeKeepAwake(on: boolean) {
  if (!hasCapability('keepAwake')) return false;
  return (await call('keepAwake', 'keepAwake.set', { on })).ok;
}

// ── Sign-in ─────────────────────────────────────────────────────────────────

/** How the shell's sign-in window ended. `code` is valid once, for a minute. */
export type SignInWindow =
  | { status: 'returned'; code: string }
  | { status: 'failed'; error?: string }
  | { status: 'closed' };

/**
 * Open the shell's sign-in window and wait for its result. The code or the
 * error arrives as a 'signin' event, before or after the call answers; the
 * call itself answers false when the player closed the window.
 */
export async function openSignIn(url: string): Promise<SignInWindow> {
  if (!hasCapability('auth')) return { status: 'failed' };
  let settle!: (result: SignInWindow) => void;
  const result = new Promise<SignInWindow>((resolve) => {
    settle = resolve; // Only the first result counts.
  });
  const returned = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        type?: string;
        code?: string | null;
        error?: string | null;
      }>
    ).detail;
    if (detail?.type !== 'signin') return;
    settle(
      detail.code && !detail.error
        ? { status: 'returned', code: detail.code }
        : { status: 'failed', error: detail.error ?? undefined },
    );
  };
  window.addEventListener(NATIVE_EVENT, returned);
  try {
    const opened = await call('auth', 'auth.open', { url });
    if (!opened.ok) settle({ status: 'failed' });
    else if (opened.value === false) settle({ status: 'closed' });
    return await result;
  } finally {
    window.removeEventListener(NATIVE_EVENT, returned);
  }
}

/** How Apple's own sign-in sheet ended, with what Apple gave the app. */
export type AppleSheet =
  | { status: 'returned'; identityToken: string; code: string; name: string }
  | { status: 'failed' }
  | { status: 'closed' };

/**
 * Open the iPhone's Sign in with Apple sheet. `nonce` comes back inside the
 * identity token, which ties Apple's answer to this attempt.
 */
export async function openAppleSheet(nonce: string): Promise<AppleSheet> {
  const sheet = await call('appleSheet', 'appleSheet.open', { nonce });
  if (!sheet.ok) return { status: 'failed' };
  if (sheet.value === false) return { status: 'closed' };
  const answer = (sheet.value ?? {}) as Record<string, unknown>;
  const text = (key: string) =>
    typeof answer[key] === 'string' ? answer[key] : '';
  const identityToken = text('identityToken'),
    code = text('code');
  return identityToken && code
    ? { status: 'returned', identityToken, code, name: text('name') }
    : { status: 'failed' };
}

// ── Notifications ───────────────────────────────────────────────────────────

/** Whether the phone lets the app notify. 'ask': iOS has not asked yet. */
export type PushPermission = 'ask' | 'granted' | 'denied';

/** Null when the shell sends no notifications or did not answer. */
export async function pushPermission(): Promise<PushPermission | null> {
  const { value } = await call('push', 'push.permission');
  return value === 'ask' || value === 'granted' || value === 'denied'
    ? value
    : null;
}

export type PushRegistration =
  | { status: 'registered'; token: string }
  | { status: 'denied' }
  | { status: 'failed' };

/**
 * Registers the phone for notifications. The first time iOS asks the player,
 * so call it only where they chose to turn notifications on.
 */
export async function registerPush(): Promise<PushRegistration> {
  const { ok, value } = await call('push', 'push.register');
  if (ok && value === false) return { status: 'denied' };
  return ok && typeof value === 'string' && value
    ? { status: 'registered', token: value }
    : { status: 'failed' };
}

/**
 * Hear the table code of a notification the player tapped. One tapped while
 * the app was closed arrives once the page listens. Returns an unsubscribe
 * function.
 */
export function onPushOpened(handler: (table: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const opened = (event: Event) => {
    const detail = (event as CustomEvent<{ type?: string; table?: unknown }>)
      .detail;
    if (
      detail?.type === 'push' &&
      typeof detail.table === 'string' &&
      /^(?:[0-9]{6}|[A-Z]{6})$/.test(detail.table)
    )
      handler(detail.table);
  };
  window.addEventListener(NATIVE_EVENT, opened);
  return () => window.removeEventListener(NATIVE_EVENT, opened);
}
