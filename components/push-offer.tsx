'use client';
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { hidePushOffer, turnOnPush, usePush } from '@/components/hub/push';
import { useSaving } from '@/components/hub/setting-switch';
import { showNotice } from '@/components/short-notice';

/**
 * Offers notifications where they would help, in the iPhone app alone and
 * only until the player answered or hid it. `children` says what for. iOS
 * asks its own question once Turn on is tapped, never before.
 */
export function PushOffer({ children }: { children: React.ReactNode }) {
  const { state, hidden } = usePush();
  const { error, save } = useSaving();
  const [busy, setBusy] = useState(false);
  if (state !== 'ask' || hidden) return null;
  async function turnOn() {
    setBusy(true);
    await save(
      turnOnPush().then((on) => {
        if (on) showNotice('Notifications are on.');
      }),
    );
    setBusy(false);
  }
  return (
    <section className="panel push-offer" aria-label="Notifications">
      <p>{children}</p>
      <div className="push-offer-actions">
        <button
          type="button"
          className={busy ? 'secondary action-pending' : 'secondary'}
          disabled={busy}
          onClick={() => void turnOn()}
        >
          <ActionLabel state={busy ? 'sending' : 'idle'} sending="Turning on…">
            Turn on notifications
          </ActionLabel>
        </button>
        <button
          type="button"
          className="quiet-link"
          disabled={busy}
          onClick={hidePushOffer}
        >
          Hide
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
