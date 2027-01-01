import type { Metadata } from 'next';
import AppLink from '@/components/app-link';
import { Scene } from '@/components/scene';

export const metadata: Metadata = { title: 'Support · Fearville' };

/** Where players and the app stores reach us. It is public on purpose. */
const SUPPORT_EMAIL = 'support@sybertechlabs.com';

// How to reach us. Open to anyone, signed in or not: the App Store listing
// links here. Every other page links to it beside Privacy and Terms.
export default function Support() {
  return (
    <main className="entry">
      <Scene place="far-hills" />
      <section className="panel">
        <h1>Support</h1>
        <p>
          For a problem, a question or help with your account, write to{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
        <p>
          Tell us what happened, on which page, and the phone or browser you
          use. If it is about your account, add your username. Never send a
          password or a sign-in code.
        </p>
        <h2>In the app</h2>
        <ul>
          <li>
            Report a problem from the Help menu, the question mark at the top of
            the page.
          </li>
          <li>
            Report or block a player from their profile, a message or a
            Storyteller comment.
          </li>
          <li>
            Delete your account under Profile → Settings, or at{' '}
            <AppLink href="/delete-account">
              fearville.app/delete-account
            </AppLink>
            .
          </li>
          <li>
            Learn to play on the <AppLink href="/rules">Rules page</AppLink>.
          </li>
        </ul>
        <AppLink href="/" className="quiet-link">
          Back to Play →
        </AppLink>
      </section>
    </main>
  );
}
