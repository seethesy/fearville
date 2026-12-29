'use client';
// What stands under the campfire: invitations and requests while there are
// any, every friend, then the requests sent and the players blocked.
import type { ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { AiTableFacts } from '@/components/ai-table-facts';
import AppLink from '@/components/app-link';
import { PlayerAvatar } from '@/components/player-avatar';
import { SCRIPTS } from '@/lib/game/types';
import type { IncomingInvite } from '@/lib/social/invites';
import type { Friend } from '@/lib/social/view';
import type { PublicAccount } from './api';
import type { Parting } from './confirm-parting';
import { Presence } from './presence';

export type SocialView = {
  friends: Friend[];
  incoming: PublicAccount[];
  outgoing: PublicAccount[];
  blocked: PublicAccount[];
  invites: IncomingInvite[];
};
type Act = (body: Record<string, unknown>) => void;

/** A picture, a name with a line under it, and what can be done. */
function Letter({
  label,
  picture,
  title,
  line,
  lead,
  note,
  children,
}: {
  label: string;
  picture: PublicAccount;
  title: ReactNode;
  line: ReactNode;
  /** The one thing on the page to act on first. */
  lead: boolean;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={lead ? 'social-letter frame-gold' : 'social-letter panel'}
      aria-label={label}
    >
      <div className="letter-head">
        <div className="friend-avatar">
          <PlayerAvatar
            avatar={picture.avatar}
            backdrop={picture.backdrop}
            id={picture.id}
          />
        </div>
        <div>
          <h2>{title}</h2>
          <p>{line}</p>
        </div>
      </div>
      {note}
      <div className="letter-ways">{children}</div>
    </section>
  );
}

export function Letters({
  view: { invites, incoming, friends },
  busy,
  act,
  onJoin,
  onPart,
}: {
  view: SocialView;
  busy: boolean;
  act: Act;
  onJoin: (invite: IncomingInvite) => void;
  onPart: (parting: Parting) => void;
}) {
  return (
    <>
      {invites.map((invite, at) => (
        <Letter
          key={invite.id}
          label="Invitation"
          lead={at === 0}
          picture={
            friends.find(({ id }) => id === invite.sender.id) ?? invite.sender
          }
          title={`${invite.hostName}’s table`}
          line={
            <>
              {SCRIPTS[invite.script as keyof typeof SCRIPTS] ??
                SCRIPTS.horrors}{' '}
              · {invite.players} seated
              {invite.sender.name !== invite.hostName &&
                ` · from ${invite.sender.name}`}
            </>
          }
          note={invite.automatic && <AiTableFacts notice={invite.automatic} />}
        >
          <button
            className={at === 0 ? 'primary' : 'secondary'}
            disabled={busy}
            onClick={() => onJoin(invite)}
          >
            Join
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => act({ action: 'declineInvite', invite: invite.id })}
          >
            Decline
          </button>
        </Letter>
      ))}
      {incoming.map((account, at) => {
        const lead = at === 0 && !invites.length;
        return (
          <Letter
            key={account.id}
            label="Friend request"
            lead={lead}
            picture={account}
            title={
              account.handle ? (
                <AppLink href={'/profile?handle=' + account.handle}>
                  {account.name}
                </AppLink>
              ) : (
                account.name
              )
            }
            line="Wants to be friends"
          >
            <button
              className={lead ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={() => act({ action: 'accept', account: account.id })}
            >
              Accept
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => act({ action: 'dismiss', account: account.id })}
            >
              Decline
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => onPart({ action: 'block', account })}
            >
              Block
            </button>
          </Letter>
        );
      })}
    </>
  );
}

export function FriendList({
  friends,
  now,
  /** Nothing above asks to be acted on, so adding the first friend does. */
  first,
  onOpen,
  onAdd,
}: {
  friends: Friend[];
  now: number;
  first: boolean;
  onOpen: (friend: Friend) => void;
  onAdd: () => void;
}) {
  const none = !friends.length;
  return (
    <section className="friend-list" aria-label="Friends">
      <div className="friend-list-head">
        <h2>Friends{none ? '' : ` · ${friends.length}`}</h2>
        <button
          type="button"
          className={none && first ? 'primary' : 'secondary'}
          onClick={onAdd}
        >
          <UserPlus size={19} aria-hidden="true" />
          Add
        </button>
      </div>
      {none ? (
        <p className="muted">
          The fire burns for you alone. Tap Add and type a friend’s username.
        </p>
      ) : (
        <ul>
          {friends.map((friend) => (
            <li key={friend.id}>
              <button
                type="button"
                className="friend-line"
                onClick={() => onOpen(friend)}
              >
                <span
                  className={
                    friend.online ? 'friend-avatar' : 'friend-avatar is-away'
                  }
                >
                  <PlayerAvatar
                    avatar={friend.avatar}
                    backdrop={friend.backdrop}
                    id={friend.id}
                  />
                </span>
                <span className="friend-line-name">
                  <strong>{friend.name}</strong>
                  <small>
                    <Presence friend={friend} now={now} />
                  </small>
                </span>
                {!!friend.together && (
                  <span className="friend-line-games">
                    <b className="figure">{friend.together}</b>{' '}
                    {friend.together === 1 ? 'game' : 'games'}
                    <span className="sr-only"> together</span>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Requests sent and players blocked, each with its one way back. */
export function OtherPlayers({
  title,
  accounts,
  action,
  label,
  busy,
  act,
}: {
  title: string;
  accounts: PublicAccount[];
  action: 'dismiss' | 'unblock';
  label: string;
  busy: boolean;
  act: Act;
}) {
  if (!accounts.length) return null;
  return (
    <section className="panel other-players">
      <h2>{title}</h2>
      <ul>
        {accounts.map((account) => (
          <li key={account.id}>
            <span>
              <strong>{account.name}</strong>
              {account.handle && <small>@{account.handle}</small>}
            </span>
            <button
              className="secondary"
              disabled={busy}
              aria-label={`${label} ${account.name}`}
              onClick={() => act({ action, account: account.id })}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export const lettersIn = (view: SocialView) =>
  view.invites.length + view.incoming.length;
