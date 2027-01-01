# Fearville mobile shells

Capacitor 8.5.3 loads the hosted site (`server.url`) with a bundled error page (`server.errorPath`), following `docs/mobile-shell-decision.md`. The iOS shell is checked in under `ios/App/`; Android is still a prototype.

The staging site must include the adapter (`lib/native/capacitor.ts`, mounted by `components/native-shell.tsx`) and the in-app sign-in (`lib/accounts/sign-in.ts`).

## Android (Windows is fine)

Needs Node 22 and Android Studio. Plug in a phone with USB debugging on, or use an emulator.

```sh
cd mobile
npm install
npx cap add android
npm run sync            # writes www/site.js, copies config; FEARVILLE_URL=... to change site
npx cap open android    # then Run ▶ on your phone
```

Before running, add the sign-in return intent to the `<activity>` in `android/app/src/main/AndroidManifest.xml`:

```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="fearville" android:host="signin" />
</intent-filter>
```

## iOS

Requires Node 22+, Xcode 26+, and an iPhone running iOS 17+. The project is
already checked in: do **not** run `cap add ios` again.

```sh
cd mobile
npm ci
npm run sync:ios
npm run ios
```

Choose **Fearville-Staging** for testers, or **Fearville** for production archives.
Both schemes use the App target, iPhone only, portrait, dark appearance, and a
light status bar. Debug is a development build of staging.

| Configuration   | Site                            | Bundle ID               | Display name / icon       |
| --------------- | ------------------------------- | ----------------------- | ------------------------- |
| Debug / Staging | `https://staging.fearville.app` | `app.fearville.staging` | Fearville β / BETA badge  |
| Release         | `https://fearville.app`         | `app.fearville`         | Fearville / original icon |

Apple Team ID: `TV2PQGFFGU`. Registered identifiers are in
`ios/App/Config/Identity.xcconfig`, confirmed by Art. Automatic
signing uses this team. Provisioning profiles must include Associated Domains,
Sign in with Apple and Push Notifications. `App.entitlements` names the
`development` push environment; Xcode puts `production` in an exported build.
No signing keys, profiles, or credentials belong in Git.

`MARKETING_VERSION` owns the app version. CI supplies
`CURRENT_PROJECT_VERSION` as an increasing build number (local default: 1).
The **Prepare shell environment** Xcode phase writes configuration-specific
resources into DerivedData. It overrides `server.url`, the app identity, and
`public/site.js` together, so a Release archive cannot accidentally retain the
staging URL or Retry target from the preceding `cap sync`. `FEARVILLE_URL` is
still available for the Android prototype; it does not override iOS build
configurations. Re-run `sync:ios` after changing plugins or bundled web assets.

