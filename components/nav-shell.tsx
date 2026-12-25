'use client';
import type { ComponentType, ReactNode } from 'react';
import AppLink from '@/components/app-link';
import { notePageChange, plainClick } from '@/lib/page-motion';

// The one navigation shell: a left sidebar on a PC and, up to 800px wide, a
// top row with the mark and the actions plus a bottom bar of icons. The
// navigation is a single element in both layouts (`.shell-nav`), so a page
// has one navigation landmark. Styles: app/styles/shell.css.

export type ShellIcon = ComponentType<{
  size?: number;
  'aria-hidden'?: boolean | 'true';
}>;

/**
 * A destination that is a page: an icon with its label beside it on a PC; on
 * a phone the icon shows alone and the label is its spoken name. The page it opens fades in (lib/page-motion.ts).
 */
export function ShellLink({
  href,
  label,
  Icon,
  current,
  waiting = 0,
}: {
  href: string;
  label: ReactNode;
  Icon: ShellIcon;
  current: boolean;
  /** How many things wait behind this destination: the red count. */
  waiting?: number;
}) {
  return (
    <AppLink
      className="shell-item"
      href={href}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        if (plainClick(event)) notePageChange('fade', href);
      }}
    >
      <Icon size={22} aria-hidden="true" />
      <span className="shell-label">{label}</span>
      {waiting > 0 && (
        <span className="message-badge" aria-label={`${waiting} waiting`}>
          {waiting}
        </span>
      )}
    </AppLink>
  );
}

export function NavShell({
  className = '',
  sideClassName = '',
  brand,
  context,
  nav,
  status,
  actions,
  user,
  footer,
  backdrop,
  children,
}: {
  className?: string;
  sideClassName?: string;
  /** The Fearville mark, at the top. */
  brand: ReactNode;
  /** Where the viewer is (a table's seat, script and setup). */
  context?: ReactNode;
  /** The destinations: one element carrying the `shell-nav` class, holding
      `shell-item` links or tabs. */
  nav: ReactNode;
  /** A short state line above the actions (a table's head count). */
  status?: ReactNode;
  /** Help, Settings and the like: `shell-action` or `shell-button` controls. */
  actions?: ReactNode;
  /** The signed-in player's avatar and name; PC only. */
  user?: ReactNode;
  footer?: ReactNode;
  /** The scene behind the page (components/scene.tsx). */
  backdrop?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`shell ${className}`}>
      {backdrop}
      <AppLink className="skip-link" href="#main-content">
        Skip to content
      </AppLink>
      <header className={`shell-side ${sideClassName}`}>
        <div className="shell-brand">{brand}</div>
        {context && <div className="shell-context">{context}</div>}
        {nav}
        <div className="shell-foot">
          {status && <div className="shell-status">{status}</div>}
          {actions && <div className="shell-actions">{actions}</div>}
          {user && <div className="shell-user">{user}</div>}
        </div>
      </header>
      <div className="shell-body">
        <main id="main-content" className="shell-main">
          {children}
        </main>
        {footer}
      </div>
    </div>
  );
}
