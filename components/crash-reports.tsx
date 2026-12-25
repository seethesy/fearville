'use client';
import { useEffect } from 'react';
import { reportCrash, watchForCrashes } from '@/lib/crash-reports/client';

// As this module loads, not in an effect: the page can fail before its first
// effects run.
if (typeof window !== 'undefined') watchForCrashes();

/** Loads the crash watcher on every page. It shows nothing. */
export function CrashReports() {
  return null;
}

/** Reports the error an error page stands in for. */
export function useCrashReport(error: unknown) {
  useEffect(() => reportCrash(error, 'error-page'), [error]);
}
