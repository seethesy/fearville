'use client';
import { ProfileEditor } from './profile-editor';
import { Record } from '@/components/social/record';
import type { AccountRecord } from './account-history';

/** The Profile tab of the account page. */
export function AccountProfile({
  account,
  view,
}: {
  account: string;
  view: AccountRecord | null;
}) {
  return (
    <>
      <ProfileEditor key={account} />
      {view && (
        <section className="panel section-gap">
          <h2>Your record</h2>
          <Record stats={view.stats} />
          <p className="hint">
            Completed games count once. MVP rewards update as votes arrive.
          </p>
        </section>
      )}
    </>
  );
}
