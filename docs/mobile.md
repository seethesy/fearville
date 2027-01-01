# Mobile

The iOS app is a Capacitor shell loading the hosted Fearville web UI. Open
`mobile/ios/App/App.xcodeproj`; setup, build configurations, sign-in, Universal
Links and device checks are documented in [mobile/README.md](../mobile/README.md).
There is no Android shell yet.

Staging loads `https://staging.fearville.app` with the Fearville β name and BETA
icon; Release loads `https://fearville.app`. The shell owns platform integration;
gameplay, tutorials, rules, social, shop and purchase UI live in the web app.
Purchases use the native bridge for platform APIs.

There is no separate SwiftUI client. Icons, logo and Metal Mania font are retained in
`mobile/ios/App/App/`; bundled offline assets and the font license are in
`mobile/www/assets/`. Rules, glossary, tutorials and live text come from the
hosted app, with no generated iOS JSON copies.

`.github/workflows/mobile-ios.yml` validates unsigned Staging and Release simulator shells and checks bundled
resources. Signed TestFlight/Play uploads are not set up yet. Mobile builds run only in CI; agents never run `xcodebuild` or Gradle.

The deployed entry page is public at https://fearville.app. Do not embed a Sites
owner bypass token in a shell. APIs enforce account and per-seat credentials.

## Sign-in

Where the bridge offers the `auth` capability, the sign-in and Connect buttons
(`components/account-panel.tsx`) run `signIn` in `lib/accounts/sign-in.ts`: it
opens the shell's sign-in window (`openSignIn` in `lib/native/bridge.ts`),
which returns a single-use PKCE code, and posts the code to
`/api/accounts/exchange`. The exchange sets the WebView's HttpOnly
`ct_account` cookie and returns no token; the page then reads the account
again, without a reload. A closed window returns to the buttons with no error.
Without the capability the page goes to the provider, as in any browser.

**Apple, on the iPhone.** Where the shell also offers `appleSheet`
(`FearvilleAuth.apple`), Continue with Apple and Connect Apple open Apple's own
sheet (`openAppleSheet`) instead of a window. `/api/accounts/start` answers
with a ticket and a nonce; the sheet returns an identity token that carries the
nonce, a one-time code and, the first time only, the player's name; the page
posts them to `/api/accounts/apple`. The server (`lib/accounts/apple-app.ts`)
accepts a token signed by Apple for this environment's bundle ID
(`lib/mobile/apple-app.ts`) with this ticket's nonce, once. Apple gives a
player the same ID on the web and in the app, so both lead to the same account.
The app and the web are separate clients to Apple: each has its own refresh
token on the identity, and deleting the account revokes both. An app version
without the sheet keeps using the sign-in window.

An Android shell also has to report a closed Custom Tab: the bridge's
`auth.open` answers as soon as the tab opens there, so the buttons stay
disabled until a `signin` event arrives.

## Push notifications

The iPhone app can tell a signed-in player that the table waits for them. It
is behind the `push` switch (off) and needs the environment's push key; without
either nothing is sent, no phone registers and the app offers nothing.

| Call       | Who gets it                                                                                                | When                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Night      | Every player at the table, living or dead, in the same words, so that a phone never shows who acts tonight | Once, as the night starts. Nothing later in the night sends another, apart from a turn below |
| Vote       | Everyone who may vote                                                                                      | Once, as the vote opens. A cleared vote sends nothing                                        |
| Turn       | The nominee, as the defense starts; the player a Night Rite puzzle waits for, when its turns have no clock | Once for each nomination, and for each player's first turn of a night                        |
| Invitation | The invited friend                                                                                         | Once, until they answer it                                                                   |

- **What it says.** Fixed words (`PROMPT_TEXT` in `lib/push/prompts.ts`) and the
  table's code: no name, role, team, choice or message. A newer call from a
  table takes the place of the last one on the phone.
- **Not called.** The Storyteller, guests (a phone registers with an account)
  and Sandbox tables.
- **Sending.** A commit of the live table works out who is called
  (`newPrompts`) and sends beside the game: it never waits for Apple, and a
  failure is logged without the phone or the player. The server sends even to
  a player who has the app open; iOS shows nothing then.
- **The phone.** `push_devices` holds one token for each sign-in, so signing
  out, a ban and deleting the account take it away. Apple's answer that it no
  longer knows a token does too. The app registers again at each start.
- **Asking.** iOS asks its question only after the player taps **Turn on
  notifications**, in the lobby once they have a seat or on the Social page,
  or the switch in Settings. A refusal there can only be changed in the
  iPhone's settings, which Settings says (`components/hub/push.ts`).
- **Opening one.** A tap opens the table it names the way an invite link does
  (`/?join=CODE`): back to the player's seat, or to the popup where they take
  one. The table already on screen stays as it is.

**Setup.** One push key from Apple's developer site, for both bundle IDs, as
two Worker secrets in each environment:

| Secret             | Value                                                  |
| ------------------ | ------------------------------------------------------ |
| `APNS_KEY_ID`      | The key's ten-character ID                             |
| `APNS_PRIVATE_KEY` | The whole `.p8` file, its first and last line included |

