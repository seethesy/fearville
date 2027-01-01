'use client';
/* oxlint-disable next/no-img-element -- Local supplied logo. */
import { UiText } from '@/components/ui-text';
import AppLink from '@/components/app-link';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SettingsPanel, SignOutButton } from './settings';
import {
  Play,
  Puzzle,
  Users,
  BookOpen,
  UserRound,
  Settings,
} from 'lucide-react';
import { useAccount } from './account-context';
import { NavShell, ShellLink } from '@/components/nav-shell';
import { Scene, type Sailor } from '@/components/scene';
import { placeOf, type Place } from '@/lib/scene';
import { HelpMenu } from '@/components/tutorials/help-menu';
import { PlayerAvatar } from '@/components/player-avatar';
// The hub's destinations, in order. Guests see the same five: each page
// decides what a guest can do there.
const navigation = [
  { href: '/', label: 'Play', Icon: Play },
  { href: '/puzzles', label: 'Puzzles', Icon: Puzzle },
  { href: '/friends', label: 'Social', Icon: Users },
  { href: '/rules', label: 'Rules', Icon: BookOpen },
  { href: '/account', label: 'Profile', Icon: UserRound },
];
export function Brand() {
  return (
    <AppLink className="hub-brand" href="/" aria-label="Fearville">
      <img src="/fearville-logo.webp" alt="" width="44" height="44" />
      <span>Fearville</span>
    </AppLink>
  );
}
/** Settings as a shell action: the same dialog from every page. */
export function SettingsAction() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="shell-action"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Settings size={20} aria-hidden="true" />
        <span className="shell-label">Settings</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="settings-dialog">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
          </DialogHeader>
          <SettingsPanel />
          <SignOutButton />
        </DialogContent>
      </Dialog>
    </>
  );
}
export function HubShell({
  active,
  title,
  className = '',
  place,
  sailor,
  children,
}: {
  active: string;
  /** The page's `h1`. Leave it out when the page sets its own heading row. */
  title?: string;
  /** Extra classes on the shell, for a page that adapts it. */
  className?: string;
  /** Where the page stands, if not in its destination's place. */
  place?: Place;
  /** Who sits in the boat, on a page that stands at the lake. */
  sailor?: Sailor;
  children: React.ReactNode;
}) {
  const { state } = useAccount();
  const account = state?.account;
  const waiting = state?.pending
    ? state.pending.invites + state.pending.requests
    : 0;
  return (
    <NavShell
      className={`hub ${className}`}
      backdrop={<Scene place={placeOf(active, place)} sailor={sailor} />}
      brand={<Brand />}
      nav={
        <nav className="shell-nav" aria-label="Main navigation">
          {navigation.map(({ href, label, Icon }) => (
            <ShellLink
              key={label}
              href={href}
              Icon={Icon}
              label={<UiText id={'nav.' + label.toLowerCase()} />}
              current={active === label}
              waiting={
                label === 'Puzzles'
                  ? (state?.pending?.puzzles ?? 0)
                  : label === 'Social'
                    ? waiting
                    : 0
              }
            />
          ))}
        </nav>
      }
      actions={
        <>
          <HelpMenu host={false} seated={false} className="shell-action" />
          <SettingsAction />
        </>
      }
      user={
        account && (
          <>
            <PlayerAvatar
              avatar={state?.profile?.avatar}
              backdrop={state?.profile?.backdrop}
              id={account.id}
            />
            <span className="shell-user-name">
              {account.handle ? '@' + account.handle : account.name}
            </span>
          </>
        )
      }
      footer={
        <footer className="shell-footer">
          <AppLink href="/privacy">Privacy</AppLink>
          <AppLink href="/terms">Terms</AppLink>
          <AppLink href="/support">Support</AppLink>
        </footer>
      }
    >
      {title !== undefined && (
        <div className="hub-title">
          <h1>{title}</h1>
        </div>
      )}
      {children}
    </NavShell>
  );
}
