'use client';
import { useEffect } from 'react';
import { shownTable } from '@/lib/crash-reports/client';
import { onPushOpened } from '@/lib/native/bridge';
import { installCapacitorBridge } from '@/lib/native/capacitor';

/**
 * Wires the app shell's plugins into window.FearvilleNative, and opens the
 * table of a notification the player tapped. No-op in browsers.
 */
export function NativeShell() {
  useEffect(() => {
    // First, or a tap that opened the app would find nobody listening.
    const stop = onPushOpened((table) => {
      if (window.location.pathname === '/table' && shownTable() === table)
        return;
      // The way an invite link takes: back to the player's seat, or to the
      // popup where they take one.
      window.location.assign('/?join=' + table);
    });
    installCapacitorBridge();
    return stop;
  }, []);
  return null;
}