The team ID and the bundle IDs are in `lib/mobile/apple-app.ts`.
`APNS_ENVIRONMENT` in `wrangler.jsonc` says which of Apple's two servers is
asked first: `sandbox` on staging, for a build run from Xcode, and
`production`. A token the first server does not know is tried on the other and
the one that took it is remembered, so a TestFlight build of the staging app
works with no change.

Apple's push servers speak HTTP/2 only. That a deployed Worker reaches them is
not proven yet: it is the first thing the
[device check](../mobile/README.md#checks) shows, before the switch goes on. The
local Worker runtime is not expected to.

## Sound

Inside the shell every sound goes through the same web player as in a
browser (`components/hub/sound.ts`, rules in
[audio/sfx-events.md](audio/sfx-events.md)). The bridge's `audio` capability
and its `audio.cue` method are part of the contract (`lib/native/bridge.ts`),
but the shell does not offer them (`lib/native/capacitor.ts` never lists
`audio`), so the phase and error stand-in cues also play as web tones here.
What web sound depends on in the shell, read from `mobile/` and Capacitor iOS
8.5.3:

| Question                                                                                     | Answer                                                                                                                                                                                                                                                                                                                                                         | Source                                                                                                                                                             |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| May a sound start before a tap?                                                              | Capacitor's `CAPBridgeViewController` sets `allowsInlineMediaPlayback = true` and `mediaTypesRequiringUserActionForPlayback = []`, so WebKit does not require a tap for media. The player still waits for the first tap, click or key press, as in a browser, so the shell behaves like Safari.                                                                | Read from the source; whether a Web Audio context would start without a tap here needs a device check (the player never tries).                                    |
| How does the ring/silent switch treat it?                                                    | The shell sets no `AVAudioSession` category (none in `mobile/` or Capacitor iOS), so iOS's default applies: app sound is silenced by the silent switch and, while it plays, stops other apps' audio.                                                                                                                                                           | Read from the source; how WKWebView's own audio session behaves with the switch needs a device check.                                                              |
| What happens after an interruption (a call, another app's audio, the app in the background)? | The shell does nothing itself. WebKit suspends the page's audio context; the player asks it to run again when the page is shown again and on the next tap, so the next event plays without a reload.                                                                                                                                                           | Web side read from the source (`components/hub/audio.ts`, `tests/sound-player.test.ts`); that the context resumes after a call without a tap needs a device check. |
| Is a native change needed?                                                                   | No: event files play from the web layer. Optional for Art, each needing a new build: set the audio session category to `.ambient` at launch, so app sounds mix with other apps' audio instead of stopping it; or implement `audio.cue` natively. Background audio (`UIBackgroundModes` `audio`) is not wanted: sound stops when the app leaves the foreground. | Read from the source.                                                                                                                                              |

The alarm at 0:00 (`components/hub/alarm.ts`) needs no native change either: it
sets the page's audio session to `playback` while it rings, which WebKit
offers from iOS 17, the shell's oldest version. That it is heard with the
silent switch on needs a device check, in the shell and in Safari.

The soundtrack (`components/hub/music.ts`) plays in the shell on the
same terms as in Safari, with no native change:

- **Device and level.** The same device rule and Music level as on the web
  (every page; at a table the Storyteller's device in person, every device at
  Online Play).
- **Background.** Leaving the app hides the page, so with mute in background
  on (the default) the music fades out and pauses, and resumes the same track
  on return. With it off the music still stops: the shell has no background
  audio mode, so iOS suspends the app. If iOS stopped the track itself (a
  locked phone, a call), the player starts it again when the page shows, or
  at the next tap where iOS refuses.
- **Silent switch.** A playing media element moves WebKit's audio session to
  playback, which the silent switch does not silence. While the soundtrack
  plays the player sets `navigator.audioSession.type` to `ambient` (WebKit's
  Audio Session API, iOS 16.4 and later), so the switch silences the music
  as it does event sounds, and the music mixes with other apps' audio. It
  restores the previous type when the music stops.
- **Downloads.** WebKit plays a media file only from a server that answers
  byte-range requests, and the host's static files answer one with the whole
  file. The player therefore downloads each track whole (the phone copy,
  about 4 MB, starting a minute before its crossfade), plays the downloaded
  copy and keeps it in the Cache API for the next visit
  (`components/hub/music-files.ts`); iOS may clear that store.
- **Tap.** The first tap starts the music and readies both media elements
  with a silent clip (the first while its track downloads), so tracks start
  without a further tap even where WebKit asks for one per element.

Needs a device check (Art, on an iPhone): the soundtrack plays in the shell,
stops when the phone locks or the app goes to the background, and resumes on
return; the
silent switch silences it; a crossfade happens with no tap. If the switch
does not silence it on a device, the native change to try is setting the
`AVAudioSession` category to `.ambient` at launch in
`mobile/ios/App/App/AppDelegate.swift` (a new build; WebKit may still
override it while media plays, so check again on the device).