`FearvilleBridgeViewController` registers `FearvilleAuth` and the navigation
policy plugin, and tells the next page when iOS stopped the one before it
([crash reports](../docs/crash-reports.md)). SceneDelegate instantiates this
controller and handles both cold-launch and resumed Universal Links. Google uses
`ASWebAuthenticationSession`, which captures `fearville://signin` directly;
no custom URL Type is needed. The page (`lib/accounts/sign-in.ts`) exchanges the
code same-origin, and the server sets the HttpOnly `ct_account` cookie. Apple uses
its own sheet through the same plugin ([mobile.md](../docs/mobile.md#sign-in)).

The Worker serves `/.well-known/apple-app-site-association` as JSON without a
redirect. Each host associates only its own bundle ID, for `/table?code=…` and
`/friends` (the current friend-request/game-invite inbox). Both the association
and the native URL policy exclude privacy, store, and unrelated routes. The
native policy sends `/privacy`, `/store`, and external web links (including
Stripe) to the system browser, and rejects lookalike hosts as app origins. The
shop sells nothing yet, so the app never shows `/shop`: a load of it opens the
start page, and the page itself goes to Play (`app/shop/page.tsx`).
Staging links never load the production database inside the staging shell.
Deploy the association through the normal Worker release process before testing
Universal Links. Apple caches the association, so installation/reinstallation
may be needed after a change.

Existing icon, Fearville logo, and Metal Mania font assets are reused from the
retained SwiftUI app. The offline page includes the same logo/font. The privacy
manifest preserves the existing data inventory and adds the app-owned
UserDefaults access used by Capacitor for its binary version and resource path
(`CA92.1`). The shell has no analytics or tracking SDK.

### Validation and remaining release work

`.github/workflows/mobile-ios.yml` validates the URL policy, compiles unsigned
Staging and Release simulator apps, and checks their actual bundled settings and
resources. It does not upload an IPA.

Signed upload, TestFlight automation and signing secrets are not built yet.

On a physical device, record the following in the iOS shell's Linear issue, including the commit,
app version/build, iPhone/iOS version, environment, and pass/fail evidence:

- Run the checks below: bridge/haptics, Google and Apple sign-in with a
  persisted signed-in WebView, and airplane-mode launch followed by Retry.
- Install Staging from TestFlight; verify the β name/BETA icon and staging URL.
- Tap a table invitation and a `/friends` link from Notes/Messages with the app
  terminated, then while it is running. Confirm the correct environment opens
  and a table can be joined. Cross-environment links must not load in the shell.
- Confirm privacy, store, and a Stripe destination open in the system browser.
- Check launch, safe areas, status bar, keyboard, and portrait layout on a notched
  iPhone; play a full game, including background/resume.
- Repeat the Google and Apple checks after relaunch. Exercise the offline screen during an
  interrupted navigation as well as a cold launch.

## Checks

Open the WebView console: `chrome://inspect` on the PC for Android, Safari → Develop for iOS. For iOS console checks, use the Debug configuration, which loads staging and enables the inspector. Staging/TestFlight and Release disable WebView inspection and native bridge logging.

1. **Plugins.** `FearvilleNative.capabilities` lists `haptics`, `share`, `keepAwake`, `lifecycle`, `auth`, `appleSheet` and `push`. `FearvilleNative.call('haptics.play', {kind: 'tap'})` buzzes.
2. **Google sign-in.** While signed out, tap **Sign in**, then **Continue with Google**.
   - The system's sign-in window opens over the app, not Safari. Finish signing in: the window closes and the app shows your account without a reload. That shows the cookie signed the WebView in.
   - Close the app fully and open it again: you are still signed in.
   - Sign out, tap **Continue with Google** again and close the window with **Cancel**: the buttons are back, with no error, and a second try works.
3. **Sign in with Apple.** While signed out, tap **Continue with Apple**.
   - Apple's own sheet slides up over the app, with Face ID or the passcode; no web page opens. Finish it: the app shows your account. If you used Apple on the website before, it is the same account.
   - Sign out, tap it again and close the sheet: the buttons are back, with no error.
   - Signed in with Google, open **Settings**, and under **Account & connections** tap **Connect Apple** and finish: the button reads **Connected to Apple**.
4. **Notifications.** On staging, with the two push secrets set and the **Push notifications** switch on ([setup](../docs/mobile.md#push-notifications)). Use an account with a seat at a table that another device runs.
   - Nothing asks before you tap **Turn on notifications** in the lobby; then iOS asks. Allow it. **Settings** shows **Notifications on this phone** on.
   - Lock the phone. Start the game, then open a vote: each time one notification arrives within a few seconds. Tap it: your seat at that table opens, both with the app in the background and after you closed it fully.
   - Invite the account to a second table from a friend's device: one notification arrives, and a tap opens the popup where you take a seat there.
   - With the table open on the screen, no notification appears.
   - Turn the switch in **Settings** off and open another vote: nothing arrives.
   - Do this once with a build run from Xcode and once with a TestFlight build: each uses another of Apple's servers.
5. **Offline.** Turn on airplane mode and launch the app. "Can't reach Fearville" and Retry appear. Turn the network back on and tap Retry: staging loads.

Record results in the Android or iOS shell's Linear issue.
