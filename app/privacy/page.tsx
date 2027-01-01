import AppLink from '@/components/app-link';
import { Scene } from '@/components/scene';
// Keep in sync with docs/privacy-data-inventory.md.
export default function Privacy() {
  return (
    <main className="entry">
      <Scene place="far-hills" />
      <section className="panel">
        <h1>Privacy and account data</h1>
        <h2>Accounts</h2>
        <p>
          Guest play uses a random private seat credential. If you choose Google
          or Apple sign-in, the app stores the provider’s stable identifier,
          your email (which may be an Apple relay address) and your display name
          to create and recover your account. It never receives your Google or
          Apple password. With an account you can also save a username, a
          profile photo or icon, settings, privacy choices, friends and tutorial
          progress.
        </p>
        <h2>Games</h2>
        <p>
          Game data includes seat names, characters, votes, night choices,
          timers, private notes and messages. The Storyteller can see the full
          game state and player conversations. A player and the Storyteller can
          each see how far the other has read their private conversation.
          Players receive their own private information and public game updates.
          After a game, a recap with seat names, characters, notes and messages
          is shown to its participants, and signed-in players keep a record of
          results, XP, ratings and Storyteller feedback.
        </p>
        <p>
          At an Online Play table run by the AI Storyteller, the app may read
          what is said to the whole table only if every player agreed to it in
          the lobby of that game. This is a closed test for invited accounts. It
          keeps no copy of what it reads, never reads houses, notes or night
          choices, and stops for the whole game as soon as one player says so.
          Nothing it reads changes a game. On our separate test site alone it
          can make a small difference to which clue a player is given, and
          players there are told so before they agree.
        </p>
        <p>
          Where a table offers voice, joining it is your choice and your
          microphone is off until you turn it on. While it is on, your voice
          goes through a voice service to the people in the same conversation,
          and to nobody else. It is not recorded or written down. The service is
          given random ids, not your name, account, seat or table, and it sees
          your network address while you are connected.
        </p>
        <p>
          If you turn on notifications in the iPhone app, it stores the address
          Apple gives your phone for them. Notifications go through Apple. They
          say that night has fallen, a vote is open, it is your turn or a friend
          invited you, with the code of the table, and never a name, character
          or choice. Turning them off or signing out deletes the address.
        </p>
        <h2>How data is used</h2>
        <p>
          Player reports store the reason, an optional note and a snapshot of
          the reported handle, chat message or Storyteller comment for
          moderation. At an Online Play table, messages inside a house are not
          stored; if someone who received a house message reports it, that one
          message is kept for moderators with the report. On account deletion,
          report links and notes you submitted are removed; reports about you
          lose your name and content snapshot. Anonymous report metadata is
          retained for moderation.
        </p>
        <p>
          Feedback and bug report forms store your answers with your account, or
          with an anonymous random id on a guest device, plus the app version
          and platform. Bug reports also keep public table details and
          connection diagnostics, never roles, notes or chat. They are kept
          until you delete your account.
        </p>
        <p>
          When a page crashes, the app sends a crash report to Sentry, a crash
          reporting service. It holds the error and where in the app’s code it
          happened, the app version, your browser and operating system, the
          address of the page without its search part and, at a table, the table
          code and the phase of the game. It never holds your account or seat,
          characters, night choices, notes or messages, and Sentry is told not
          to store your network address. Sentry deletes reports after 90 days at
          most.
        </p>
        <p>
          Data is used only to run Fearville. Apart from crash reports it is
          stored with the app’s hosting provider. No advertising, no tracking
          across apps or websites, and no data is sold or shared for others’
          purposes. Network addresses are processed for rate limiting and kept
          in hashed form for about two minutes. If you write to the address on
          the <AppLink href="/support">support page</AppLink>, your email stays
          in that mailbox so that we can answer you.
        </p>
        <h2>Retention</h2>
        <p>
          Administrative decisions are recorded in a restricted, permanent audit
          log. It keeps operational metadata and moderation reasons with one-way
          account references, without copying player names, private notes, night
          choices or credentials. Published official text retains its version
          history.
        </p>
        <p>
          A table is deleted, with its private notes and messages, 30 minutes
          after everyone has left it, or after 3 hours while its game is in
          progress. Seat credentials and sign-in sessions expire after 30 days.
          Invitations expire after 24 hours. A puzzle you leave unfinished is
          deleted 30 days after you last played it. Account data is kept while
          the account exists. Finished-game records are kept for other players’
          histories. Apple refresh credentials, when supplied, are encrypted and
          used only to revoke the Apple connection when you delete your account.
        </p>
        <h2>Deleting your account</h2>
        <p>
          Delete your account in the app under Profile → Settings, or at{' '}
          <AppLink href="/delete-account">fearville.app/delete-account</AppLink>
          . Deletion removes your email, name, sign-in links, username, profile,
          photo, settings, friends, invitations, saved seats, puzzles, tutorial
          progress, ratings you received, feedback you sent, your cosmetics and
          tables you host, and revokes Sign in with Apple. Your trust wallet and
          its history of trust earned and spent are kept without any link to
          you. Finished games keep your seat as an anonymous “Former player”
          with your name, photo, notes and messages removed; star ratings you
          gave stay in the Storyteller’s average without your comment.
          Information other players already saw can’t be made unknown.
        </p>
        <p>
          This is an in-person game companion. It is not affiliated with Google
          or Apple.
        </p>
        <AppLink href="/account" className="quiet-link">
          Manage your account →
        </AppLink>
      </section>
    </main>
  );
}
