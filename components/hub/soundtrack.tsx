'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useAccount } from './account-context';
import { pageMusic, tableMusic } from './music';

/**
 * Tells the soundtrack which page is open. Mounted once in the root layout,
 * so the music goes on when only the page inside it changes. The admin
 * console (an admin not browsing as a viewer) and the staging page are
 * silent, and so is every page until its account has loaded.
 */
export function Soundtrack() {
  const { state } = useAccount();
  const path = usePathname() ?? '';
  const adminConsole = state?.account?.role === 'admin' && !state.adminView;
  const page =
    !state || adminConsole || /^\/staging(\/|$)/.test(path)
      ? 'silent'
      : /^\/table(\/|$)/.test(path)
        ? 'table'
        : 'plays';
  useEffect(() => pageMusic(page), [page]);
  return null;
}

/** On the table page: whether this device plays, undefined until known. */
export function useTableMusic(plays: boolean | undefined) {
  useEffect(() => {
    tableMusic(plays);
    return () => tableMusic(undefined);
  }, [plays]);
}
