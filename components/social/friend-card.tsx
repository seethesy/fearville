'use client';
// A friend's card over the campfire: the profile's name plate, what the two
// share, and the way to a table or to their profile.
import { useEffect, useState } from 'react';
import AppLink from '@/components/app-link';
import {
  figure,
  Figures,
  NamePlate,
  percent,
  type Figure,
} from '@/components/name-plate';
import { PlayerAvatar } from '@/components/player-avatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { SeatedTable } from '@/lib/session-client';
import type { Friend } from '@/lib/social/view';
import { load, social, type TableSocial } from './api';
import { Presence } from './presence';

type Offer =
  /** Nothing is known yet. */
  | { step: 'asking' }
  | { step: 'open' | 'sending'; code: string; again?: boolean }
  | { step: 'sent' }
  | { step: 'no'; why: string };

/** Whether this device's table can take the friend, and if not, why. */
async function offerFor(friend: string): Promise<Offer> {
  const table = await load<SeatedTable>('/api/session').catch(() => null);
  if (!table || table.observer || table.phase === 'ended')
    return { step: 'no', why: 'Open or join a table first.' };
  if (table.phase !== 'lobby')
    return { step: 'no', why: 'The game at your table has already started.' };
  const { friends } = await load<TableSocial>(
    '/api/social/table?code=' + table.code,
  );
  const them = friends.find((f) => f.id === friend);
  if (them?.seated) return { step: 'no', why: 'Already at your table.' };
  if (them && !them.invitesAllowed)
    return { step: 'no', why: 'They take no invitations right now.' };
  if (them?.invite?.status === 'pending') return { step: 'sent' };
  return {
    step: 'open',
    code: table.code,
    again: them?.invite?.status === 'declined',
  };
}

function Invite({ friend }: { friend: Friend }) {
  const [offer, setOffer] = useState<Offer>({ step: 'asking' });
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    offerFor(friend.id).then(
      (found) => live && setOffer(found),
      (e: Error) => live && setOffer({ step: 'no', why: e.message }),
    );
    return () => {
      live = false;
    };
  }, [friend.id]);
  async function send(code: string) {
    setOffer({ step: 'sending', code });
    setError('');
    try {
      await social({ action: 'invite', code, account: friend.id });
      setOffer({ step: 'sent' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invitation failed.');
      setOffer({ step: 'open', code });
    }
  }
  return (
    <>
      <button
        type="button"
        className="primary"
        disabled={offer.step !== 'open'}
        aria-describedby="friend-card-invite"
        onClick={() => offer.step === 'open' && void send(offer.code)}
      >
        {offer.step === 'sent'
          ? 'Invited'
          : offer.step === 'sending'
            ? 'Inviting…'
            : offer.step === 'open' && offer.again
              ? 'Invite again'
              : 'Invite'}
      </button>
      <output id="friend-card-invite" className="friend-card-say">
        {offer.step === 'no' && offer.why}
        {offer.step === 'sent' && 'Your invitation was sent.'}
      </output>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** Level, Elo and wins are missing when the friend keeps them private. */
function figuresOf({ together, winRate, level }: Friend): Figure[] {
  return [
    { label: 'Together', value: figure(together), tone: 'gold' },
    ...(level === undefined
      ? []
      : ([
          { label: 'Wins', value: percent(winRate ?? null), tone: 'good' },
          { label: 'Level', value: figure(level) },
        ] satisfies Figure[])),
  ];
}

export function FriendCard({
  friend,
  now,
  onClose,
}: {
  friend: Friend;
  now: number;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="friend-card">
        <DialogHeader>
          <DialogTitle className="sr-only">{friend.name}</DialogTitle>
        </DialogHeader>
        <div className="friend-card-picture">
          <PlayerAvatar
            avatar={friend.avatar}
            backdrop={friend.backdrop}
            id={friend.id}
          />
        </div>
        <NamePlate
          name={friend.name}
          handle={friend.handle}
          elo={friend.elo}
          peakElo={friend.peakElo}
          heading="p"
        />
        <Figures figures={figuresOf(friend)} />
        <p className="friend-card-seen">
          <Presence friend={friend} now={now} />
        </p>
        <div className="friend-card-ways">
          <Invite friend={friend} />
          {friend.handle && (
            <AppLink
              className="secondary"
              href={'/profile?handle=' + friend.handle}
            >
              View Profile
            </AppLink>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
