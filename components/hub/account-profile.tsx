'use client';
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import type { AccountView } from '@/components/account-panel';
import { Record } from '@/components/social/record';
import { Sheet } from '@/components/ui/sheet';
import { itemName } from '@/lib/admin/catalog';
import type { AccountRecord } from './account-history';
import { ProfileEditor } from './profile-editor';
import { ProfileHead } from './profile-head';

/** The Profile tab of the account page. */
export function AccountProfile({
  state,
  view,
}: {
  state: AccountView;
  view: AccountRecord | null;
}) {
  const [editing, setEditing] = useState(false);
  const [record, setRecord] = useState(false);
  const stats = view?.stats;
  const items = state.items ?? [];
  // A Storyteller who never played has a record too.
  const started = !!stats && stats.games + stats.storyteller.games > 0;
  return (
    <>
      <ProfileHead
        name={state.profile?.lobbyName || 'Choose a name'}
        handle={state.account!.handle}
        stats={stats}
        picture={
          <button
            type="button"
            aria-label="Your picture. Edit your profile"
            onClick={() => setEditing(true)}
          />
        }
        action={
          <button
            type="button"
            className="icon-button"
            aria-label="Edit your profile"
            onClick={() => setEditing(true)}
          >
            <Pencil size={20} aria-hidden="true" />
          </button>
        }
      />
      <div className="profile-below">
        {started ? (
          <button
            type="button"
            className="secondary full"
            onClick={() => setRecord(true)}
          >
            Your full record
          </button>
        ) : (
          stats && (
            <p className="muted">
              Your record starts with your first finished game.
            </p>
          )
        )}
        {!!items.length && (
          <section className="panel">
            <h2>Awarded items</h2>
            <ul>
              {items.map((id) => (
                <li key={id}>{itemName(id)}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {stats && (
        <Sheet open={record} onOpenChange={setRecord} title="Your record">
          <Record stats={stats} />
          <p className="hint">
            Completed games count once. MVP rewards update as votes arrive.
          </p>
        </Sheet>
      )}
      {editing && <ProfileEditor onClose={() => setEditing(false)} />}
    </>
  );
}
